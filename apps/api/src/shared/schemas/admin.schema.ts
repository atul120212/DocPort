import { z } from 'zod';
import { REVIEW_STATUSES, USER_ROLES, VERIFICATION_STATUSES } from '../constants/domain';
import { indianPhoneSchema } from './auth.schema';

export const verifyDoctorSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  reason: z.string().trim().max(400).optional(),
});

export const adminCreateDoctorSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().optional(),
  phone: indianPhoneSchema.optional(),
  gender: z.enum(['male', 'female', 'other']).optional(),
  qualifications: z.array(z.string().trim().min(1)).min(1),
  experienceYears: z.coerce.number().int().min(0).max(70),
  specialtyIds: z.array(z.string().uuid()).min(1),
  languages: z.array(z.string().trim().min(1)).default(['Hindi', 'English']),
  regCouncil: z.string().trim().min(2).max(100),
  regNumber: z.string().trim().min(3).max(60),
  bio: z.string().trim().max(1500).optional(),
  verificationStatus: z.enum(VERIFICATION_STATUSES).default('PENDING'),
  clinicId: z.string().uuid().optional(),
  fee: z.coerce.number().int().min(0).optional(),
});

export const adminCreateClinicSchema = z.object({
  name: z.string().trim().min(2).max(150),
  address: z.string().trim().min(5).max(300),
  areaId: z.string().uuid(),
  phone: indianPhoneSchema,
  whatsappNumber: indianPhoneSchema.optional(),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  facilities: z.array(z.string()).default([]),
});

export const updateClinicLocationSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  address: z.string().trim().min(5).max(300).optional(),
});

export const upsertAreaSchema = z.object({
  cityId: z.string().uuid(),
  nameEn: z.string().trim().min(2).max(100),
  nameHi: z.string().trim().min(2).max(100),
  slug: z.string().trim().min(2).max(100),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export const upsertSpecialtySchema = z.object({
  nameEn: z.string().trim().min(2).max(100),
  nameHi: z.string().trim().min(2).max(100),
  slug: z.string().trim().min(2).max(100),
  icon: z.string().trim().max(40).default('stethoscope'),
});

export const upsertSymptomSchema = z.object({
  nameEn: z.string().trim().min(2).max(100),
  nameHi: z.string().trim().min(2).max(100),
  aliases: z.array(z.string().trim().min(1)).default([]),
  specialtyIds: z.array(z.string().uuid()).min(1),
});

export const blockNumberSchema = z.object({
  phone: indianPhoneSchema,
  reason: z.string().trim().min(3).max(300),
});

export const moderateReviewSchema = z.object({
  status: z.enum(REVIEW_STATUSES),
  note: z.string().trim().max(300).optional(),
});

export const createFeaturedListingSchema = z.object({
  doctorId: z.string().uuid(),
  cityId: z.string().uuid(),
  specialtyId: z.string().uuid().optional(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  position: z.coerce.number().int().min(1).max(2).default(1),
});

export const upsertNotificationTemplateSchema = z.object({
  key: z.string().trim().min(2).max(80),
  channel: z.enum(['whatsapp', 'sms', 'email']),
  language: z.enum(['en', 'hi']),
  subject: z.string().trim().max(200).optional(),
  body: z.string().trim().min(5).max(2000),
  isActive: z.boolean().default(true),
});

export const createAdminStaffUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  role: z.enum(USER_ROLES),
});

export const csvImportDoctorsSchema = z.object({
  csvContent: z.string().min(10),
});

export type VerifyDoctorDto = z.infer<typeof verifyDoctorSchema>;
export type BlockNumberDto = z.infer<typeof blockNumberSchema>;
export type ModerateReviewDto = z.infer<typeof moderateReviewSchema>;
