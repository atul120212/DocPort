import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  adminCreateClinicSchema,
  adminCreateDoctorSchema,
  blockNumberSchema,
  createAdminStaffUserSchema,
  createFeaturedListingSchema,
  csvImportDoctorsSchema,
  maskPhone,
  moderateReviewSchema,
  normalizeIndianPhone,
  updateClinicLocationSchema,
  upsertAreaSchema,
  upsertNotificationTemplateSchema,
  upsertSpecialtySchema,
  upsertSymptomSchema,
  verifyDoctorSchema,
} from '../../shared';
import * as argon2 from 'argon2';
import { parse } from 'csv-parse/sync';
import { desc, eq, sql } from 'drizzle-orm';
import { Request } from 'express';
import { z } from 'zod';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { DbService } from '../../db/db.service';
import {
  appointments,
  areas,
  auditLogs,
  blockedNumbers,
  cities,
  clinics,
  doctorClinics,
  doctors,
  featuredListings,
  memberships,
  notifications,
  notificationTemplates,
  organizations,
  patientProfiles,
  reviews,
  specialties,
  symptoms,
  users,
  verificationDocuments,
} from '../../db/schema';
import { STORAGE_PROVIDER } from '../../providers/providers.module';
import { StorageProvider } from '../../providers/storage.provider';
import { AuditService } from '../audit/audit.module';
import { MessagingModule, MessagingService } from '../messaging/messaging.module';

@Injectable()
export class AdminService {
  constructor(
    private readonly dbService: DbService,
    private readonly audit: AuditService,
    private readonly messaging: MessagingService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  async listDoctors(status?: string) {
    return this.dbService.withSystemContext(async (tx) => {
      const rows = status
        ? await tx
            .select()
            .from(doctors)
            .where(eq(doctors.verificationStatus, status))
            .orderBy(desc(doctors.createdAt))
        : await tx.select().from(doctors).orderBy(desc(doctors.createdAt));

      const docs = await tx.select().from(verificationDocuments);
      const signedDocs = await Promise.all(
        docs.map(async (d) => ({
          ...d,
          signedUrl: await this.storage.createPrivateReadUrl({ key: d.fileKey }),
        })),
      );
      return rows.map((doc) => ({
        ...doc,
        documents: signedDocs.filter((d) => d.doctorId === doc.id),
      }));
    });
  }

  async verifyDoctor(
    admin: AuthUser,
    doctorId: string,
    dto: z.infer<typeof verifyDoctorSchema>,
    ip?: string,
  ) {
    const updated = await this.dbService.withSystemContext(async (tx) => {
      const [next] = await tx
        .update(doctors)
        .set({
          verificationStatus: dto.status,
          rejectionReason: dto.status === 'REJECTED' ? dto.reason || 'Documents rejected' : null,
          verifiedAt: dto.status === 'APPROVED' ? new Date() : null,
          updatedAt: new Date(),
        })
        .where(eq(doctors.id, doctorId))
        .returning();
      if (!next) throw new NotFoundException('DOCTOR_NOT_FOUND');

      await tx
        .update(verificationDocuments)
        .set({
          status: dto.status,
          reviewedBy: admin.userId,
          reviewedAt: new Date(),
          rejectionReason: dto.reason ?? null,
        })
        .where(eq(verificationDocuments.doctorId, doctorId));

      return next;
    });

    await this.audit.log({
      actorId: admin.userId,
      action: `ADMIN_DOCTOR_${dto.status}`,
      entity: 'doctor',
      entityId: doctorId,
      ip,
      meta: { reason: dto.reason },
    });
    return updated;
  }

  async createDoctor(
    admin: AuthUser,
    dto: z.infer<typeof adminCreateDoctorSchema>,
    ip?: string,
  ) {
    const passwordHash = await argon2.hash('Password@123', { type: argon2.argon2id });
    const slugBase = dto.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const slug = `${slugBase}-${Math.random().toString(36).slice(2, 6)}`;

    const created = await this.dbService.withSystemContext(async (tx) => {
      const [u] = await tx
        .insert(users)
        .values({
          name: dto.name,
          email: dto.email?.toLowerCase() || `${slug}@aligarhdoctorfinder.in`,
          phone: dto.phone ? normalizeIndianPhone(dto.phone) : null,
          passwordHash,
          role: 'DOCTOR',
          status: 'ACTIVE',
        })
        .returning();

      const [org] = await tx
        .insert(organizations)
        .values({ type: 'solo', name: `${dto.name} Practice` })
        .returning();

      await tx.insert(memberships).values({ orgId: org.id, userId: u.id, role: 'owner' });

      const [doc] = await tx
        .insert(doctors)
        .values({
          userId: u.id,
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
          verificationStatus: dto.verificationStatus,
          verifiedAt: dto.verificationStatus === 'APPROVED' ? new Date() : null,
        })
        .returning();

      if (dto.clinicId) {
        await tx.insert(doctorClinics).values({
          doctorId: doc.id,
          clinicId: dto.clinicId,
          fee: dto.fee ?? 400,
        });
      }
      return doc;
    });

    await this.audit.log({
      actorId: admin.userId,
      action: 'ADMIN_DOCTOR_CREATED',
      entity: 'doctor',
      entityId: created.id,
      ip,
    });
    return created;
  }

  async softDeactivateDoctor(admin: AuthUser, doctorId: string, ip?: string) {
    const updated = await this.dbService.withSystemContext(async (tx) => {
      const [doc] = await tx
        .update(doctors)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(doctors.id, doctorId))
        .returning();
      if (!doc) throw new NotFoundException('DOCTOR_NOT_FOUND');
      return doc;
    });
    await this.audit.log({
      actorId: admin.userId,
      action: 'ADMIN_DOCTOR_DEACTIVATED',
      entity: 'doctor',
      entityId: doctorId,
      ip,
    });
    return updated;
  }

