import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  addMinutes,
  CreateLeaveExceptionDto,
  createLeaveExceptionSchema,
  DoctorSignupDto,
  doctorSignupSchema,
  formatIstDisplay,
  istDateTimeToUtc,
  normalizeIndianPhone,
  PutAvailabilityDto,
  putAvailabilitySchema,
  requestVerificationUploadSchema,
  UpdateDoctorProfileDto,
  updateDoctorProfileSchema,
  updateDoctorClinicSettingsSchema,
} from '../../shared';
import * as argon2 from 'argon2';
import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { Request } from 'express';
import { z } from 'zod';
import { AuthUser, CurrentUser, Public, Roles } from '../../common/decorators';
import { DbService } from '../../db/db.service';
import {
  appointmentEvents,
  appointments,
  availabilityExceptions,
  availabilityRules,
  clinics,
  doctorClinics,
  doctors,
  memberships,
  organizations,
  patientProfiles,
  users,
  verificationDocuments,
} from '../../db/schema';
import { STORAGE_PROVIDER } from '../../providers/providers.module';
import { StorageProvider } from '../../providers/storage.provider';
import { AuditService } from '../audit/audit.module';
import { AuthModule, AuthService } from '../auth/auth.module';
import { AvailabilityModule, AvailabilityService } from '../availability/availability.module';
import { MessagingModule, MessagingService } from '../messaging/messaging.module';
import { QueuesService } from '../queues/queues.module';

@Injectable()
export class DoctorPanelService {
  constructor(
    private readonly dbService: DbService,
    private readonly availability: AvailabilityService,
    private readonly messaging: MessagingService,
    private readonly queues: QueuesService,
    private readonly audit: AuditService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  async signup(dto: DoctorSignupDto, ip?: string) {
    const phone = normalizeIndianPhone(dto.phone);
    const email = dto.email.toLowerCase();
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    const slugBase = dto.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const slug = `${slugBase}-${Math.random().toString(36).slice(2, 6)}`;

    const created = await this.dbService.withSystemContext(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({
          name: dto.name,
          email,
          phone,
          passwordHash,
          role: 'DOCTOR',
          status: 'ACTIVE',
        })
        .returning();

      const [org] = await tx
        .insert(organizations)
        .values({
          type: 'solo',
          name: `${dto.name} Practice`,
          status: 'ACTIVE',
        })
        .returning();

      await tx.insert(memberships).values({
        orgId: org.id,
        userId: user.id,
        role: 'owner',
        permissions: { canBookWalkin: true, canManageSchedules: true, canManageStaff: true },
      });

      const [doctor] = await tx
        .insert(doctors)
        .values({
          userId: user.id,
          orgId: org.id,
          name: dto.name,
          slug,
          gender: dto.gender ?? null,
          qualifications: dto.qualifications,
          experienceYears: dto.experienceYears,
          specialtyIds: dto.specialtyIds,
          languages: dto.languages,
          bio: dto.bio ?? null,
          regCouncil: dto.regCouncil,
          regNumber: dto.regNumber,
          verificationStatus: 'PENDING',
        })
        .returning();

      return { user, org, doctor };
    });

    await this.audit.log({
      actorId: created.user.id,
      action: 'DOCTOR_SIGNED_UP',
      entity: 'doctor',
      entityId: created.doctor.id,
      ip,
    });

    return {
      doctorId: created.doctor.id,
      slug: created.doctor.slug,
      verificationStatus: created.doctor.verificationStatus,
    };
  }

  async getMyProfile(user: AuthUser) {
    return this.dbService.withRlsContext(user, async (tx) => {
      const [doc] = await tx
        .select()
        .from(doctors)
        .where(eq(doctors.userId, user.userId))
        .limit(1);
      if (!doc) throw new NotFoundException('DOCTOR_PROFILE_NOT_FOUND');

      const dcRows = await tx
        .select({
          dc: doctorClinics,
          clinic: clinics,
        })
        .from(doctorClinics)
        .innerJoin(clinics, eq(clinics.id, doctorClinics.clinicId))
        .where(eq(doctorClinics.doctorId, doc.id));

      const docs = await tx
        .select()
        .from(verificationDocuments)
        .where(eq(verificationDocuments.doctorId, doc.id));

      const rules = dcRows.length
        ? await tx
            .select()
            .from(availabilityRules)
            .where(inArray(availabilityRules.doctorClinicId, dcRows.map((r) => r.dc.id)))
        : [];

      const exceptions = dcRows.length
        ? await tx
            .select()
            .from(availabilityExceptions)
            .where(inArray(availabilityExceptions.doctorClinicId, dcRows.map((r) => r.dc.id)))
            .orderBy(desc(availabilityExceptions.date))
            .limit(30)
        : [];

      return { doctor: doc, clinics: dcRows, verificationDocuments: docs, rules, exceptions };
    });
  }

