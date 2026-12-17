import { z } from 'zod';
import { indianPhoneSchema } from './auth.schema';

export const doctorSignupSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  phone: indianPhoneSchema,
  password: z.string().min(8).max(128),
  gender: z.enum(['male', 'female', 'other']).optional(),
  qualifications: z.array(z.string().trim().min(1).max(60)).min(1),
  experienceYears: z.coerce.number().int().min(0).max(70),
  specialtyIds: z.array(z.string().uuid()).min(1),
  languages: z.array(z.string().trim().min(1).max(30)).default(['Hindi', 'English']),
  regCouncil: z.string().trim().min(2).max(100),
  regNumber: z.string().trim().min(3).max(60),
  bio: z.string().trim().max(1500).optional(),
});

export const updateDoctorProfileSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  photoUrl: z.string().url().optional(),
  gender: z.enum(['male', 'female', 'other']).optional(),
  qualifications: z.array(z.string().trim().min(1).max(60)).min(1).optional(),
  experienceYears: z.coerce.number().int().min(0).max(70).optional(),
  specialtyIds: z.array(z.string().uuid()).min(1).optional(),
  languages: z.array(z.string().trim().min(1).max(30)).optional(),
  bio: z.string().trim().max(1500).optional(),
  faqs: z
    .array(
      z.object({
        questionEn: z.string().trim().min(3).max(200),
        answerEn: z.string().trim().min(3).max(600),
        questionHi: z.string().trim().max(200).optional(),
        answerHi: z.string().trim().max(600).optional(),
      }),
    )
    .max(15)
    .optional(),
});

export const updateDoctorClinicSettingsSchema = z.object({
  doctorClinicId: z.string().uuid(),
  fee: z.coerce.number().int().min(0).max(50000),
  followupFee: z.coerce.number().int().min(0).max(50000).optional(),
  slotMinutes: z.coerce.number().int().min(5).max(120).default(15),
  bufferMinutes: z.coerce.number().int().min(0).max(60).default(0),
  maxPerDay: z.coerce.number().int().min(1).max(200).default(40),
  advanceDays: z.coerce.number().int().min(1).max(60).default(14),
  minNoticeMinutes: z.coerce.number().int().min(0).max(1440).default(30),
  autoAccept: z.boolean().default(true),
});

export const availabilityRuleItemSchema = z.object({
  weekday: z.coerce.number().int().min(0).max(6),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
});

export const putAvailabilitySchema = z.object({
  doctorClinicId: z.string().uuid(),
  rules: z.array(availabilityRuleItemSchema),
});

export const createLeaveExceptionSchema = z.object({
  doctorClinicId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  type: z.enum(['block', 'extra']).default('block'),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  reason: z.string().trim().max(250).optional(),
  autoCancelAffected: z.boolean().default(true),
});

export const requestVerificationUploadSchema = z.object({
  type: z.enum(['medical_registration', 'degree_certificate', 'government_id', 'clinic_proof']),
  contentType: z.enum(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
});

export type DoctorSignupDto = z.infer<typeof doctorSignupSchema>;
export type UpdateDoctorProfileDto = z.infer<typeof updateDoctorProfileSchema>;
export type PutAvailabilityDto = z.infer<typeof putAvailabilitySchema>;
export type CreateLeaveExceptionDto = z.infer<typeof createLeaveExceptionSchema>;