  async importDoctorsCsv(admin: AuthUser, csvContent: string, ip?: string) {
    const records = parse(csvContent, { columns: true, skip_empty_lines: true, trim: true }) as Array<
      Record<string, string>
    >;
    const allSpecs = await this.dbService.withSystemContext((tx) => tx.select().from(specialties));
    const specSlugMap = new Map(allSpecs.map((s) => [s.slug, s.id]));
    let imported = 0;

    for (const row of records) {
      const specId = specSlugMap.get(row.specialty_slug) || allSpecs[0]?.id;
      if (!row.name || !specId) continue;
      await this.createDoctor(
        admin,
        {
          name: row.name,
          email: row.email || undefined,
          phone: row.phone || undefined,
          qualifications: (row.qualifications || 'MBBS').split('|').map((s) => s.trim()),
          experienceYears: Number(row.experience_years || 5),
          specialtyIds: [specId],
          languages: (row.languages || 'Hindi|English').split('|').map((s) => s.trim()),
          regCouncil: row.reg_council || 'UP Medical Council',
          regNumber: row.reg_number || `IMP-${Date.now()}-${imported}`,
          verificationStatus: 'PENDING',
        },
        ip,
      );
      imported++;
    }
    return { imported };
  }

  async listClinics() {
    return this.dbService.withSystemContext((tx) => tx.select().from(clinics));
  }

  async createClinic(admin: AuthUser, dto: z.infer<typeof adminCreateClinicSchema>, ip?: string) {
    const slug = `${dto.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Math.random().toString(36).slice(2, 5)}`;
    const created = await this.dbService.withSystemContext(async (tx) => {
      const [org] = await tx
        .insert(organizations)
        .values({ type: 'clinic', name: dto.name })
        .returning();
      const [clinic] = await tx
        .insert(clinics)
        .values({
          orgId: org.id,
          name: dto.name,
          slug,
          address: dto.address,
          areaId: dto.areaId,
          lat: dto.lat,
          lng: dto.lng,
          phone: normalizeIndianPhone(dto.phone),
          whatsappNumber: dto.whatsappNumber ? normalizeIndianPhone(dto.whatsappNumber) : null,
          facilities: dto.facilities,
        })
        .returning();
      return clinic;
    });
    await this.audit.log({
      actorId: admin.userId,
      action: 'ADMIN_CLINIC_CREATED',
      entity: 'clinic',
      entityId: created.id,
      ip,
    });
    return created;
  }