  async updateProfile(user: AuthUser, dto: UpdateDoctorProfileDto, ip?: string) {
    const updated = await this.dbService.withRlsContext(user, async (tx) => {
      const [doc] = await tx
        .select()
        .from(doctors)
        .where(eq(doctors.userId, user.userId))
        .limit(1);
      if (!doc) throw new NotFoundException('DOCTOR_PROFILE_NOT_FOUND');

      const [next] = await tx
        .update(doctors)
        .set({
          name: dto.name ?? doc.name,
          photoUrl: dto.photoUrl ?? doc.photoUrl,
          gender: dto.gender ?? doc.gender,
          qualifications: dto.qualifications ?? doc.qualifications,
          experienceYears: dto.experienceYears ?? doc.experienceYears,
          specialtyIds: dto.specialtyIds ?? doc.specialtyIds,
          languages: dto.languages ?? doc.languages,
          bio: dto.bio ?? doc.bio,
          faqs: dto.faqs ?? doc.faqs,
          updatedAt: new Date(),
        })
        .where(eq(doctors.id, doc.id))
        .returning();
      return next;
    });

    await this.audit.log({
      actorId: user.userId,
      action: 'DOCTOR_PROFILE_UPDATED',
      entity: 'doctor',
      entityId: updated.id,
      ip,
    });
    return updated;
  }

  async createVerificationUploadUrl(
    user: AuthUser,
    docType: string,
    contentType: string,
  ) {
    const doc = await this.dbService.withRlsContext(user, async (tx) => {
      const [d] = await tx.select().from(doctors).where(eq(doctors.userId, user.userId)).limit(1);
      if (!d) throw new NotFoundException('DOCTOR_PROFILE_NOT_FOUND');
      return d;
    });

    const ext = contentType.split('/')[1] || 'pdf';
    const key = `verification/${doc.id}/${docType}-${Date.now()}.${ext}`;
    const signed = await this.storage.createPrivateUploadUrl({ key, contentType });

    const saved = await this.dbService.withRlsContext(user, async (tx) => {
      const [row] = await tx
        .insert(verificationDocuments)
        .values({
          doctorId: doc.id,
          type: docType,
          fileKey: key,
          status: 'PENDING',
        })
        .returning();
      return row;
    });

    return { ...signed, document: saved };
  }

  async updateClinicSettings(
    user: AuthUser,
    dto: z.infer<typeof updateDoctorClinicSettingsSchema>,
    ip?: string,
  ) {
    const updated = await this.dbService.withRlsContext(user, async (tx) => {
      const [dc] = await tx
        .select()
        .from(doctorClinics)
        .where(eq(doctorClinics.id, dto.doctorClinicId))
        .limit(1);
      if (!dc) throw new NotFoundException('DOCTOR_CLINIC_NOT_FOUND');

      const [next] = await tx
        .update(doctorClinics)
        .set({
          fee: dto.fee,
          followupFee: dto.followupFee ?? dc.followupFee,
          slotMinutes: dto.slotMinutes,
          bufferMinutes: dto.bufferMinutes,
          maxPerDay: dto.maxPerDay,
          advanceDays: dto.advanceDays,
          minNoticeMinutes: dto.minNoticeMinutes,
          autoAccept: dto.autoAccept,
        })
        .where(eq(doctorClinics.id, dc.id))
        .returning();
      return { prevFee: dc.fee, next };
    });

    await this.availability.invalidateSlotCache(dto.doctorClinicId);
    await this.audit.log({
      actorId: user.userId,
      action: 'DOCTOR_FEE_AND_SETTINGS_UPDATED',
      entity: 'doctor_clinic',
      entityId: dto.doctorClinicId,
      ip,
      meta: { prevFee: updated.prevFee, newFee: updated.next.fee },
    });
    return updated.next;
  }

