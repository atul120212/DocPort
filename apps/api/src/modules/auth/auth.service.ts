import { randomInt } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  normalizeIndianPhone,
  RefreshTokenDto,
  RequestOtpDto,
  StaffLoginDto,
  UserRole,
  VerifyOtpDto,
} from '../../shared';
import * as argon2 from 'argon2';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { authenticator } from 'otplib';
import { decryptText, encryptText, randomTokenHex, sha256Hex } from '../../common/crypto.util';
import { AuthUser } from '../../common/decorators';
import { DbService } from '../../db/db.service';
import { blockedNumbers, memberships, patientAuth, patientProfiles, refreshTokens, users } from '../../db/schema';
import { verifiedSupabasePatient } from '../../providers/supabase';
import { mobileMethod } from '../../providers/sms';
import { SmsProvider } from '../../providers/messaging.provider';
import { SMS_PROVIDER } from '../../providers/providers.module';
import { RedisService } from '../../providers/redis.service';
import { verifiedIndianNumber } from '../../providers/phone-email';
import { AuditService } from '../audit/audit.module';

@Injectable()
export class AuthService {
  private readonly memoryOtp = new Map<string, { hash: string; expiresAt: number }>();
  private readonly memoryDailyCaps = new Map<string, { count: number; cooldownUntil: number }>();

  constructor(
    private readonly dbService: DbService,
    private readonly jwtService: JwtService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
    @Inject(SMS_PROVIDER) private readonly smsProvider: SmsProvider,
  ) {}

  async loginSupabase(token: string, ip?: string) {
    const identity = await verifiedSupabasePatient(token);
    const userId = await this.dbService.withSystemContext(async (tx) => {
      // Serialize concurrent first sign-ins. A matching email never links a local account.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${identity.id}))`);
      const [linked] = await tx.select({ id: users.id, role: users.role, status: users.status })
        .from(patientAuth).innerJoin(users, eq(users.id, patientAuth.userId))
        .where(eq(patientAuth.subject, identity.id)).for('update');
      if (linked && (linked.role !== 'PATIENT' || linked.status !== 'ACTIVE')) {
        throw new ForbiddenException('PATIENT_ACCOUNT_UNAVAILABLE');
      }
      const [owner] = await tx.select({ id: users.id }).from(users)
        .where(sql`lower(${users.email}) = ${identity.email}`).limit(1);
      if (owner && owner.id !== linked?.id) throw new ForbiddenException('ACCOUNT_ALREADY_EXISTS');
      const data = { email: identity.email, lastLogin: new Date() };
      if (linked) {
        await tx.update(users).set(data).where(eq(users.id, linked.id));
        return linked.id;
      }
      const [created] = await tx.insert(users).values({ ...data, name: 'Patient', role: 'PATIENT' })
        .returning({ id: users.id });
      await tx.insert(patientAuth).values({ subject: identity.id, userId: created.id });
      await tx.insert(patientProfiles).values({ userId: created.id, name: 'Patient', relation: 'self' });
      return created.id;
    });
    await this.audit.log({ actorId: userId, action: 'PATIENT_SUPABASE_LOGIN', entity: 'user', entityId: userId, ip });
    return this.issueTokens(userId, 'PATIENT' as UserRole, null, null);
  }

  private requireSms() {
    if (process.env.OTP_PROVIDER === 'phone_email') throw new ForbiddenException('USE_PHONE_EMAIL');
    if (mobileMethod(process.env) !== 'sms') throw new ForbiddenException('SMS_DISABLED');
  }

  async requestOtp(dto: RequestOtpDto, ip?: string) {
    this.requireSms();
    const phone = normalizeIndianPhone(dto.phone);
    await this.checkBlocked(phone);
    return this.sendOtp(phone, dto, ip);
  }

  private async checkBlocked(phone: string) {
    const isBlocked = await this.dbService.withSystemContext(async (tx) => {
      const rows = await tx
        .select()
        .from(blockedNumbers)
        .where(eq(blockedNumbers.phone, phone))
        .limit(1);
      return rows.length > 0;
    });
    if (isBlocked) {
      throw new ForbiddenException('PHONE_NUMBER_BLOCKED');
    }
  }