  async updateClinicLocation(
    admin: AuthUser,
    clinicId: string,
    dto: z.infer<typeof updateClinicLocationSchema>,
    ip?: string,
  ) {
    const updated = await this.dbService.withSystemContext(async (tx) => {
      const [row] = await tx
        .update(clinics)
        .set({
          lat: dto.lat,
          lng: dto.lng,
          ...(dto.address ? { address: dto.address } : {}),
          updatedAt: new Date(),
        })
        .where(eq(clinics.id, clinicId))
        .returning();
      if (!row) throw new NotFoundException('CLINIC_NOT_FOUND');
      return row;
    });
    await this.audit.log({
      actorId: admin.userId,
      action: 'ADMIN_CLINIC_PIN_UPDATED',
      entity: 'clinic',
      entityId: clinicId,
      ip,
      meta: { lat: dto.lat, lng: dto.lng },
    });
    return updated;
  }

  async softDeactivateClinic(admin: AuthUser, clinicId: string, ip?: string) {
    const updated = await this.dbService.withSystemContext(async (tx) => {
      const [row] = await tx
        .update(clinics)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(clinics.id, clinicId))
        .returning();
      if (!row) throw new NotFoundException('CLINIC_NOT_FOUND');
      return row;
    });
    await this.audit.log({
      actorId: admin.userId,
      action: 'ADMIN_CLINIC_DEACTIVATED',
      entity: 'clinic',
      entityId: clinicId,
      ip,
    });
    return updated;
  }

  async listAppointments(viewer: AuthUser, ip?: string) {
    const rows = await this.dbService.withSystemContext(async (tx) => {
      return tx
        .select({
          appointment: appointments,
          doctorName: doctors.name,
          clinicName: clinics.name,
          patientName: patientProfiles.name,
          patientPhone: users.phone,
        })
        .from(appointments)
        .innerJoin(doctorClinics, eq(doctorClinics.id, appointments.doctorClinicId))
        .innerJoin(doctors, eq(doctors.id, doctorClinics.doctorId))
        .innerJoin(clinics, eq(clinics.id, doctorClinics.clinicId))
        .leftJoin(patientProfiles, eq(patientProfiles.id, appointments.patientProfileId))
        .leftJoin(users, eq(users.id, appointments.createdBy))
        .orderBy(desc(appointments.slotStartUtc))
        .limit(200);
    });

    await this.audit.log({
      actorId: viewer.userId,
      action: 'ADMIN_PATIENT_APPOINTMENTS_VIEWED',
      entity: 'appointment',
      entityId: 'list',
      ip,
      meta: { count: rows.length },
    });

    // Support agents get masked phone numbers (PDF Section 9.2)
    return rows.map((r) => ({
      ...r,
      patientPhone:
        viewer.role === 'SUPPORT_AGENT' && r.patientPhone
          ? maskPhone(r.patientPhone)
          : r.patientPhone,
    }));
  }

  async upsertArea(dto: z.infer<typeof upsertAreaSchema>) {
    return this.dbService.withSystemContext(async (tx) => {
      const [row] = await tx
        .insert(areas)
        .values(dto)
        .onConflictDoNothing()
        .returning();
      return row;
    });
  }

  async upsertSpecialty(dto: z.infer<typeof upsertSpecialtySchema>) {
    return this.dbService.withSystemContext(async (tx) => {
      const [row] = await tx
        .insert(specialties)
        .values(dto)
        .onConflictDoNothing()
        .returning();
      return row;
    });
  }

  async upsertSymptom(dto: z.infer<typeof upsertSymptomSchema>) {
    return this.dbService.withSystemContext(async (tx) => {
      const [row] = await tx.insert(symptoms).values(dto).returning();
      return row;
    });
  }

  async listReviews() {
    return this.dbService.withSystemContext(async (tx) => {
      return tx
        .select({
          review: reviews,
          doctorName: doctors.name,
          patientName: users.name,
        })
        .from(reviews)
        .innerJoin(doctors, eq(doctors.id, reviews.doctorId))
        .innerJoin(users, eq(users.id, reviews.patientUserId))
        .orderBy(desc(reviews.createdAt))
        .limit(100);
    });
  }

  async moderateReview(
    actor: AuthUser,
    reviewId: string,
    dto: z.infer<typeof moderateReviewSchema>,
    ip?: string,
  ) {
    const updated = await this.dbService.withSystemContext(async (tx) => {
      const [row] = await tx
        .update(reviews)
        .set({ status: dto.status })
        .where(eq(reviews.id, reviewId))
        .returning();
      if (!row) throw new NotFoundException('REVIEW_NOT_FOUND');
      return row;
    });
    await this.audit.log({
      actorId: actor.userId,
      action: `REVIEW_MODERATED_${dto.status}`,
      entity: 'review',
      entityId: reviewId,
      ip,
      meta: { note: dto.note },
    });
    return updated;
  }

  async listFeatured() {
    return this.dbService.withSystemContext(async (tx) => {
      return tx
        .select({
          featured: featuredListings,
          doctorName: doctors.name,
          doctorSlug: doctors.slug,
        })
        .from(featuredListings)
        .innerJoin(doctors, eq(doctors.id, featuredListings.doctorId))
        .orderBy(featuredListings.position);
    });
  }

  async createFeatured(admin: AuthUser, dto: z.infer<typeof createFeaturedListingSchema>, ip?: string) {
    const created = await this.dbService.withSystemContext(async (tx) => {
      const [row] = await tx
        .insert(featuredListings)
        .values({
          doctorId: dto.doctorId,
          cityId: dto.cityId,
          specialtyId: dto.specialtyId ?? null,
          startAt: new Date(dto.startAt),
          endAt: new Date(dto.endAt),
          position: dto.position,
        })
        .returning();
      return row;
    });
    await this.audit.log({
      actorId: admin.userId,
      action: 'FEATURED_LISTING_CREATED',
      entity: 'featured_listing',
      entityId: created.id,
      ip,
    });
    return created;
  }

  async deleteFeatured(id: string) {
    await this.dbService.withSystemContext(async (tx) => {
      await tx.delete(featuredListings).where(eq(featuredListings.id, id));
    });
    return { deleted: true };
  }

  async listNotificationTemplates() {
    return this.dbService.withSystemContext((tx) => tx.select().from(notificationTemplates));
  }

  async upsertNotificationTemplate(dto: z.infer<typeof upsertNotificationTemplateSchema>) {
    return this.dbService.withSystemContext(async (tx) => {
      const [row] = await tx
        .insert(notificationTemplates)
        .values(dto)
        .onConflictDoUpdate({
          target: [
            notificationTemplates.key,
            notificationTemplates.channel,
            notificationTemplates.language,
          ],
          set: {
            body: dto.body,
            subject: dto.subject ?? null,
            isActive: dto.isActive,
            updatedAt: new Date(),
          },
        })
        .returning();
      return row;
    });
  }

  async getAnalytics() {
    return this.dbService.withSystemContext(async (_tx, client) => {
      const totals = await client.query(`
        SELECT
          COUNT(*)::int AS total_appointments,
          COUNT(*) FILTER (WHERE status = 'CONFIRMED')::int AS confirmed,
          COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed,
          COUNT(*) FILTER (WHERE status = 'NO_SHOW')::int AS no_shows,
          COUNT(*) FILTER (WHERE status LIKE 'CANCELLED%')::int AS cancelled
        FROM appointments
      `);
      const doctorsCount = await client.query(`
        SELECT
          COUNT(*) FILTER (WHERE verification_status = 'APPROVED' AND is_active = TRUE)::int AS active_verified_doctors,
          COUNT(*) FILTER (WHERE verification_status = 'PENDING')::int AS pending_doctors
        FROM doctors
      `);
      const byArea = await client.query(`
        SELECT a.name_en, COUNT(ap.id)::int AS bookings
        FROM areas a
        LEFT JOIN clinics c ON c.area_id = a.id
        LEFT JOIN doctor_clinics dc ON dc.clinic_id = c.id
        LEFT JOIN appointments ap ON ap.doctor_clinic_id = dc.id
        GROUP BY a.id, a.name_en
        ORDER BY bookings DESC
      `);
      const bySpecialty = await client.query(`
        SELECT s.name_en, COUNT(ap.id)::int AS bookings
        FROM specialties s
        LEFT JOIN doctors d ON s.id = ANY(d.specialty_ids)
        LEFT JOIN doctor_clinics dc ON dc.doctor_id = d.id
        LEFT JOIN appointments ap ON ap.doctor_clinic_id = dc.id
        GROUP BY s.id, s.name_en
        ORDER BY bookings DESC
      `);

      return {
        appointments: totals.rows[0],
        doctors: doctorsCount.rows[0],
        byArea: byArea.rows,
        bySpecialty: bySpecialty.rows,
      };
    });
  }

  async listAuditLogs(limit = 150) {
    return this.dbService.withSystemContext((tx) =>
      tx.select().from(auditLogs).orderBy(desc(auditLogs.at)).limit(limit),
    );
  }

  async listUsers(viewer: AuthUser) {
    const rows = await this.dbService.withSystemContext((tx) =>
      tx
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          phone: users.phone,
          role: users.role,
          status: users.status,
          lastLogin: users.lastLogin,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt))
        .limit(200),
    );
    return rows.map((u) => ({
      ...u,
      phone: viewer.role === 'SUPPORT_AGENT' && u.phone ? maskPhone(u.phone) : u.phone,
    }));
  }

  async createStaffUser(admin: AuthUser, dto: z.infer<typeof createAdminStaffUserSchema>, ip?: string) {
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    const created = await this.dbService.withSystemContext(async (tx) => {
      const [u] = await tx
        .insert(users)
        .values({
          name: dto.name,
          email: dto.email.toLowerCase(),
          passwordHash,
          role: dto.role,
          status: 'ACTIVE',
        })
        .returning({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          status: users.status,
        });
      return u;
    });
    await this.audit.log({
      actorId: admin.userId,
      action: 'ADMIN_USER_CREATED',
      entity: 'user',
      entityId: created.id,
      ip,
      meta: { role: dto.role },
    });
    return created;
  }

  async updateUserStatus(admin: AuthUser, userId: string, status: 'ACTIVE' | 'SUSPENDED' | 'DELETED', ip?: string) {
    const updated = await this.dbService.withSystemContext(async (tx) => {
      const [u] = await tx
        .update(users)
        .set({ status, ...(status === 'DELETED' ? { deletedAt: new Date() } : {}) })
        .where(eq(users.id, userId))
        .returning({ id: users.id, status: users.status });
      if (!u) throw new NotFoundException('USER_NOT_FOUND');
      return u;
    });
    await this.audit.log({
      actorId: admin.userId,
      action: `ADMIN_USER_STATUS_${status}`,
      entity: 'user',
      entityId: userId,
      ip,
    });
    return updated;
  }

  async listBlockedNumbers() {
    return this.dbService.withSystemContext((tx) =>
      tx.select().from(blockedNumbers).orderBy(desc(blockedNumbers.at)),
    );
  }

  async blockNumber(admin: AuthUser, dto: z.infer<typeof blockNumberSchema>, ip?: string) {
    const phone = normalizeIndianPhone(dto.phone);
    const created = await this.dbService.withSystemContext(async (tx) => {
      const [row] = await tx
        .insert(blockedNumbers)
        .values({
          phone,
          reason: dto.reason,
          createdBy: admin.userId,
        })
        .onConflictDoUpdate({
          target: blockedNumbers.phone,
          set: { reason: dto.reason, createdBy: admin.userId, at: new Date() },
        })
        .returning();
      return row;
    });
    await this.audit.log({
      actorId: admin.userId,
      action: 'PHONE_NUMBER_BLOCKED',
      entity: 'blocked_number',
      entityId: created.id,
      ip,
    });
    return created;
  }

  async unblockNumber(admin: AuthUser, id: string, ip?: string) {
    await this.dbService.withSystemContext(async (tx) => {
      await tx.delete(blockedNumbers).where(eq(blockedNumbers.id, id));
    });
    await this.audit.log({
      actorId: admin.userId,
      action: 'PHONE_NUMBER_UNBLOCKED',
      entity: 'blocked_number',
      entityId: id,
      ip,
    });
    return { unblocked: true };
  }

  async getCities() {
    return this.dbService.withSystemContext((tx) => tx.select().from(cities));
  }
}

