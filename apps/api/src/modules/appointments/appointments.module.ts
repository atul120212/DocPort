import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import {
  addMinutes,
  AppointmentStatus,
  buildAppointmentIcs,
  buildPolicySnapshot,
  CancelAppointmentDto,
  cancelAppointmentSchema,
  canTransitionAppointmentStatus,
  ConfirmAppointmentDto,
  confirmAppointmentSchema,
  CreateHoldDto,
  createHoldSchema,
  CURRENT_PRIVACY_VERSION,
  evaluatePatientCancelPolicy,
  evaluatePatientReschedulePolicy,
  formatIstDisplay,
  PolicySnapshot,
  RescheduleAppointmentDto,
  rescheduleAppointmentSchema,
  toIstDateString,
  UpdateAppointmentStatusDto,
  updateAppointmentStatusSchema,
} from '../../shared';
import { and, desc, eq } from 'drizzle-orm';
import { Request } from 'express';
import { randomTokenHex, sha256Hex } from '../../common/crypto.util';
import { AuthUser, CurrentUser, Public, RateLimit, RequireTurnstile, Roles } from '../../common/decorators';
import { DbService } from '../../db/db.service';
import {
  appointmentEvents,
  appointments,
  clinics,
  consents,
  doctorClinics,
  doctors,
  patientProfiles,
  users,
} from '../../db/schema';
import { AuditService } from '../audit/audit.module';
import { AvailabilityModule, AvailabilityService } from '../availability/availability.module';
import { MessagingModule, MessagingService } from '../messaging/messaging.module';
import { QueuesService } from '../queues/queues.module';

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly dbService: DbService,
    private readonly availability: AvailabilityService,
    private readonly queues: QueuesService,
    private readonly messaging: MessagingService,
    private readonly audit: AuditService,
  ) {}

  async createHold(dto: CreateHoldDto, user?: AuthUser, ip?: string) {
    const slotStartUtc = new Date(dto.slotStartUtc);
    if (Number.isNaN(slotStartUtc.getTime())) {
      throw new BadRequestException('INVALID_SLOT_TIME');
    }
    const dateIst = toIstDateString(slotStartUtc);

    // Load doctor_clinic & validate slot against availability rules
    const dcRow = await this.dbService.withSystemContext(async (tx) => {
      const rows = await tx
        .select({
          dc: doctorClinics,
          doctor: doctors,
        })
        .from(doctorClinics)
        .innerJoin(doctors, eq(doctors.id, doctorClinics.doctorId))
        .where(
          and(
            eq(doctorClinics.id, dto.doctorClinicId),
            eq(doctorClinics.isActive, true),
            eq(doctors.isActive, true),
          ),
        )
        .limit(1);
      return rows[0];
    });

    if (!dcRow || dcRow.doctor.verificationStatus !== 'APPROVED') {
      throw new NotFoundException('DOCTOR_CLINIC_NOT_AVAILABLE');
    }

    const daySlots = await this.availability.getSlotsForDoctorClinic(dto.doctorClinicId, dateIst);
    const matchingSlot = daySlots.find(
      (s) => new Date(s.startUtc).getTime() === slotStartUtc.getTime(),
    );
    if (!matchingSlot) {
      throw new BadRequestException('SLOT_OUTSIDE_AVAILABILITY_SCHEDULE');
    }
    if (!matchingSlot.available) {
      throw new ConflictException('SLOT_ALREADY_TAKEN');
    }

    const slotEndUtc = addMinutes(slotStartUtc, dcRow.dc.slotMinutes);
    const holdTtlMin = Number(process.env.BOOKING_HOLD_TTL_MINUTES || 10);
    const holdExpiresAt = addMinutes(new Date(), holdTtlMin);
    const rawHoldToken = randomTokenHex(24);
    const holdTokenHash = sha256Hex(rawHoldToken);
    const policy = buildPolicySnapshot({
      advanceDays: dcRow.dc.advanceDays,
      minNoticeMinutes: dcRow.dc.minNoticeMinutes,
      holdTtlMinutes: holdTtlMin,
    });

    let createdAppt: typeof appointments.$inferSelect;
    try {
      createdAppt = await this.dbService.withSystemContext(async (tx) => {
        const [appt] = await tx
          .insert(appointments)
          .values({
            doctorClinicId: dto.doctorClinicId,
            timeRange: `[${slotStartUtc.toISOString()},${slotEndUtc.toISOString()})`,
            slotStartUtc,
            slotEndUtc,
            status: 'HELD',
            holdExpiresAt,
            holdTokenHash,
            source: dto.source || 'web',
            policySnapshot: policy as unknown as Record<string, unknown>,
            createdBy: user?.userId ?? null,
          })
          .returning();

        await tx.insert(appointmentEvents).values({
          appointmentId: appt.id,
          event: 'HELD',
          actorId: user?.userId ?? null,
          note: `Hold created until ${holdExpiresAt.toISOString()}`,
        });

        return appt;
      });
    } catch (err: unknown) {
      const pgCode = (err as { code?: string; cause?: { code?: string } })?.code ||
        (err as { cause?: { code?: string } })?.cause?.code;
      if (pgCode === '23P01') {
        throw new ConflictException('SLOT_ALREADY_TAKEN');
      }
      throw err;
    }

    await this.availability.invalidateSlotCache(dto.doctorClinicId, dateIst);
    await this.queues.scheduleHoldExpiry(createdAppt.id, holdTtlMin * 60 * 1000);

    await this.audit.log({
      actorId: user?.userId ?? null,
      action: 'APPOINTMENT_HELD',
      entity: 'appointment',
      entityId: createdAppt.id,
      ip,
      meta: { doctorClinicId: dto.doctorClinicId, slotStartUtc: slotStartUtc.toISOString() },
    });

    return {
      appointment: createdAppt,
      holdToken: rawHoldToken,
      holdExpiresAt: holdExpiresAt.toISOString(),
    };
  }

  async confirmAppointment(
    appointmentId: string,
    dto: ConfirmAppointmentDto,
    user: AuthUser,
    ip?: string,
  ) {
    const result = await this.dbService.withSystemContext(async (tx) => {
      const [appt] = await tx
        .select()
        .from(appointments)
        .where(eq(appointments.id, appointmentId))
        .limit(1)
        .for('update');

      if (!appt) throw new NotFoundException('APPOINTMENT_NOT_FOUND');

      // Authorize via either matching createdBy user OR valid guest holdToken
      const tokenMatches =
        Boolean(dto.holdToken) &&
        Boolean(appt.holdTokenHash) &&
        sha256Hex(dto.holdToken!) === appt.holdTokenHash;
      const ownerMatches = appt.createdBy === user.userId;

      if (!tokenMatches && !ownerMatches && user.role !== 'PLATFORM_ADMIN') {
        throw new ForbiddenException('NOT_ALLOWED_TO_CONFIRM_HOLD');
      }

      if (appt.status !== 'HELD') {
        throw new ConflictException(`APPOINTMENT_CANNOT_CONFIRM_FROM_${appt.status}`);
      }

      if (appt.holdExpiresAt && appt.holdExpiresAt < new Date()) {
        await tx
          .update(appointments)
          .set({ status: 'EXPIRED', updatedAt: new Date() })
          .where(eq(appointments.id, appt.id));
        await tx.insert(appointmentEvents).values({
          appointmentId: appt.id,
          event: 'EXPIRED',
          actorId: user.userId,
          note: 'Hold expired before confirmation',
        });
        return null;
      }

      // Resolve patient profile
      let profileId = dto.patientProfileId;
      if (profileId) {
        const [p] = await tx
          .select()
          .from(patientProfiles)
          .where(and(eq(patientProfiles.id, profileId), eq(patientProfiles.userId, user.userId)))
          .limit(1);
        if (!p) throw new ForbiddenException('INVALID_PATIENT_PROFILE');
      } else if (dto.patientDetails) {
        const [p] = await tx
          .insert(patientProfiles)
          .values({
            userId: user.userId,
            name: dto.patientDetails.name,
            gender: dto.patientDetails.gender ?? null,
            dob: dto.patientDetails.dob ?? null,
            relation: dto.patientDetails.relation || 'self',
          })
          .returning();
        profileId = p.id;
      } else {
        const existingProfiles = await tx
          .select()
          .from(patientProfiles)
          .where(and(eq(patientProfiles.userId, user.userId), eq(patientProfiles.isActive, true)))
          .limit(1);
        if (existingProfiles[0]) {
          profileId = existingProfiles[0].id;
        } else {
          const [u] = await tx.select().from(users).where(eq(users.id, user.userId)).limit(1);
          const [p] = await tx
            .insert(patientProfiles)
            .values({
              userId: user.userId,
              name: u?.name || 'Patient',
              relation: 'self',
            })
            .returning();
          profileId = p.id;
        }
      }

      // Record DPDP consent
      await tx.insert(consents).values({
        userId: user.userId,
        purpose: 'BOOKING_PROCESSING',
        version: dto.consentVersion || CURRENT_PRIVACY_VERSION,
      });

      const [dcInfo] = await tx
        .select({
          dc: doctorClinics,
          doctor: doctors,
          clinic: clinics,
        })
        .from(doctorClinics)
        .innerJoin(doctors, eq(doctors.id, doctorClinics.doctorId))
        .innerJoin(clinics, eq(clinics.id, doctorClinics.clinicId))
        .where(eq(doctorClinics.id, appt.doctorClinicId))
        .limit(1);

      const nextStatus: AppointmentStatus = dcInfo.dc.autoAccept
        ? 'CONFIRMED'
        : 'PENDING_DOCTOR_ACCEPT';

      const [updated] = await tx
        .update(appointments)
        .set({
          patientProfileId: profileId,
          createdBy: appt.createdBy ?? user.userId,
          status: nextStatus,
          holdExpiresAt: null,
          holdTokenHash: null,
          notes: dto.notes ?? appt.notes,
          updatedAt: new Date(),
        })
        .where(eq(appointments.id, appt.id))
        .returning();

      await tx.insert(appointmentEvents).values({
        appointmentId: appt.id,
        event: nextStatus,
        actorId: user.userId,
        note: dto.notes,
      });

      const [patientUser] = await tx
        .select()
        .from(users)
        .where(eq(users.id, user.userId))
        .limit(1);
      const [profile] = await tx
        .select()
        .from(patientProfiles)
        .where(eq(patientProfiles.id, profileId!))
        .limit(1);

      return {
        appointment: updated,
        dcInfo,
        patientUser,
        patientName: profile?.name || patientUser?.name || 'Patient',
      };
    });

    if (!result) throw new ConflictException('HOLD_EXPIRED');
    const dateIst = toIstDateString(result.appointment.slotStartUtc);
    await this.availability.invalidateSlotCache(result.appointment.doctorClinicId, dateIst);

    if (result.appointment.status === 'CONFIRMED') {
      await this.messaging.sendConfirmation(result.appointment.id);
      await this.queues.scheduleReminders(result.appointment.id, result.appointment.slotStartUtc);
      if (result.patientUser?.phone && process.env.WHATSAPP_PROVIDER !== 'disabled') {
        await this.messaging.queueAndSendNotification({
          userId: result.patientUser.id,
          recipient: result.patientUser.phone,
          channel: 'whatsapp',
          templateKey: 'booking_confirmed',
          language: 'en',
          variables: {
            patientName: result.patientName,
            doctorName: result.dcInfo.doctor.name,
            clinicName: result.dcInfo.clinic.name,
            slotTime: formatIstDisplay(result.appointment.slotStartUtc, 'en'),
          },
        });
      }
    }

    await this.audit.log({
      actorId: user.userId,
      action: `APPOINTMENT_${result.appointment.status}`,
      entity: 'appointment',
      entityId: result.appointment.id,
      ip,
    });

    return result.appointment;
  }

  async cancelByPatient(
    appointmentId: string,
    dto: CancelAppointmentDto,
    user: AuthUser,
    ip?: string,
  ) {
    const updated = await this.dbService.withRlsContext(user, async (tx) => {
      const [appt] = await tx
        .select()
        .from(appointments)
        .where(eq(appointments.id, appointmentId))
        .limit(1)
        .for('update');
      if (!appt) throw new NotFoundException('APPOINTMENT_NOT_FOUND');

      const policy = buildPolicySnapshot(appt.policySnapshot as Partial<PolicySnapshot>);
      const evalResult = evaluatePatientCancelPolicy({
        status: appt.status as AppointmentStatus,
        slotStartUtc: appt.slotStartUtc,
        nowUtc: new Date(),
        policy,
      });
      if (!evalResult.allowed) {
        throw new BadRequestException(evalResult.reason);
      }

      const [next] = await tx
        .update(appointments)
        .set({ status: 'CANCELLED_BY_PATIENT', updatedAt: new Date() })
        .where(eq(appointments.id, appt.id))
        .returning();

      await tx.insert(appointmentEvents).values({
        appointmentId: appt.id,
        event: 'CANCELLED_BY_PATIENT',
        actorId: user.userId,
        note: dto.reason,
      });

      return next;
    });

    await this.queues.cancelReminders(updated.id);
    await this.availability.invalidateSlotCache(
      updated.doctorClinicId,
      toIstDateString(updated.slotStartUtc),
    );

    await this.audit.log({
      actorId: user.userId,
      action: 'APPOINTMENT_CANCELLED_BY_PATIENT',
      entity: 'appointment',
      entityId: updated.id,
      ip,
    });

    return updated;
  }

  async rescheduleByPatient(
    appointmentId: string,
    dto: RescheduleAppointmentDto,
    user: AuthUser,
    ip?: string,
  ) {
    const newStartUtc = new Date(dto.newSlotStartUtc);
    if (Number.isNaN(newStartUtc.getTime())) {
      throw new BadRequestException('INVALID_NEW_SLOT_TIME');
    }

    const oldAppt = await this.dbService.withRlsContext(user, async (tx) => {
      const [row] = await tx
        .select()
        .from(appointments)
        .where(eq(appointments.id, appointmentId))
        .limit(1);
      if (!row) throw new NotFoundException('APPOINTMENT_NOT_FOUND');
      return row;
    });

    const policy = buildPolicySnapshot(oldAppt.policySnapshot as Partial<PolicySnapshot>);
    const evalResult = evaluatePatientReschedulePolicy({
      status: oldAppt.status as AppointmentStatus,
      slotStartUtc: oldAppt.slotStartUtc,
      nowUtc: new Date(),
      rescheduleCount: oldAppt.rescheduleCount,
      policy,
    });
    if (!evalResult.allowed) {
      throw new BadRequestException(evalResult.reason);
    }

    const newDateIst = toIstDateString(newStartUtc);
    const availableSlots = await this.availability.getSlotsForDoctorClinic(
      oldAppt.doctorClinicId,
      newDateIst,
    );
    const slotMatch = availableSlots.find(
      (s) => new Date(s.startUtc).getTime() === newStartUtc.getTime() && s.available,
    );
    if (!slotMatch) {
      throw new ConflictException('NEW_SLOT_NOT_AVAILABLE');
    }

    let newAppt: typeof appointments.$inferSelect;
    try {
      newAppt = await this.dbService.withSystemContext(async (tx) => {
        const [dc] = await tx
          .select()
          .from(doctorClinics)
          .where(eq(doctorClinics.id, oldAppt.doctorClinicId))
          .limit(1);
        const newEndUtc = addMinutes(newStartUtc, dc.slotMinutes);

        const [changed] = await tx
          .update(appointments)
          .set({ status: 'RESCHEDULED', updatedAt: new Date() })
          .where(and(eq(appointments.id, oldAppt.id), eq(appointments.status, oldAppt.status)))
          .returning({ id: appointments.id });
        if (!changed) throw new ConflictException('APPOINTMENT_STATUS_CHANGED');

        await tx.insert(appointmentEvents).values({
          appointmentId: oldAppt.id,
          event: 'RESCHEDULED',
          actorId: user.userId,
          note: dto.reason || `Rescheduled to ${newStartUtc.toISOString()}`,
        });

        const nextStatus: AppointmentStatus = dc.autoAccept
          ? 'CONFIRMED'
          : 'PENDING_DOCTOR_ACCEPT';

        const [created] = await tx
          .insert(appointments)
          .values({
            doctorClinicId: oldAppt.doctorClinicId,
            patientProfileId: oldAppt.patientProfileId,
            timeRange: `[${newStartUtc.toISOString()},${newEndUtc.toISOString()})`,
            slotStartUtc: newStartUtc,
            slotEndUtc: newEndUtc,
            status: nextStatus,
            source: oldAppt.source,
            rescheduledFromId: oldAppt.id,
            rescheduleCount: oldAppt.rescheduleCount + 1,
            policySnapshot: oldAppt.policySnapshot,
            createdBy: oldAppt.createdBy,
          })
          .returning();

        await tx.insert(appointmentEvents).values({
          appointmentId: created.id,
          event: nextStatus,
          actorId: user.userId,
          note: `Rescheduled from ${oldAppt.id}`,
        });

        return created;
      });
    } catch (err: unknown) {
      const pgCode = (err as { code?: string; cause?: { code?: string } })?.code ||
        (err as { cause?: { code?: string } })?.cause?.code;
      if (pgCode === '23P01') {
        throw new ConflictException('SLOT_ALREADY_TAKEN');
      }
      throw err;
    }

    await this.queues.cancelReminders(oldAppt.id);
    await this.availability.invalidateSlotCache(
      oldAppt.doctorClinicId,
      toIstDateString(oldAppt.slotStartUtc),
    );
    await this.availability.invalidateSlotCache(newAppt.doctorClinicId, newDateIst);
    if (newAppt.status === 'CONFIRMED') {
      await this.messaging.sendConfirmation(newAppt.id);
      await this.queues.scheduleReminders(newAppt.id, newAppt.slotStartUtc);
    }

    await this.audit.log({
      actorId: user.userId,
      action: 'APPOINTMENT_RESCHEDULED',
      entity: 'appointment',
      entityId: newAppt.id,
      ip,
      meta: { oldAppointmentId: oldAppt.id },
    });

    return newAppt;
  }

  async transitionStatus(
    appointmentId: string,
    dto: UpdateAppointmentStatusDto,
    user: AuthUser,
    ip?: string,
  ) {
    const updated = await this.dbService.withRlsContext(user, async (tx) => {
      const [appt] = await tx
        .select()
        .from(appointments)
        .where(eq(appointments.id, appointmentId))
        .limit(1)
        .for('update');
      if (!appt) throw new NotFoundException('APPOINTMENT_NOT_FOUND');

      if (!canTransitionAppointmentStatus(appt.status as AppointmentStatus, dto.status)) {
        throw new BadRequestException(`INVALID_TRANSITION_${appt.status}_TO_${dto.status}`);
      }

      const [next] = await tx
        .update(appointments)
        .set({ status: dto.status, updatedAt: new Date() })
        .where(eq(appointments.id, appt.id))
        .returning();

      await tx.insert(appointmentEvents).values({
        appointmentId: appt.id,
        event: dto.status,
        actorId: user.userId,
        note: dto.note,
      });

      return next;
    });

    if (['CANCELLED_BY_DOCTOR', 'CANCELLED_BY_ADMIN', 'NO_SHOW'].includes(updated.status)) {
      await this.queues.cancelReminders(updated.id);
    }
    if (updated.status === 'CONFIRMED') {
      await this.messaging.sendConfirmation(updated.id);
      await this.queues.scheduleReminders(updated.id, updated.slotStartUtc);
    }
    if (updated.status === 'COMPLETED') {
      await this.queues.enqueueReviewRequest(updated.id);
    }

    await this.availability.invalidateSlotCache(
      updated.doctorClinicId,
      toIstDateString(updated.slotStartUtc),
    );

    await this.audit.log({
      actorId: user.userId,
      action: `APPOINTMENT_STATUS_${dto.status}`,
      entity: 'appointment',
      entityId: updated.id,
      ip,
    });

    return updated;
  }

  async listMyAppointments(user: AuthUser) {
    return this.dbService.withRlsContext(user, async (tx) => {
      return tx
        .select({
          appointment: appointments,
          doctorName: doctors.name,
          doctorSlug: doctors.slug,
          clinicName: clinics.name,
          clinicAddress: clinics.address,
          clinicLat: clinics.lat,
          clinicLng: clinics.lng,
          fee: doctorClinics.fee,
          patientName: patientProfiles.name,
        })
        .from(appointments)
        .innerJoin(doctorClinics, eq(doctorClinics.id, appointments.doctorClinicId))
        .innerJoin(doctors, eq(doctors.id, doctorClinics.doctorId))
        .innerJoin(clinics, eq(clinics.id, doctorClinics.clinicId))
        .leftJoin(patientProfiles, eq(patientProfiles.id, appointments.patientProfileId))
        .where(eq(appointments.createdBy, user.userId))
        .orderBy(desc(appointments.slotStartUtc));
    });
  }

  async getAppointmentDetail(appointmentId: string, user: AuthUser) {
    const row = await this.dbService.withRlsContext(user, async (tx) => {
      const rows = await tx
        .select({
          appointment: appointments,
          doctorName: doctors.name,
          doctorSlug: doctors.slug,
          clinicName: clinics.name,
          clinicAddress: clinics.address,
          clinicLat: clinics.lat,
          clinicLng: clinics.lng,
          fee: doctorClinics.fee,
          patientName: patientProfiles.name,
        })
        .from(appointments)
        .innerJoin(doctorClinics, eq(doctorClinics.id, appointments.doctorClinicId))
        .innerJoin(doctors, eq(doctors.id, doctorClinics.doctorId))
        .innerJoin(clinics, eq(clinics.id, doctorClinics.clinicId))
        .leftJoin(patientProfiles, eq(patientProfiles.id, appointments.patientProfileId))
        .where(eq(appointments.id, appointmentId))
        .limit(1);
      return rows[0];
    });
    if (!row) throw new NotFoundException('APPOINTMENT_NOT_FOUND');

    const events = await this.dbService.withRlsContext(user, async (tx) => {
      return tx
        .select()
        .from(appointmentEvents)
        .where(eq(appointmentEvents.appointmentId, appointmentId))
        .orderBy(desc(appointmentEvents.at));
    });

    return { ...row, events };
  }

  async getIcsForAppointment(appointmentId: string, user: AuthUser): Promise<string> {
    const detail = await this.getAppointmentDetail(appointmentId, user);
    return buildAppointmentIcs({
      id: detail.appointment.id,
      doctorName: detail.doctorName,
      clinicName: detail.clinicName,
      clinicAddress: detail.clinicAddress,
      patientName: detail.patientName || 'Patient',
      startUtc: detail.appointment.slotStartUtc,
      endUtc: detail.appointment.slotEndUtc,
      lat: detail.clinicLat,
      lng: detail.clinicLng,
    });
  }
}

