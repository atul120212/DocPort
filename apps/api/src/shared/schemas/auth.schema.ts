import { z } from 'zod';
import { isValidIndianPhone } from '../utils/phone';

export const indianPhoneSchema = z
  .string()
  .trim()
  .refine(isValidIndianPhone, { message: 'Enter a valid 10-digit Indian mobile number' });

export const requestOtpSchema = z.object({
  phone: indianPhoneSchema,
  turnstileToken: z.string().min(1),
  purpose: z.enum(['login', 'booking_verify']).default('login'),
});

export const verifyOtpSchema = z.object({
  phone: indianPhoneSchema,
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
  name: z.string().trim().min(2).max(100).optional(),
});

export const staffLoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  totpCode: z.string().trim().regex(/^\d{6}$/).optional(),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(10),
});

export const verifyTotpSetupSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/),
});

export type RequestOtpDto = z.infer<typeof requestOtpSchema>;
export type VerifyOtpDto = z.infer<typeof verifyOtpSchema>;
export type StaffLoginDto = z.infer<typeof staffLoginSchema>;
export type RefreshTokenDto = z.infer<typeof refreshTokenSchema>;