@ApiTags('Admin Console')
@ApiBearerAuth()
@Controller('admin')
export class AdminController {
  constructor(
    private readonly service: AdminService,
    private readonly messaging: MessagingService,
  ) {}

  @Roles('PLATFORM_ADMIN', 'SUPPORT_AGENT')
  @Get('doctors')
  listDoctors(@Query('status') status?: string) {
    return this.service.listDoctors(status);
  }

  @Roles('PLATFORM_ADMIN', 'SUPPORT_AGENT')
  @Get('doctors/pending')
  listPendingDoctors() {
    return this.service.listDoctors('PENDING');
  }

  @Roles('PLATFORM_ADMIN')
  @Post('doctors')
  createDoctor(
    @CurrentUser() user: AuthUser,
    @Body() body: z.infer<typeof adminCreateDoctorSchema>,
    @Req() req: Request,
  ) {
    return this.service.createDoctor(user, adminCreateDoctorSchema.parse(body), req.ip);
  }

  @Roles('PLATFORM_ADMIN')
  @Post('doctors/import-csv')
  importCsv(
    @CurrentUser() user: AuthUser,
    @Body() body: z.infer<typeof csvImportDoctorsSchema>,
    @Req() req: Request,
  ) {
    const dto = csvImportDoctorsSchema.parse(body);
    return this.service.importDoctorsCsv(user, dto.csvContent, req.ip);
  }

