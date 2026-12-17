import { z } from 'zod';
import {
  APPOINTMENT_SOURCES,
  APPOINTMENT_STATUSES,
  CONSENT_PURPOSES,
  CURRENT_PRIVACY_VERSION,
} from '../constants/domain';
import { indianPhoneSchema } from './auth.schema';

export const createHoldSchema = z.object({
  doctorClinicId: z.string().uuid(),
  slotStartUtc: z.string().datetime(),
  turnstileToken: z.string().min(1).optional(),
  source: z.enum(APPOINTMENT_SOURCES).default('web'),
});

export const confirmAppointmentSchema = z.object({
  holdToken: z.string().min(10).optional(),
  patientProfileId: z.string().uuid().optional(),
  patientDetails: z
    .object({
      name: z.string().trim().min(2).max(100),
      gender: z.enum(['male', 'female', 'other']).optional(),
      dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      relation: z.enum(['self', 'spouse', 'child', 'parent', 'other']).default('self'),
    })
    .optional(),
  consentAccepted: z.literal(true, {
    errorMap: () => ({ message: 'Consent is required to book an appointment' }),
  }),
  consentVersion: z.string().min(1).default(CURRENT_PRIVACY_VERSION),
  notes: z.string().trim().max(300).optional(),
});

export const cancelAppointmentSchema = z.object({
  reason: z.string().trim().min(2).max(300).optional(),
});

export const rescheduleAppointmentSchema = z.object({
  newSlotStartUtc: z.string().datetime(),
  reason: z.string().trim().max(300).optional(),
});

export const updateAppointmentStatusSchema = z.object({
  status: z.enum(APPOINTMENT_STATUSES),
  note: z.string().trim().max(300).optional(),
});

export const walkInBookingSchema = z.object({
  doctorClinicId: z.string().uuid(),
  slotStartUtc: z.string().datetime(),
  patientPhone: indianPhoneSchema,
  patientName: z.string().trim().min(2).max(100),
  patientGender: z.enum(['male', 'female', 'other']).optional(),
  source: z.enum(['walkin', 'phone']).default('walkin'),
  notes: z.string().trim().max(300).optional(),
});

export const createPatientProfileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  gender: z.enum(['male', 'female', 'other']).optional(),
  relation: z.enum(['self', 'spouse', 'child', 'parent', 'other']).default('self'),
});

export const recordConsentSchema = z.object({
  purpose: z.enum(CONSENT_PURPOSES),
  version: z.string().min(1).default(CURRENT_PRIVACY_VERSION),
});

export type CreateHoldDto = z.infer<typeof createHoldSchema>;
export type ConfirmAppointmentDto = z.infer<typeof confirmAppointmentSchema>;
export type CancelAppointmentDto = z.infer<typeof cancelAppointmentSchema>;
export type RescheduleAppointmentDto = z.infer<typeof rescheduleAppointmentSchema>;
export type UpdateAppointmentStatusDto = z.infer<typeof updateAppointmentStatusSchema>;
export type WalkInBookingDto = z.infer<typeof walkInBookingSchema>;
export type CreatePatientProfileDto = z.infer<typeof createPatientProfileSchema>;
