import { describe, expect, it } from 'vitest';
import { buildAppointmentIcs, maskPhone, normalizeIndianPhone } from '../index';

describe('Phone & ICS utilities', () => {
  it('normalizes Indian phone numbers and masks them', () => {
    expect(normalizeIndianPhone('9876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('09876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('+91 98765-43210')).toBe('+919876543210');
    expect(() => normalizeIndianPhone('12345')).toThrow('INVALID_INDIAN_PHONE');
    expect(maskPhone('+919876543210')).toBe('+91******3210');
  });

  it('builds valid RFC 5545 .ics calendar payload', () => {
    const ics = buildAppointmentIcs({
      id: 'appt-123',
      doctorName: 'Dr. Aarav Sharma',
      clinicName: 'Ramghat Care Clinic',
      clinicAddress: 'Ramghat Road, Aligarh',
      patientName: 'Ravi Kumar',
      startUtc: new Date('2026-12-21T04:30:00Z'),
      endUtc: new Date('2026-12-21T04:45:00Z'),
      lat: 27.8974,
      lng: 78.088,
    });
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('DTSTART:20261221T043000Z');
    expect(ics).toContain('DTEND:20261221T044500Z');
    expect(ics).toContain('google.com/maps/dir');
  });
});