  @Roles('PLATFORM_ADMIN')
  @Post('doctors/:id/verify')
  verifyDoctor(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: z.infer<typeof verifyDoctorSchema>,
    @Req() req: Request,
  ) {
    return this.service.verifyDoctor(user, id, verifyDoctorSchema.parse(body), req.ip);
  }

  @Roles('PLATFORM_ADMIN')
  @Delete('doctors/:id')
  deactivateDoctor(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.service.softDeactivateDoctor(user, id, req.ip);
  }

  @Roles('PLATFORM_ADMIN', 'SUPPORT_AGENT')
  @Get('clinics')
  listClinics() {
    return this.service.listClinics();
  }

  @Roles('PLATFORM_ADMIN')
  @Post('clinics')
  createClinic(
    @CurrentUser() user: AuthUser,
    @Body() body: z.infer<typeof adminCreateClinicSchema>,
    @Req() req: Request,
  ) {
    return this.service.createClinic(user, adminCreateClinicSchema.parse(body), req.ip);
  }

  @Roles('PLATFORM_ADMIN')
  @Patch('clinics/:id/location')
  updateClinicLocation(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: z.infer<typeof updateClinicLocationSchema>,
    @Req() req: Request,
  ) {
    return this.service.updateClinicLocation(user, id, updateClinicLocationSchema.parse(body), req.ip);
  }