  private async sendOtp(phone: string, dto: RequestOtpDto, ip?: string) {
    const dailyMax = Number(process.env.OTP_MAX_DAILY_PER_PHONE || 5);
    const cooldownSec = Number(process.env.OTP_COOLDOWN_SECONDS || 45);
    const ttlSec = Number(process.env.OTP_TTL_SECONDS || 300);

    await this.enforceOtpLimits(phone, dailyMax, cooldownSec);

    const code =
      process.env.OTP_PROVIDER === 'mock' && process.env.FIXED_MOCK_OTP
        ? process.env.FIXED_MOCK_OTP
        : String(randomInt(100000, 1000000));
    const otpHash = sha256Hex(`${phone}:${code}`);

    try {
      await this.redis.client.set(`otp:code:${phone}`, otpHash, 'EX', ttlSec);
    } catch {
      if (process.env.NODE_ENV === 'production' || process.env.VERCEL) throw new ServiceUnavailableException('OTP_UNAVAILABLE');
      this.memoryOtp.set(phone, { hash: otpHash, expiresAt: Date.now() + ttlSec * 1000 });
    }

    const delivery = await this.smsProvider.sendSms({
      otp: code,
      toPhone: phone,
      body: `Your Aligarh Doctor Finder OTP is ${code}. Valid for 5 minutes. Do not share it.`,
    });

    if (!delivery.delivered) throw new ServiceUnavailableException('OTP_SEND_FAILED');

    await this.audit.log({
      action: 'OTP_REQUESTED',
      entity: 'auth',
      entityId: sha256Hex(phone).slice(0, 16),
      ip,
      meta: { purpose: dto.purpose },
    });

    return {
      sent: true,
      expiresInSeconds: ttlSec,
      ...(process.env.NODE_ENV !== 'production' && !process.env.VERCEL && process.env.OTP_PROVIDER === 'mock'
        ? { devOtpPreview: code }
        : {}),
    };
  }

  private async enforceOtpLimits(phone: string, dailyMax: number, cooldownSec: number) {
    const dayKey = `otp:daily:${new Date().toISOString().slice(0, 10)}:${phone}`;
    const cdKey = `otp:cd:${phone}`;
    try {
      const inCooldown = await this.redis.client.get(cdKey);
      if (inCooldown) {
        throw new HttpException('OTP_COOLDOWN_ACTIVE', HttpStatus.TOO_MANY_REQUESTS);
      }
      const dailyCount = await this.redis.client.incr(dayKey);
      if (dailyCount === 1) {
        await this.redis.client.expire(dayKey, 86400);
      }
      if (dailyCount > dailyMax) {
        throw new HttpException('OTP_DAILY_CAP_REACHED', HttpStatus.TOO_MANY_REQUESTS);
      }
      await this.redis.client.set(cdKey, '1', 'EX', cooldownSec);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      if (process.env.NODE_ENV === 'production' || process.env.VERCEL) throw new ServiceUnavailableException('OTP_UNAVAILABLE');
      const now = Date.now();
      const mem = this.memoryDailyCaps.get(dayKey) || { count: 0, cooldownUntil: 0 };
      if (mem.cooldownUntil > now) {
        throw new HttpException('OTP_COOLDOWN_ACTIVE', HttpStatus.TOO_MANY_REQUESTS);
      }
      if (mem.count + 1 > dailyMax) {
        throw new HttpException('OTP_DAILY_CAP_REACHED', HttpStatus.TOO_MANY_REQUESTS);
      }
      this.memoryDailyCaps.set(dayKey, {
        count: mem.count + 1,
        cooldownUntil: now + cooldownSec * 1000,
      });
    }
  }

  async verifyOtp(dto: VerifyOtpDto, ip?: string) {
    this.requireSms();
    const phone = normalizeIndianPhone(dto.phone);
    const expectedHash = sha256Hex(`${phone}:${dto.otp}`);

    // Compare and consume in one Redis operation across all API instances.
    let valid = false;
    try {
      valid = (await this.redis.client.eval(
        "if redis.call('GET',KEYS[1]) == ARGV[1] then return redis.call('DEL',KEYS[1]) else return 0 end",
        1, `otp:code:${phone}`, expectedHash,
      )) === 1;
    } catch {
      if (process.env.NODE_ENV === 'production' || process.env.VERCEL) throw new ServiceUnavailableException('OTP_UNAVAILABLE');
      const entry = this.memoryOtp.get(phone);
      valid = !!entry && entry.expiresAt > Date.now() && entry.hash === expectedHash;
      if (valid) this.memoryOtp.delete(phone);
    }
    if (!valid) throw new UnauthorizedException('INVALID_OR_EXPIRED_OTP');
    return this.loginPatient(phone, dto.name, ip);
  }

