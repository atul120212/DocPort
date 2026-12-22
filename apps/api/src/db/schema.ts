import {
  boolean,
  customType,
  date,
  doublePrecision,
  integer,
  jsonb,
  pgSchema,
  text,
  time,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const adfSchema = pgSchema('adf');
const pgTable = adfSchema.table.bind(adfSchema);

// Custom Drizzle types for PostgreSQL tstzrange & geography(Point, 4326)
export const tstzrange = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'tstzrange';
  },
});

export const geographyPoint = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'geography(Point,4326)';
  },
});

export const cities = pgTable('cities', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  state: text('state').notNull(),
  slug: text('slug').notNull().unique(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const areas = pgTable('areas', {
  id: uuid('id').defaultRandom().primaryKey(),
  cityId: uuid('city_id')
    .notNull()
    .references(() => cities.id),
  nameEn: text('name_en').notNull(),
  nameHi: text('name_hi').notNull(),
  slug: text('slug').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  geo: geographyPoint('geo'),
});

export const specialties = pgTable('specialties', {
  id: uuid('id').defaultRandom().primaryKey(),
  nameEn: text('name_en').notNull(),
  nameHi: text('name_hi').notNull(),
  slug: text('slug').notNull().unique(),
  icon: text('icon').notNull().default('stethoscope'),
});

export const symptoms = pgTable('symptoms', {
  id: uuid('id').defaultRandom().primaryKey(),
  nameEn: text('name_en').notNull(),
  nameHi: text('name_hi').notNull(),
  aliases: text('aliases').array().notNull().default([]),
  specialtyIds: uuid('specialty_ids').array().notNull().default([]),
});

export const plans = pgTable('plans', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  priceInr: integer('price_inr').notNull().default(0),
  features: jsonb('features').$type<Record<string, unknown>>().notNull().default({}),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const organizations = pgTable('organizations', {
  id: uuid('id').defaultRandom().primaryKey(),
  type: text('type').notNull(), // solo | clinic | hospital
  name: text('name').notNull(),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | SUSPENDED | INACTIVE
  planId: uuid('plan_id').references(() => plans.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  phone: text('phone').unique(),
  email: text('email').unique(),
  passwordHash: text('password_hash'),
  name: text('name').notNull(),
  role: text('role').notNull(), // PATIENT | DOCTOR | CLINIC_ADMIN | RECEPTIONIST | PLATFORM_ADMIN | SUPPORT_AGENT
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | SUSPENDED | DELETED
  totpSecretEnc: text('totp_secret_enc'),
  totpEnabled: boolean('totp_enabled').notNull().default(false),
  marketingOptOut: boolean('marketing_opt_out').notNull().default(false),
  lastLogin: timestamp('last_login', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const patientAuth = pgTable('patient_auth', {
  subject: uuid('subject').primaryKey(),
  userId: uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
});

export const refreshTokens = pgTable('refresh_tokens', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  tokenHash: text('token_hash').notNull().unique(),
  familyId: uuid('family_id').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const patientProfiles = pgTable('patient_profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  name: text('name').notNull(),
  dob: date('dob'),
  gender: text('gender'),
  relation: text('relation').notNull().default('self'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const memberships = pgTable('memberships', {
  id: uuid('id').defaultRandom().primaryKey(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => organizations.id),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  role: text('role').notNull(), // owner | admin | receptionist | doctor
  permissions: jsonb('permissions').$type<Record<string, boolean>>().notNull().default({}),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const clinics = pgTable('clinics', {
  id: uuid('id').defaultRandom().primaryKey(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => organizations.id),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  address: text('address').notNull(),
  areaId: uuid('area_id')
    .notNull()
    .references(() => areas.id),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  geo: geographyPoint('geo'),
  phone: text('phone').notNull(),
  whatsappNumber: text('whatsapp_number'),
  facilities: text('facilities').array().notNull().default([]),
  photos: text('photos').array().notNull().default([]),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const doctors = pgTable('doctors', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  orgId: uuid('org_id')
    .notNull()
    .references(() => organizations.id),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  photoUrl: text('photo_url'),
  gender: text('gender'),
  qualifications: text('qualifications').array().notNull().default([]),
  experienceYears: integer('experience_years').notNull().default(0),
  specialtyIds: uuid('specialty_ids').array().notNull().default([]),
  languages: text('languages').array().notNull().default(['Hindi', 'English']),
  bio: text('bio'),
  faqs: jsonb('faqs')
    .$type<Array<{ questionEn: string; answerEn: string; questionHi?: string; answerHi?: string }>>()
    .notNull()
    .default([]),
  regCouncil: text('reg_council').notNull(),
  regNumber: text('reg_number').notNull(),
  verificationStatus: text('verification_status').notNull().default('PENDING'), // PENDING | APPROVED | REJECTED
  rejectionReason: text('rejection_reason'),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const doctorClinics = pgTable('doctor_clinics', {
  id: uuid('id').defaultRandom().primaryKey(),
  doctorId: uuid('doctor_id')
    .notNull()
    .references(() => doctors.id),
  clinicId: uuid('clinic_id')
    .notNull()
    .references(() => clinics.id),
  fee: integer('fee').notNull(),
  followupFee: integer('followup_fee'),
  videoFee: integer('video_fee'),
  slotMinutes: integer('slot_minutes').notNull().default(15),
  bufferMinutes: integer('buffer_minutes').notNull().default(0),
  maxPerDay: integer('max_per_day').notNull().default(40),
  advanceDays: integer('advance_days').notNull().default(14),
  minNoticeMinutes: integer('min_notice_minutes').notNull().default(30),
  autoAccept: boolean('auto_accept').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const availabilityRules = pgTable('availability_rules', {
  id: uuid('id').defaultRandom().primaryKey(),
  doctorClinicId: uuid('doctor_clinic_id')
    .notNull()
    .references(() => doctorClinics.id),
  weekday: integer('weekday').notNull(), // 0-6
  startTime: time('start_time').notNull(),
  endTime: time('end_time').notNull(),
});

export const availabilityExceptions = pgTable('availability_exceptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  doctorClinicId: uuid('doctor_clinic_id')
    .notNull()
    .references(() => doctorClinics.id),
  date: date('date').notNull(),
  type: text('type').notNull(), // block | extra
  startTime: time('start_time').notNull(),
  endTime: time('end_time').notNull(),
  reason: text('reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const appointmentTypes = pgTable('appointment_types', {
  id: uuid('id').defaultRandom().primaryKey(),
  doctorClinicId: uuid('doctor_clinic_id')
    .notNull()
    .references(() => doctorClinics.id),
  mode: text('mode').notNull().default('clinic'), // clinic | video | home
  duration: integer('duration').notNull().default(15),
  fee: integer('fee').notNull(),
  isActive: boolean('is_active').notNull().default(true),
});

export const appointments = pgTable('appointments', {
  id: uuid('id').defaultRandom().primaryKey(),
  doctorClinicId: uuid('doctor_clinic_id')
    .notNull()
    .references(() => doctorClinics.id),
  patientProfileId: uuid('patient_profile_id').references(() => patientProfiles.id),
  typeId: uuid('type_id').references(() => appointmentTypes.id),
  timeRange: tstzrange('time_range').notNull(),
  slotStartUtc: timestamp('slot_start_utc', { withTimezone: true }).notNull(),
  slotEndUtc: timestamp('slot_end_utc', { withTimezone: true }).notNull(),
  status: text('status').notNull(),
  holdExpiresAt: timestamp('hold_expires_at', { withTimezone: true }),
  holdTokenHash: text('hold_token_hash'),
  source: text('source').notNull().default('web'), // web | walkin | phone | admin
  tokenNo: integer('token_no'),
  rescheduledFromId: uuid('rescheduled_from_id'),
  rescheduleCount: integer('reschedule_count').notNull().default(0),
  policySnapshot: jsonb('policy_snapshot').$type<Record<string, unknown>>().notNull(),
  notes: text('notes'),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const appointmentEvents = pgTable('appointment_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  appointmentId: uuid('appointment_id')
    .notNull()
    .references(() => appointments.id),
  event: text('event').notNull(),
  actorId: uuid('actor_id').references(() => users.id),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  note: text('note'),
});

export const idempotencyKeys = pgTable('idempotency_keys', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull(),
  method: text('method').notNull(),
  path: text('path').notNull(),
  actorKey: text('actor_key').notNull(),
  requestHash: text('request_hash').notNull(),
  responseStatus: integer('response_status').notNull(),
  responseBody: jsonb('response_body').$type<unknown>().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const waitlist = pgTable('waitlist', {
  id: uuid('id').defaultRandom().primaryKey(),
  doctorClinicId: uuid('doctor_clinic_id')
    .notNull()
    .references(() => doctorClinics.id),
  patientProfileId: uuid('patient_profile_id')
    .notNull()
    .references(() => patientProfiles.id),
  date: date('date').notNull(),
  status: text('status').notNull().default('ACTIVE'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const reviews = pgTable('reviews', {
  id: uuid('id').defaultRandom().primaryKey(),
  appointmentId: uuid('appointment_id')
    .notNull()
    .unique()
    .references(() => appointments.id),
  doctorId: uuid('doctor_id')
    .notNull()
    .references(() => doctors.id),
  patientUserId: uuid('patient_user_id')
    .notNull()
    .references(() => users.id),
  rating: integer('rating').notNull(),
  comment: text('comment'),
  status: text('status').notNull().default('APPROVED'), // APPROVED | PENDING | HIDDEN
  doctorReply: text('doctor_reply'),
  doctorRepliedAt: timestamp('doctor_replied_at', { withTimezone: true }),
  reportedCount: integer('reported_count').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const notificationTemplates = pgTable('notification_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull(),
  channel: text('channel').notNull(), // whatsapp | sms | email
  language: text('language').notNull().default('en'),
  subject: text('subject'),
  body: text('body').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const notifications = pgTable('notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id),
  recipient: text('recipient').notNull(),
  channel: text('channel').notNull(),
  template: text('template').notNull(),
  language: text('language').notNull().default('en'),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  status: text('status').notNull().default('QUEUED'), // QUEUED | SENT | DELIVERED | FAILED | OPTED_OUT
  providerMsgId: text('provider_msg_id'),
  errorMessage: text('error_message'),
  attempts: integer('attempts').notNull().default(0),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const consents = pgTable('consents', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  purpose: text('purpose').notNull(),
  version: text('version').notNull(),
  grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});

export const verificationDocuments = pgTable('verification_documents', {
  id: uuid('id').defaultRandom().primaryKey(),
  doctorId: uuid('doctor_id')
    .notNull()
    .references(() => doctors.id),
  type: text('type').notNull(),
  fileKey: text('file_key').notNull(),
  status: text('status').notNull().default('PENDING'),
  reviewedBy: uuid('reviewed_by').references(() => users.id),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  rejectionReason: text('rejection_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  actorId: uuid('actor_id').references(() => users.id),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: text('entity_id').notNull(),
  ip: text('ip'),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  meta: jsonb('meta').$type<Record<string, unknown>>().notNull().default({}),
});

export const articles = pgTable('articles', {
  id: uuid('id').defaultRandom().primaryKey(),
  titleEn: text('title_en').notNull(),
  titleHi: text('title_hi').notNull(),
  slug: text('slug').notNull().unique(),
  body: text('body').notNull(),
  authorDoctorId: uuid('author_doctor_id').references(() => doctors.id),
  status: text('status').notNull().default('DRAFT'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const blockedNumbers = pgTable('blocked_numbers', {
  id: uuid('id').defaultRandom().primaryKey(),
  phone: text('phone').notNull().unique(),
  reason: text('reason').notNull(),
  createdBy: uuid('created_by').references(() => users.id),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
});

export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => organizations.id),
  planId: uuid('plan_id')
    .notNull()
    .references(() => plans.id),
  status: text('status').notNull(),
  startAt: timestamp('start_at', { withTimezone: true }).notNull(),
  endAt: timestamp('end_at', { withTimezone: true }).notNull(),
});

export const featuredListings = pgTable('featured_listings', {
  id: uuid('id').defaultRandom().primaryKey(),
  doctorId: uuid('doctor_id')
    .notNull()
    .references(() => doctors.id),
  cityId: uuid('city_id')
    .notNull()
    .references(() => cities.id),
  specialtyId: uuid('specialty_id').references(() => specialties.id),
  startAt: timestamp('start_at', { withTimezone: true }).notNull(),
  endAt: timestamp('end_at', { withTimezone: true }).notNull(),
  position: integer('position').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const payments = pgTable('payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  appointmentId: uuid('appointment_id')
    .notNull()
    .references(() => appointments.id),
  gatewayOrderId: text('gateway_order_id').notNull(),
  amountInr: integer('amount_inr').notNull(),
  status: text('status').notNull(),
  method: text('method'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const refunds = pgTable('refunds', {
  id: uuid('id').defaultRandom().primaryKey(),
  paymentId: uuid('payment_id')
    .notNull()
    .references(() => payments.id),
  amountInr: integer('amount_inr').notNull(),
  status: text('status').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