  @Roles('PLATFORM_ADMIN')
  @Delete('clinics/:id')
  deactivateClinic(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.service.softDeactivateClinic(user, id, req.ip);
  }

  @Roles('PLATFORM_ADMIN', 'SUPPORT_AGENT')
  @Get('appointments')
  listAppointments(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.service.listAppointments(user, req.ip);
  }

  @Roles('PLATFORM_ADMIN')
  @Get('cities')
  getCities() {
    return this.service.getCities();
  }

  @Roles('PLATFORM_ADMIN')
  @Post('areas')
  upsertArea(@Body() body: z.infer<typeof upsertAreaSchema>) {
    return this.service.upsertArea(upsertAreaSchema.parse(body));
  }

  @Roles('PLATFORM_ADMIN')
  @Post('specialties')
  upsertSpecialty(@Body() body: z.infer<typeof upsertSpecialtySchema>) {
    return this.service.upsertSpecialty(upsertSpecialtySchema.parse(body));
  }

  @Roles('PLATFORM_ADMIN')
  @Post('symptoms')
  upsertSymptom(@Body() body: z.infer<typeof upsertSymptomSchema>) {
    return this.service.upsertSymptom(upsertSymptomSchema.parse(body));
  }

  @Roles('PLATFORM_ADMIN', 'SUPPORT_AGENT')
  @Get('reviews')
  listReviews() {
    return this.service.listReviews();
  }

