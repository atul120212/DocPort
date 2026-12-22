import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { decryptText, encryptText } from '../common/crypto.util';
import { RolesGuard } from '../common/guards/roles.guard';
import { redactPii } from '../common/logger.service';
import { renderTemplate } from '../modules/messaging/messaging.module';

describe('API Unit Security & Messaging Tests', () => {
  it('enforces RBAC RolesGuard properly', () => {
    const reflector = new Reflector();
    const guard = new RolesGuard(reflector);

    const makeCtx = (role: string, requiredRoles: string[]) => {
      reflector.getAllAndOverride = () => requiredRoles;
      return {
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({ user: { userId: 'u1', role } }),
        }),
      } as unknown as ExecutionContext;
    };

    expect(guard.canActivate(makeCtx('PLATFORM_ADMIN', ['PLATFORM_ADMIN']))).toBe(true);
    expect(() => guard.canActivate(makeCtx('PATIENT', ['DOCTOR']))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(makeCtx('RECEPTIONIST', ['PLATFORM_ADMIN']))).toThrow(
      ForbiddenException,
    );
  });

  it('redacts personal data from application log payloads', () => {
    const clean = redactPii({
      action: 'BOOKING_HELD',
      phone: '+919876543210',
      email: 'patient@example.com',
      patientName: 'Amit Kumar',
      userJsonUrl: 'private verification URL',
      nested: { otp: '123456', doctorId: 'doc-1' },
    }) as Record<string, unknown>;

    expect(clean.action).toBe('BOOKING_HELD');
    expect(clean.phone).toBe('[REDACTED]');
    expect(clean.email).toBe('[REDACTED]');
    expect(clean.patientName).toBe('[REDACTED]');
    expect(clean.userJsonUrl).toBe('[REDACTED]');
    expect((clean.nested as Record<string, unknown>).otp).toBe('[REDACTED]');
    expect((clean.nested as Record<string, unknown>).doctorId).toBe('doc-1');
  });

  it('encrypts and decrypts TOTP secrets with AES-256-GCM', () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const enc = encryptText(secret);
    expect(enc).not.toContain(secret);
    expect(decryptText(enc)).toBe(secret);
  });

  it('renders localized notification templates cleanly', () => {
    const out = renderTemplate('Namaste {{patientName}}, visit {{doctorName}} at {{slotTime}}.', {
      patientName: 'Ravi',
      doctorName: 'Dr. Sharma',
      slotTime: '10:00 AM',
    });
    expect(out).toBe('Namaste Ravi, visit Dr. Sharma at 10:00 AM.');
  });
});
