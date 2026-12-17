import { z } from 'zod';
import { MEMBERSHIP_ROLES } from '../constants/domain';
import { indianPhoneSchema } from './auth.schema';

export const createClinicStaffSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  phone: indianPhoneSchema.optional(),
  password: z.string().min(8).max(128),
  role: z.enum(['admin', 'receptionist']).default('receptionist'),
  permissions: z
    .object({
      canBookWalkin: z.boolean().default(true),
      canManageSchedules: z.boolean().default(false),
      canManageStaff: z.boolean().default(false),
    })
    .optional(),
});

export const addClinicDoctorSchema = z.object({
  doctorId: z.string().uuid(),
  clinicId: z.string().uuid(),
  fee: z.coerce.number().int().min(0).max(50000),
  followupFee: z.coerce.number().int().min(0).max(50000).optional(),
  slotMinutes: z.coerce.number().int().min(5).max(120).default(15),
  bufferMinutes: z.coerce.number().int().min(0).max(60).default(0),
  autoAccept: z.boolean().default(true),
});

export const updateClinicSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  address: z.string().trim().min(5).max(300).optional(),
  areaId: z.string().uuid().optional(),
  phone: indianPhoneSchema.optional(),
  whatsappNumber: indianPhoneSchema.optional(),
  facilities: z.array(z.string().trim().min(1).max(60)).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
});

export const updateMembershipRoleSchema = z.object({
  role: z.enum(MEMBERSHIP_ROLES),
});

export type CreateClinicStaffDto = z.infer<typeof createClinicStaffSchema>;
export type AddClinicDoctorDto = z.infer<typeof addClinicDoctorSchema>;
export type UpdateClinicDto = z.infer<typeof updateClinicSchema>;
