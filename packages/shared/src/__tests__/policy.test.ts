import { describe, expect, it } from 'vitest';
import {
  buildPolicySnapshot,
  canTransitionAppointmentStatus,
  evaluatePatientCancelPolicy,
  evaluatePatientReschedulePolicy,
} from '../index';

describe('Policy Engine & Appointment State Machine', () => {
  const policy = buildPolicySnapshot();

  it('enforces valid and invalid appointment transitions', () => {
    expect(canTransitionAppointmentStatus('HELD', 'CONFIRMED')).toBe(true);
    expect(canTransitionAppointmentStatus('HELD', 'PENDING_DOCTOR_ACCEPT')).toBe(true);
    expect(canTransitionAppointmentStatus('HELD', 'EXPIRED')).toBe(true);
    expect(canTransitionAppointmentStatus('CONFIRMED', 'CHECKED_IN')).toBe(true);
    expect(canTransitionAppointmentStatus('CHECKED_IN', 'IN_CONSULTATION')).toBe(true);
    expect(canTransitionAppointmentStatus('IN_CONSULTATION', 'COMPLETED')).toBe(true);

    expect(canTransitionAppointmentStatus('COMPLETED', 'CANCELLED_BY_PATIENT')).toBe(false);
    expect(canTransitionAppointmentStatus('EXPIRED', 'CONFIRMED')).toBe(false);
    expect(canTransitionAppointmentStatus('CANCELLED_BY_PATIENT', 'CONFIRMED')).toBe(false);
  });

  it('evaluates patient cancel window (2 hours default)', () => {
    const slotStart = new Date('2026-12-21T10:00:00Z');
    expect(
      evaluatePatientCancelPolicy({
        status: 'CONFIRMED',
        slotStartUtc: slotStart,
        nowUtc: new Date('2026-12-21T07:59:00Z'), // 121 min before
        policy,
      }),
    ).toEqual({ allowed: true });

    expect(
      evaluatePatientCancelPolicy({
        status: 'CONFIRMED',
        slotStartUtc: slotStart,
        nowUtc: new Date('2026-12-21T08:30:00Z'), // 90 min before
        policy,
      }),
    ).toEqual({ allowed: false, reason: 'CANCEL_WINDOW_PASSED' });
  });

  it('evaluates patient reschedule window and max reschedules', () => {
    const slotStart = new Date('2026-12-21T10:00:00Z');
    expect(
      evaluatePatientReschedulePolicy({
        status: 'CONFIRMED',
        slotStartUtc: slotStart,
        nowUtc: new Date('2026-12-21T07:00:00Z'),
        rescheduleCount: 1,
        policy,
      }),
    ).toEqual({ allowed: true });

    expect(
      evaluatePatientReschedulePolicy({
        status: 'CONFIRMED',
        slotStartUtc: slotStart,
        nowUtc: new Date('2026-12-21T07:00:00Z'),
        rescheduleCount: 2,
        policy,
      }),
    ).toEqual({ allowed: false, reason: 'MAX_RESCHEDULES_REACHED' });
  });
});