  async verifyPhoneEmail(url: string, name?: string, ip?: string) {
    if (process.env.OTP_PROVIDER !== 'phone_email') throw new ForbiddenException('PHONE_EMAIL_DISABLED');
    const phone = await verifiedIndianNumber(url);
    await this.checkBlocked(phone);
    // The provider documents no expiry for the URL. Keep only a one-way replay marker.
    const used = await this.redis.client.set('phone-email:used:' + sha256Hex(url), '1', 'NX')
      .catch(() => { throw new ServiceUnavailableException('OTP_UNAVAILABLE'); });
    if (!used) throw new UnauthorizedException('INVALID_OR_EXPIRED_OTP');
    await this.enforceOtpLimits(phone, Number(process.env.OTP_MAX_DAILY_PER_PHONE || 5),
      Number(process.env.OTP_COOLDOWN_SECONDS || 45));
    return this.loginPatient(phone, name, ip);
  }

  private async loginPatient(phone: string, name?: string, ip?: string) {
    const user = await this.dbService.withSystemContext(async (tx) => {
      const existing = await tx.select().from(users).where(eq(users.phone, phone)).limit(1);
      if (existing[0]) {
        if (existing[0].role !== 'PATIENT') throw new ForbiddenException('STAFF_LOGIN_REQUIRED');
        if (existing[0].status !== 'ACTIVE') {
          throw new ForbiddenException('ACCOUNT_INACTIVE');
        }
        const [updated] = await tx
          .update(users)
          .set({ lastLogin: new Date() })
          .where(eq(users.id, existing[0].id))
          .returning();
        return updated;
      }

      const [created] = await tx
        .insert(users)
        .values({
          phone,
          name: name || 'Patient',
          role: 'PATIENT',
          status: 'ACTIVE',
          lastLogin: new Date(),
        })
        .returning();

      await tx.insert(patientProfiles).values({
        userId: created.id,
        name: created.name,
        relation: 'self',
      });

      return created;
    });

    await this.audit.log({
      actorId: user.id,
      action: 'PATIENT_OTP_LOGIN',
      entity: 'user',
      entityId: user.id,
      ip,
    });

    return this.issueTokens(user.id, user.role as UserRole, null, null);
  }

  async staffLogin(dto: StaffLoginDto, ip?: string) {
    const email = dto.email.toLowerCase();
    const result = await this.dbService.withSystemContext(async (tx) => {
      const found = await tx.select().from(users).where(eq(users.email, email)).limit(1);
      const user = found[0];
      if (!user || !user.passwordHash || user.status !== 'ACTIVE') {
        throw new UnauthorizedException('INVALID_CREDENTIALS');
      }
      const valid = await argon2.verify(user.passwordHash, dto.password);
      if (!valid) {
        throw new UnauthorizedException('INVALID_CREDENTIALS');
      }

      const requireAdmin2fa = process.env.REQUIRE_ADMIN_2FA === 'true';
      if (user.totpEnabled || (requireAdmin2fa && user.role === 'PLATFORM_ADMIN')) {
        if (!user.totpSecretEnc) {
          throw new ForbiddenException('ADMIN_2FA_ENROLLMENT_REQUIRED');
        }
        if (!dto.totpCode) {
          throw new UnauthorizedException('TOTP_CODE_REQUIRED');
        }
        const secret = decryptText(user.totpSecretEnc);
        const ok = authenticator.verify({ token: dto.totpCode, secret });
        if (!ok) {
          throw new UnauthorizedException('INVALID_TOTP_CODE');
        }
      }

      const memberRows = await tx
        .select()
        .from(memberships)
        .where(and(eq(memberships.userId, user.id), eq(memberships.isActive, true)))
        .limit(1);

      await tx.update(users).set({ lastLogin: new Date() }).where(eq(users.id, user.id));

      return {
        user,
        orgId: memberRows[0]?.orgId ?? null,
        membershipRole: memberRows[0]?.role ?? null,
      };
    });

    await this.audit.log({
      actorId: result.user.id,
      action: 'STAFF_LOGIN',
      entity: 'user',
      entityId: result.user.id,
      ip,
      meta: { role: result.user.role },
    });

    return this.issueTokens(
      result.user.id,
      result.user.role as UserRole,
      result.orgId,
      result.membershipRole,
    );
  }