  async putAvailability(user: AuthUser, dto: PutAvailabilityDto) {
    for (const r of dto.rules) {
      if (r.endTime <= r.startTime) {
        throw new BadRequestException('END_TIME_MUST_BE_AFTER_START_TIME');
      }
    }

    await this.dbService.withRlsContext(user, async (tx) => {
      const [dc] = await tx
        .select()
        .from(doctorClinics)
        .where(eq(doctorClinics.id, dto.doctorClinicId))
        .limit(1);
      if (!dc) throw new ForbiddenException('DOCTOR_CLINIC_ACCESS_DENIED');

      await tx
        .delete(availabilityRules)
        .where(eq(availabilityRules.doctorClinicId, dto.doctorClinicId));

      if (dto.rules.length > 0) {
        await tx.insert(availabilityRules).values(
          dto.rules.map((r) => ({
            doctorClinicId: dto.doctorClinicId,
            weekday: r.weekday,
            startTime: r.startTime,
            endTime: r.endTime,
          })),
        );
      }
    });

    await this.availability.invalidateSlotCache(dto.doctorClinicId);
    return { updated: true, count: dto.rules.length };
  }

  async createLeaveException(user: AuthUser, dto: CreateLeaveExceptionDto, ip?: string) {
    if (dto.endTime <= dto.startTime) {
      throw new BadRequestException('END_TIME_MUST_BE_AFTER_START_TIME');
    }

    const blockStartUtc = istDateTimeToUtc(dto.date, dto.startTime);
    const blockEndUtc = istDateTimeToUtc(dto.date, dto.endTime);

    const outcome = await this.dbService.withRlsContext(user, async (tx) => {
      const [dc] = await tx
        .select()
        .from(doctorClinics)
        .where(eq(doctorClinics.id, dto.doctorClinicId))
        .limit(1);
      if (!dc) throw new ForbiddenException('DOCTOR_CLINIC_ACCESS_DENIED');

      const [exceptionRow] = await tx
        .insert(availabilityExceptions)
        .values({
          doctorClinicId: dto.doctorClinicId,
          date: dto.date,
          type: dto.type,
          startTime: dto.startTime,
          endTime: dto.endTime,
          reason: dto.reason ?? null,
        })
        .returning();

      const affectedAppointments: Array<{
        id: string;
        userId: string | null;
        phone: string | null;
        slotStartUtc: Date;
      }> = [];

      if (dto.type === 'block' && dto.autoCancelAffected) {
        const overlapping = await tx
          .select()
          .from(appointments)
          .where(
            and(
              eq(appointments.doctorClinicId, dto.doctorClinicId),
              inArray(appointments.status, ['HELD', 'PENDING_DOCTOR_ACCEPT', 'CONFIRMED']),
              lte(appointments.slotStartUtc, addMinutes(blockEndUtc, -1)),
              gte(appointments.slotEndUtc, addMinutes(blockStartUtc, 1)),
            ),
          );

        for (const appt of overlapping) {
          await tx
            .update(appointments)
            .set({ status: 'CANCELLED_BY_DOCTOR', updatedAt: new Date() })
            .where(eq(appointments.id, appt.id));
          await tx.insert(appointmentEvents).values({
            appointmentId: appt.id,
            event: 'CANCELLED_BY_DOCTOR',
            actorId: user.userId,
            note: dto.reason || 'Doctor unavailable / leave added',
          });
          await this.queues.cancelReminders(appt.id);

          let phone: string | null = null;
          if (appt.createdBy) {
            const [u] = await tx.select().from(users).where(eq(users.id, appt.createdBy)).limit(1);
            phone = u?.phone ?? null;
          }
          affectedAppointments.push({
            id: appt.id,
            userId: appt.createdBy,
            phone,
            slotStartUtc: appt.slotStartUtc,
          });
        }
      }

      return { exceptionRow, affectedAppointments };
    });

    await this.availability.invalidateSlotCache(dto.doctorClinicId, dto.date);

    for (const item of outcome.affectedAppointments) {
      if (item.phone) {
        await this.messaging.queueAndSendNotification({
          userId: item.userId,
          recipient: item.phone,
          channel: 'whatsapp',
          templateKey: 'leave_cancelled',
          language: 'en',
          variables: {
            slotTime: formatIstDisplay(item.slotStartUtc, 'en'),
            reason: dto.reason || 'Doctor unavailable',
          },
        });
      }
    }

    await this.audit.log({
      actorId: user.userId,
      action: 'DOCTOR_EXCEPTION_CREATED',
      entity: 'availability_exception',
      entityId: outcome.exceptionRow.id,
      ip,
      meta: { affectedCount: outcome.affectedAppointments.length },
    });

    return {
      exception: outcome.exceptionRow,
      cancelledAffectedCount: outcome.affectedAppointments.length,
    };
  }

