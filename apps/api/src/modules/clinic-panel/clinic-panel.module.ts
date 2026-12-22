import { MessagingModule, MessagingService } from '../messaging/messaging.module';
import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  AddClinicDoctorDto,
  addClinicDoctorSchema,
  addMinutes,
  buildPolicySnapshot,
  CreateClinicStaffDto,
  createClinicStaffSchema,
  normalizeIndianPhone,
  toIstDateString,
  UpdateClinicDto,
  updateClinicSchema,
  WalkInBookingDto,
  walkInBookingSchema,
} from '../../shared';
import * as argon2 from 'argon2';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { Request } from 'express';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { DbService } from '../../db/db.service';
import {
  appointmentEvents,
  appointments,
  clinics,
  doctorClinics,
  doctors,
  memberships,
  patientProfiles,
  users,
} from '../../db/schema';
import { AuditService } from '../audit/audit.module';
import { AvailabilityModule, AvailabilityService } from '../availability/availability.module';

@Injectable()
export class ClinicPanelService {
  constructor(
    private readonly dbService: DbService,
    private readonly availability: AvailabilityService,
    private readonly audit: AuditService,
    private readonly messaging: MessagingService,
  ) {}

  async getOverview(user: AuthUser) {
    if (!user.orgId) throw new ForbiddenException('ORG_MEMBERSHIP_REQUIRED');

    return this.dbService.withRlsContext(user, async (tx) => {
      const orgClinics = await tx
        .select()
        .from(clinics)
        .where(eq(clinics.orgId, user.orgId!));

      const orgDoctors = await tx
        .select()
        .from(doctors)
        .where(eq(doctors.orgId, user.orgId!));

      const clinicIds = orgClinics.map((c) => c.id);
      const bindings = clinicIds.length
        ? await tx
            .select({
              dc: doctorClinics,
              doctorName: doctors.name,
              clinicName: clinics.name,
            })
            .from(doctorClinics)
            .innerJoin(doctors, eq(doctors.id, doctorClinics.doctorId))
            .innerJoin(clinics, eq(clinics.id, doctorClinics.clinicId))
            .where(inArray(doctorClinics.clinicId, clinicIds))
        : [];

      const staff = await tx
        .select({
          membership: memberships,
          name: users.name,
          email: users.email,
          role: users.role,
          status: users.status,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(eq(memberships.orgId, user.orgId!));

      return { clinics: orgClinics, doctors: orgDoctors, bindings, staff };
    });
  }

  async updateClinicProfile(user: AuthUser, dto: UpdateClinicDto) {
    if (!user.orgId) throw new ForbiddenException('ORG_MEMBERSHIP_REQUIRED');
    return this.dbService.withRlsContext(user, async (tx) => {
      const [clinic] = await tx
        .select()
        .from(clinics)
        .where(eq(clinics.orgId, user.orgId!))
        .limit(1);
      if (!clinic) throw new NotFoundException('CLINIC_NOT_FOUND');

      const [updated] = await tx
        .update(clinics)
        .set({
          name: dto.name ?? clinic.name,
          address: dto.address ?? clinic.address,
          areaId: dto.areaId ?? clinic.areaId,
          phone: dto.phone ?? clinic.phone,
          whatsappNumber: dto.whatsappNumber ?? clinic.whatsappNumber,
          facilities: dto.facilities ?? clinic.facilities,
          lat: dto.lat ?? clinic.lat,
          lng: dto.lng ?? clinic.lng,
          updatedAt: new Date(),
        })
        .where(eq(clinics.id, clinic.id))
        .returning();
      return updated;
    });
  }

  async addStaff(user: AuthUser, dto: CreateClinicStaffDto, ip?: string) {
    if (!user.orgId) throw new ForbiddenException('ORG_MEMBERSHIP_REQUIRED');
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    const appRole = dto.role === 'admin' ? 'CLINIC_ADMIN' : 'RECEPTIONIST';

    const created = await this.dbService.withSystemContext(async (tx) => {
      const [staffUser] = await tx
        .insert(users)
        .values({
          name: dto.name,
          email: dto.email.toLowerCase(),
          phone: dto.phone ? normalizeIndianPhone(dto.phone) : null,
          passwordHash,
          role: appRole,
          status: 'ACTIVE',
        })
        .returning();

      const [member] = await tx
        .insert(memberships)
        .values({
          orgId: user.orgId!,
          userId: staffUser.id,
          role: dto.role,
          permissions: dto.permissions || { canBookWalkin: true },
        })
        .returning();

      return { user: { id: staffUser.id, name: staffUser.name, email: staffUser.email, role: staffUser.role }, membership: member };
    });

    await this.audit.log({
      actorId: user.userId,
      action: 'CLINIC_STAFF_ADDED',
      entity: 'membership',
      entityId: created.membership.id,
      ip,
    });
    return created;
  }

  async addDoctorToClinic(user: AuthUser, dto: AddClinicDoctorDto) {
    if (!user.orgId) throw new ForbiddenException('ORG_MEMBERSHIP_REQUIRED');
    return this.dbService.withRlsContext(user, async (tx) => {
      const [clinic] = await tx
        .select()
        .from(clinics)
        .where(and(eq(clinics.id, dto.clinicId), eq(clinics.orgId, user.orgId!)))
        .limit(1);
      if (!clinic) throw new ForbiddenException('CLINIC_NOT_IN_ORG');

      const [dc] = await tx
        .insert(doctorClinics)
        .values({
          doctorId: dto.doctorId,
          clinicId: dto.clinicId,
          fee: dto.fee,
          followupFee: dto.followupFee ?? null,
          slotMinutes: dto.slotMinutes,
          bufferMinutes: dto.bufferMinutes,
          autoAccept: dto.autoAccept,
        })
        .returning();
      return dc;
    });
  }

  async listClinicAppointments(user: AuthUser) {
    if (!user.orgId) throw new ForbiddenException('ORG_MEMBERSHIP_REQUIRED');
    // PostgreSQL RLS automatically scopes appointments to user.orgId!
    return this.dbService.withRlsContext(user, async (tx) => {
      return tx
        .select({
          appointment: appointments,
          doctorName: doctors.name,
          clinicName: clinics.name,
          patientName: patientProfiles.name,
        })
        .from(appointments)
        .innerJoin(doctorClinics, eq(doctorClinics.id, appointments.doctorClinicId))
        .innerJoin(doctors, eq(doctors.id, doctorClinics.doctorId))
        .innerJoin(clinics, eq(clinics.id, doctorClinics.clinicId))
        .leftJoin(patientProfiles, eq(patientProfiles.id, appointments.patientProfileId))
        .orderBy(desc(appointments.slotStartUtc))
        .limit(200);
    });
  }

  async createWalkInBooking(user: AuthUser, dto: WalkInBookingDto, ip?: string) {
    if (!user.orgId) throw new ForbiddenException('ORG_MEMBERSHIP_REQUIRED');
    const phone = normalizeIndianPhone(dto.patientPhone);
    const slotStartUtc = new Date(dto.slotStartUtc);

    // Verify doctorClinic belongs to user's org via RLS
    const dcRow = await this.dbService.withRlsContext(user, async (tx) => {
      const rows = await tx
        .select({ dc: doctorClinics, clinic: clinics })
        .from(doctorClinics)
        .innerJoin(clinics, eq(clinics.id, doctorClinics.clinicId))
        .where(and(eq(doctorClinics.id, dto.doctorClinicId), eq(clinics.orgId, user.orgId!)))
        .limit(1);
      return rows[0];
    });
    if (!dcRow) throw new ForbiddenException('DOCTOR_CLINIC_NOT_IN_ORG');

    const slotEndUtc = addMinutes(slotStartUtc, dcRow.dc.slotMinutes);

    let appt: typeof appointments.$inferSelect;
    try {
      appt = await this.dbService.withSystemContext(async (tx) => {
        let [patientUser] = await tx.select().from(users).where(eq(users.phone, phone)).limit(1);
        if (!patientUser) {
          [patientUser] = await tx
            .insert(users)
            .values({ name: dto.patientName, phone, role: 'PATIENT', status: 'ACTIVE' })
            .returning();
        }
        const [profile] = await tx
          .insert(patientProfiles)
          .values({
            userId: patientUser.id,
            name: dto.patientName,
            gender: dto.patientGender ?? null,
            relation: 'self',
          })
          .returning();

        const [created] = await tx
          .insert(appointments)
          .values({
            doctorClinicId: dto.doctorClinicId,
            patientProfileId: profile.id,
            timeRange: `[${slotStartUtc.toISOString()},${slotEndUtc.toISOString()})`,
            slotStartUtc,
            slotEndUtc,
            status: 'CONFIRMED',
            source: dto.source,
            policySnapshot: buildPolicySnapshot() as unknown as Record<string, unknown>,
            notes: dto.notes ?? null,
            createdBy: patientUser.id,
          })
          .returning();

        await tx.insert(appointmentEvents).values({
          appointmentId: created.id,
          event: 'CONFIRMED',
          actorId: user.userId,
          note: `Front-desk ${dto.source} booking`,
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

    await this.messaging.sendConfirmation(appt.id);
    await this.availability.invalidateSlotCache(
      dto.doctorClinicId,
      toIstDateString(slotStartUtc),
    );
    await this.audit.log({
      actorId: user.userId,
      action: 'WALKIN_APPOINTMENT_CREATED',
      entity: 'appointment',
      entityId: appt.id,
      ip,
    });
    return appt;
  }
}

@ApiTags('Clinic & Receptionist Panel')
@ApiBearerAuth()
@Controller('clinic')
export class ClinicPanelController {
  constructor(private readonly service: ClinicPanelService) {}

  @Roles('CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR')
  @Get('overview')
  getOverview(@CurrentUser() user: AuthUser) {
    return this.service.getOverview(user);
  }

  @Roles('CLINIC_ADMIN')
  @Put('profile')
  updateProfile(@CurrentUser() user: AuthUser, @Body() body: UpdateClinicDto) {
    const dto = updateClinicSchema.parse(body);
    return this.service.updateClinicProfile(user, dto);
  }

  @Roles('CLINIC_ADMIN')
  @Post('staff')
  addStaff(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateClinicStaffDto,
    @Req() req: Request,
  ) {
    const dto = createClinicStaffSchema.parse(body);
    return this.service.addStaff(user, dto, req.ip);
  }

  @Roles('CLINIC_ADMIN')
  @Post('doctors')
  addDoctor(@CurrentUser() user: AuthUser, @Body() body: AddClinicDoctorDto) {
    const dto = addClinicDoctorSchema.parse(body);
    return this.service.addDoctorToClinic(user, dto);
  }

  @Roles('CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR')
  @Get('appointments')
  listAppointments(@CurrentUser() user: AuthUser) {
    return this.service.listClinicAppointments(user);
  }

  @Roles('CLINIC_ADMIN', 'RECEPTIONIST', 'DOCTOR')
  @Post('appointments')
  createWalkIn(
    @CurrentUser() user: AuthUser,
    @Body() body: WalkInBookingDto,
    @Req() req: Request,
  ) {
    const dto = walkInBookingSchema.parse(body);
    return this.service.createWalkInBooking(user, dto, req.ip);
  }
}

@Module({
  imports: [AvailabilityModule, MessagingModule],
  controllers: [ClinicPanelController],
  providers: [ClinicPanelService],
})
export class ClinicPanelModule {}