  async refresh(dto: RefreshTokenDto) {
    const tokenHash = sha256Hex(dto.refreshToken);
    return this.dbService.withSystemContext(async (tx) => {
      const rows = await tx
        .select()
        .from(refreshTokens)
        .where(eq(refreshTokens.tokenHash, tokenHash))
        .limit(1);
      const existing = rows[0];
      if (!existing) {
        throw new UnauthorizedException('INVALID_REFRESH_TOKEN');
      }
      if (existing.revokedAt) {
        // Refresh reuse detected -> revoke entire token family
        await tx
          .update(refreshTokens)
          .set({ revokedAt: new Date() })
          .where(eq(refreshTokens.familyId, existing.familyId));
        throw new UnauthorizedException('REFRESH_TOKEN_REUSED');
      }
      if (existing.expiresAt < new Date()) {
        throw new UnauthorizedException('REFRESH_TOKEN_EXPIRED');
      }

      await tx
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(eq(refreshTokens.id, existing.id));

      const userRows = await tx.select().from(users).where(eq(users.id, existing.userId)).limit(1);
      const user = userRows[0];
      if (!user || user.status !== 'ACTIVE') {
        throw new UnauthorizedException('ACCOUNT_INACTIVE');
      }

      const memberRows = await tx
        .select()
        .from(memberships)
        .where(and(eq(memberships.userId, user.id), eq(memberships.isActive, true)))
        .limit(1);

      return this.issueTokens(
        user.id,
        user.role as UserRole,
        memberRows[0]?.orgId ?? null,
        memberRows[0]?.role ?? null,
        existing.familyId,
      );
    });
  }

  async logout(refreshToken?: string) {
    if (!refreshToken) return { loggedOut: true };
    const tokenHash = sha256Hex(refreshToken);
    await this.dbService.withSystemContext(async (tx) => {
      await tx
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.tokenHash, tokenHash), isNull(refreshTokens.revokedAt)));
    });
    return { loggedOut: true };
  }

  async setupTotp(authUser: AuthUser) {
    const secret = authenticator.generateSecret();
    const enc = encryptText(secret);
    await this.dbService.withSystemContext(async (tx) => {
      await tx
        .update(users)
        .set({ totpSecretEnc: enc })
        .where(eq(users.id, authUser.userId));
    });
    const otpauthUrl = authenticator.keyuri(authUser.userId, 'AligarhDoctorFinder', secret);
    return { otpauthUrl, secret };
  }

  async enableTotp(authUser: AuthUser, code: string) {
    const ok = await this.dbService.withSystemContext(async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.id, authUser.userId)).limit(1);
      if (!u?.totpSecretEnc) throw new BadRequestException('TOTP_NOT_INITIALIZED');
      const secret = decryptText(u.totpSecretEnc);
      if (!authenticator.verify({ token: code, secret })) {
        throw new BadRequestException('INVALID_TOTP_CODE');
      }
      await tx.update(users).set({ totpEnabled: true }).where(eq(users.id, authUser.userId));
      return true;
    });
    return { enabled: ok };
  }

  async getMe(authUser: AuthUser) {
    return this.dbService.withSystemContext(async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.id, authUser.userId)).limit(1);
      if (!u) throw new UnauthorizedException('USER_NOT_FOUND');
      return {
        id: u.id,
        name: u.name,
        phone: u.phone,
        email: u.email,
        role: u.role,
        orgId: authUser.orgId ?? null,
        membershipRole: authUser.membershipRole ?? null,
        totpEnabled: u.totpEnabled,
      };
    });
  }

  private async issueTokens(
    userId: string,
    role: UserRole,
    orgId: string | null,
    membershipRole: string | null,
    existingFamilyId?: string,
  ) {
    const accessTtl = Number(process.env.JWT_ACCESS_TTL_SECONDS || 900);
    const refreshTtl = Number(process.env.JWT_REFRESH_TTL_SECONDS || 2592000);
    const payload: AuthUser = { userId, role, orgId, membershipRole };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: process.env.JWT_ACCESS_SECRET || 'change-me-access-secret-min-32-chars-dev-only',
      expiresIn: accessTtl,
    });

    const rawRefresh = randomTokenHex(32);
    const familyId = existingFamilyId || cryptoRandomUuid();
    await this.dbService.withSystemContext(async (tx) => {
      await tx.insert(refreshTokens).values({
        userId,
        tokenHash: sha256Hex(rawRefresh),
        familyId,
        expiresAt: new Date(Date.now() + refreshTtl * 1000),
      });
    });

    return {
      accessToken,
      refreshToken: rawRefresh,
      expiresIn: accessTtl,
      user: payload,
    };
  }
}

function cryptoRandomUuid(): string {
  return require('node:crypto').randomUUID();
}