  @Roles('PLATFORM_ADMIN', 'SUPPORT_AGENT')
  @Post('reviews/:id/moderate')
  moderateReview(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: z.infer<typeof moderateReviewSchema>,
    @Req() req: Request,
  ) {
    return this.service.moderateReview(user, id, moderateReviewSchema.parse(body), req.ip);
  }

  @Roles('PLATFORM_ADMIN')
  @Get('featured')
  listFeatured() {
    return this.service.listFeatured();
  }

  @Roles('PLATFORM_ADMIN')
  @Post('featured')
  createFeatured(
    @CurrentUser() user: AuthUser,
    @Body() body: z.infer<typeof createFeaturedListingSchema>,
    @Req() req: Request,
  ) {
    return this.service.createFeatured(user, createFeaturedListingSchema.parse(body), req.ip);
  }

  @Roles('PLATFORM_ADMIN')
  @Delete('featured/:id')
  deleteFeatured(@Param('id') id: string) {
    return this.service.deleteFeatured(id);
  }

  @Roles('PLATFORM_ADMIN')
  @Get('notification-templates')
  listTemplates() {
    return this.service.listNotificationTemplates();
  }

  @Roles('PLATFORM_ADMIN')
  @Put('notification-templates')
  upsertTemplate(@Body() body: z.infer<typeof upsertNotificationTemplateSchema>) {
    return this.service.upsertNotificationTemplate(upsertNotificationTemplateSchema.parse(body));
  }

  @Roles('PLATFORM_ADMIN', 'SUPPORT_AGENT')
  @Get('notification-logs')
  listNotificationLogs() {
    return this.messaging.listRecentLogs(100);
  }

  @Roles('PLATFORM_ADMIN')
  @Get('analytics')
  getAnalytics() {
    return this.service.getAnalytics();
  }

  @Roles('PLATFORM_ADMIN')
  @Get('audit-logs')
  getAuditLogs() {
    return this.service.listAuditLogs(150);
  }

  @Roles('PLATFORM_ADMIN', 'SUPPORT_AGENT')
  @Get('users')
  listUsers(@CurrentUser() user: AuthUser) {
    return this.service.listUsers(user);
  }

  @Roles('PLATFORM_ADMIN')
  @Post('users')
  createUser(
    @CurrentUser() user: AuthUser,
    @Body() body: z.infer<typeof createAdminStaffUserSchema>,
    @Req() req: Request,
  ) {
    return this.service.createStaffUser(user, createAdminStaffUserSchema.parse(body), req.ip);
  }

  @Roles('PLATFORM_ADMIN')
  @Patch('users/:id/status')
  updateUserStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { status: 'ACTIVE' | 'SUSPENDED' | 'DELETED' },
    @Req() req: Request,
  ) {
    return this.service.updateUserStatus(user, id, body.status, req.ip);
  }

  @Roles('PLATFORM_ADMIN', 'SUPPORT_AGENT')
  @Get('blocked-numbers')
  listBlockedNumbers() {
    return this.service.listBlockedNumbers();
  }

  @Roles('PLATFORM_ADMIN', 'SUPPORT_AGENT')
  @Post('blocked-numbers')
  blockNumber(
    @CurrentUser() user: AuthUser,
    @Body() body: z.infer<typeof blockNumberSchema>,
    @Req() req: Request,
  ) {
    return this.service.blockNumber(user, blockNumberSchema.parse(body), req.ip);
  }

  @Roles('PLATFORM_ADMIN')
  @Delete('blocked-numbers/:id')
  unblockNumber(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.service.unblockNumber(user, id, req.ip);
  }
}

@Module({
  imports: [MessagingModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