@ApiTags('Appointments')
@Controller()
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Public()
  @RequireTurnstile()
  @RateLimit({ limit: 30, windowSeconds: 60, keyBy: 'ip' })
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @Post('appointments/hold')
  createHold(
    @Body() body: CreateHoldDto,
    @CurrentUser() user: AuthUser | undefined,
    @Req() req: Request,
  ) {
    const dto = createHoldSchema.parse(body);
    return this.appointmentsService.createHold(dto, user, req.ip);
  }

  @ApiBearerAuth()
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @Post('appointments/:id/confirm')
  confirm(
    @Param('id') id: string,
    @Body() body: ConfirmAppointmentDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    const dto = confirmAppointmentSchema.parse(body);
    return this.appointmentsService.confirmAppointment(id, dto, user, req.ip);
  }

  @ApiBearerAuth()
  @Post('appointments/:id/cancel')
  cancel(
    @Param('id') id: string,
    @Body() body: CancelAppointmentDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    const dto = cancelAppointmentSchema.parse(body || {});
    return this.appointmentsService.cancelByPatient(id, dto, user, req.ip);
  }

  @ApiBearerAuth()
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @Post('appointments/:id/reschedule')
  reschedule(
    @Param('id') id: string,
    @Body() body: RescheduleAppointmentDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    const dto = rescheduleAppointmentSchema.parse(body);
    return this.appointmentsService.rescheduleByPatient(id, dto, user, req.ip);
  }

  @ApiBearerAuth()
  @Roles('DOCTOR', 'CLINIC_ADMIN', 'RECEPTIONIST', 'PLATFORM_ADMIN')
  @Post('appointments/:id/status')
  transitionStatus(
    @Param('id') id: string,
    @Body() body: UpdateAppointmentStatusDto,
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
  ) {
    const dto = updateAppointmentStatusSchema.parse(body);
    return this.appointmentsService.transitionStatus(id, dto, user, req.ip);
  }

  @ApiBearerAuth()
  @Get('me/appointments')
  listMyAppointments(@CurrentUser() user: AuthUser) {
    return this.appointmentsService.listMyAppointments(user);
  }

  @ApiBearerAuth()
  @Get('appointments/:id')
  getDetail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.appointmentsService.getAppointmentDetail(id, user);
  }

  @ApiBearerAuth()
  @Get('appointments/:id/ics')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  getIcs(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.appointmentsService.getIcsForAppointment(id, user);
  }
}

@Module({
  imports: [AvailabilityModule, MessagingModule],
  controllers: [AppointmentsController],
  providers: [AppointmentsService],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