  async listDoctorAppointments(user: AuthUser, scope = 'upcoming') {
    return this.dbService.withRlsContext(user, async (tx) => {
      const [doc] = await tx.select().from(doctors).where(eq(doctors.userId, user.userId)).limit(1);
      if (!doc) throw new NotFoundException('DOCTOR_PROFILE_NOT_FOUND');

      const dcs = await tx
        .select()
        .from(doctorClinics)
        .where(eq(doctorClinics.doctorId, doc.id));
      if (dcs.length === 0) return [];

      const rows = await tx
        .select({
          appointment: appointments,
          patientName: patientProfiles.name,
          clinicName: clinics.name,
        })
        .from(appointments)
        .innerJoin(doctorClinics, eq(doctorClinics.id, appointments.doctorClinicId))
        .innerJoin(clinics, eq(clinics.id, doctorClinics.clinicId))
        .leftJoin(patientProfiles, eq(patientProfiles.id, appointments.patientProfileId))
        .where(inArray(appointments.doctorClinicId, dcs.map((d) => d.id)))
        .orderBy(desc(appointments.slotStartUtc))
        .limit(200);

      const now = new Date();
      if (scope === 'pending') {
        return rows.filter((r) => r.appointment.status === 'PENDING_DOCTOR_ACCEPT');
      }
      if (scope === 'past') {
        return rows.filter((r) => r.appointment.slotStartUtc < now);
      }
      return rows;
    });
  }
}

@ApiTags('Doctor Panel')
@Controller('doctor')
export class DoctorPanelController {
  constructor(
    private readonly service: DoctorPanelService,
    private readonly authService: AuthService,
  ) {}

  @Public()
  @Post('signup')
  async signup(@Body() body: DoctorSignupDto, @Req() req: Request) {
    const dto = doctorSignupSchema.parse(body);
    const created = await this.service.signup(dto, req.ip);
    const tokens = await this.authService.staffLogin({ email: dto.email, password: dto.password }, req.ip);
    return { ...created, ...tokens };
  }

  @ApiBearerAuth()
  @Roles('DOCTOR')
  @Get('profile')
  getProfile(@CurrentUser() user: AuthUser) {
    return this.service.getMyProfile(user);
  }

  @ApiBearerAuth()
  @Roles('DOCTOR')
  @Put('profile')
  updateProfile(
    @CurrentUser() user: AuthUser,
    @Body() body: UpdateDoctorProfileDto,
    @Req() req: Request,
  ) {
    const dto = updateDoctorProfileSchema.parse(body);
    return this.service.updateProfile(user, dto, req.ip);
  }

  @ApiBearerAuth()
  @Roles('DOCTOR')
  @Post('verification-docs/upload-url')
  getUploadUrl(
    @CurrentUser() user: AuthUser,
    @Body() body: z.infer<typeof requestVerificationUploadSchema>,
  ) {
    const dto = requestVerificationUploadSchema.parse(body);
    return this.service.createVerificationUploadUrl(user, dto.type, dto.contentType);
  }

  @ApiBearerAuth()
  @Roles('DOCTOR')
  @Put('clinic-settings')
  updateSettings(
    @CurrentUser() user: AuthUser,
    @Body() body: z.infer<typeof updateDoctorClinicSettingsSchema>,
    @Req() req: Request,
  ) {
    const dto = updateDoctorClinicSettingsSchema.parse(body);
    return this.service.updateClinicSettings(user, dto, req.ip);
  }

  @ApiBearerAuth()
  @Roles('DOCTOR', 'CLINIC_ADMIN')
  @Put('availability')
  putAvailability(@CurrentUser() user: AuthUser, @Body() body: PutAvailabilityDto) {
    const dto = putAvailabilitySchema.parse(body);
    return this.service.putAvailability(user, dto);
  }

  @ApiBearerAuth()
  @Roles('DOCTOR', 'CLINIC_ADMIN')
  @Post('leaves')
  createLeave(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateLeaveExceptionDto,
    @Req() req: Request,
  ) {
    const dto = createLeaveExceptionSchema.parse(body);
    return this.service.createLeaveException(user, dto, req.ip);
  }

  @ApiBearerAuth()
  @Roles('DOCTOR')
  @Get('appointments')
  listAppointments(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    return this.service.listDoctorAppointments(user, scope);
  }
}

@Module({
  imports: [AvailabilityModule, MessagingModule, AuthModule],
  controllers: [DoctorPanelController],
  providers: [DoctorPanelService],
})
export class DoctorPanelModule {}
