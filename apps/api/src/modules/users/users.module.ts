import { Body, Controller, Delete, Get, Injectable, Module, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CreatePatientProfileDto, createPatientProfileSchema } from '../../shared';
import { and, desc, eq } from 'drizzle-orm';
import { Request } from 'express';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { DbService } from '../../db/db.service';
import { appointments, consents, patientAuth, patientProfiles, refreshTokens, reviews, users } from '../../db/schema';
import { AuditService } from '../audit/audit.module';

@Injectable()
export class UsersService {
  constructor(
    private readonly dbService: DbService,
    private readonly audit: AuditService,
  ) {}

  async listMyProfiles(user: AuthUser, ip?: string) {
    const rows = await this.dbService.withRlsContext(user, async (tx) => {
      return tx
        .select()
        .from(patientProfiles)
        .where(and(eq(patientProfiles.userId, user.userId), eq(patientProfiles.isActive, true)))
        .orderBy(desc(patientProfiles.createdAt));
    });
    await this.audit.log({
      actorId: user.userId,
      action: 'PATIENT_PROFILES_VIEWED',
      entity: 'patient_profile',
      entityId: user.userId,
      ip,
    });
    return rows;
  }

  async createProfile(user: AuthUser, dto: CreatePatientProfileDto, ip?: string) {
    const created = await this.dbService.withRlsContext(user, async (tx) => {
      const [row] = await tx
        .insert(patientProfiles)
        .values({
          userId: user.userId,
          name: dto.name,
          dob: dto.dob ?? null,
          gender: dto.gender ?? null,
          relation: dto.relation,
        })
        .returning();
      return row;
    });
    await this.audit.log({
      actorId: user.userId,
      action: 'PATIENT_PROFILE_CREATED',
      entity: 'patient_profile',
      entityId: created.id,
      ip,
    });
    return created;
  }

  async exportMyData(user: AuthUser, ip?: string) {
    const data = await this.dbService.withRlsContext(user, async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.id, user.userId)).limit(1);
      const profiles = await tx
        .select()
        .from(patientProfiles)
        .where(eq(patientProfiles.userId, user.userId));
      const userConsents = await tx
        .select()
        .from(consents)
        .where(eq(consents.userId, user.userId));
      const userAppointments = await tx
        .select()
        .from(appointments)
        .where(eq(appointments.createdBy, user.userId));
      const userReviews = await tx
        .select()
        .from(reviews)
        .where(eq(reviews.patientUserId, user.userId));

      return {
        exportedAtUtc: new Date().toISOString(),
        user: u
          ? { id: u.id, name: u.name, phone: u.phone, email: u.email, role: u.role, createdAt: u.createdAt }
          : null,
        profiles,
        consents: userConsents,
        appointments: userAppointments,
        reviews: userReviews,
      };
    });

    await this.audit.log({
      actorId: user.userId,
      action: 'DPDP_DATA_EXPORTED',
      entity: 'user',
      entityId: user.userId,
      ip,
    });
    return data;
  }

  async deleteMyAccount(user: AuthUser, ip?: string) {
    await this.dbService.withSystemContext(async (tx) => {
      await tx.delete(patientAuth).where(eq(patientAuth.userId, user.userId));
      await tx
        .update(users)
        .set({
          name: 'Deleted User',
          phone: null,
          email: null,
          passwordHash: null,
          status: 'DELETED',
          deletedAt: new Date(),
        })
        .where(eq(users.id, user.userId));

      await tx
        .update(patientProfiles)
        .set({
          name: 'Deleted Patient',
          dob: null,
          isActive: false,
        })
        .where(eq(patientProfiles.userId, user.userId));

      await tx
        .update(consents)
        .set({ revokedAt: new Date() })
        .where(eq(consents.userId, user.userId));

      await tx
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(eq(refreshTokens.userId, user.userId));
    });

    await this.audit.log({
      actorId: user.userId,
      action: 'DPDP_ACCOUNT_DELETED',
      entity: 'user',
      entityId: user.userId,
      ip,
    });

    return { deleted: true };
  }
}

@ApiTags('Patient Account & DPDP')
@ApiBearerAuth()
@Controller('me')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('profiles')
  listProfiles(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.usersService.listMyProfiles(user, req.ip);
  }

  @Post('profiles')
  createProfile(
    @CurrentUser() user: AuthUser,
    @Body() body: CreatePatientProfileDto,
    @Req() req: Request,
  ) {
    const dto = createPatientProfileSchema.parse(body);
    return this.usersService.createProfile(user, dto, req.ip);
  }

  @Get('export')
  exportData(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.usersService.exportMyData(user, req.ip);
  }

  @Delete('account')
  deleteAccount(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.usersService.deleteMyAccount(user, req.ip);
  }
}

@Module({
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
