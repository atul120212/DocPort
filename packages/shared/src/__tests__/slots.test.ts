import { describe, expect, it } from 'vitest';
import { generateSlotsForDay, istDateTimeToUtc } from '../index';

describe('Slot Engine (generateSlotsForDay)', () => {
  it('generates slots with buffer, excludes occupied and block exceptions, and includes extra exceptions', () => {
    // 2026-12-20 is Sunday (weekday 0)
    const nowUtc = istDateTimeToUtc('2026-12-20', '08:00');
    const slots = generateSlotsForDay({
      dateIst: '2026-12-20',
      rules: [{ weekday: 0, startTime: '09:00', endTime: '11:00' }],
      exceptions: [
        { date: '2026-12-20', type: 'block', startTime: '09:40', endTime: '10:20' },
        { date: '2026-12-20', type: 'extra', startTime: '17:00', endTime: '17:40' },
      ],
      slotMinutes: 15,
      bufferMinutes: 5,
      minNoticeMinutes: 30,
      advanceDays: 14,
      maxPerDay: 40,
      occupied: [
        {
          startUtc: istDateTimeToUtc('2026-12-20', '09:00'),
          endUtc: istDateTimeToUtc('2026-12-20', '09:15'),
        },
      ],
      nowUtc,
    });

    // Morning rule 09:00-11:00 minus block 09:40-10:20 => [09:00-09:40], [10:20-11:00]
    // With 15m slot + 5m buffer:
    // [09:00-09:40] -> 09:00-09:15 (occupied), 09:20-09:35 (available)
    // [10:20-11:00] -> 10:20-10:35 (available), 10:40-10:55 (available)
    // Extra [17:00-17:40] -> 17:00-17:15 (available), 17:20-17:35 (available)
    expect(slots.map((s) => `${s.startIst}-${s.endIst}:${s.available}`)).toEqual([
      '09:00-09:15:false',
      '09:20-09:35:true',
      '10:20-10:35:true',
      '10:40-10:55:true',
      '17:00-17:15:true',
      '17:20-17:35:true',
    ]);
  });

  it('respects minNoticeMinutes and advanceDays window', () => {
    const nowUtc = istDateTimeToUtc('2026-12-20', '09:10');
    const todaySlots = generateSlotsForDay({
      dateIst: '2026-12-20',
      rules: [{ weekday: 0, startTime: '09:00', endTime: '10:30' }],
      exceptions: [],
      slotMinutes: 30,
      bufferMinutes: 0,
      minNoticeMinutes: 30, // earliest >= 09:40
      advanceDays: 7,
      maxPerDay: 20,
      occupied: [],
      nowUtc,
    });
    expect(todaySlots.map((s) => s.startIst)).toEqual(['10:00']);

    const tooFarSlots = generateSlotsForDay({
      dateIst: '2026-12-30', // +10 days > 7 advanceDays
      rules: [{ weekday: 3, startTime: '09:00', endTime: '10:30' }],
      exceptions: [],
      slotMinutes: 30,
      bufferMinutes: 0,
      minNoticeMinutes: 30,
      advanceDays: 7,
      maxPerDay: 20,
      occupied: [],
      nowUtc,
    });
    expect(tooFarSlots).toEqual([]);
  });

  it('marks all remaining slots unavailable when maxPerDay is reached', () => {
    const nowUtc = istDateTimeToUtc('2026-12-20', '08:00');
    const slots = generateSlotsForDay({
      dateIst: '2026-12-20',
      rules: [{ weekday: 0, startTime: '09:00', endTime: '10:00' }],
      exceptions: [],
      slotMinutes: 20,
      bufferMinutes: 0,
      minNoticeMinutes: 15,
      advanceDays: 14,
      maxPerDay: 1,
      occupied: [
        {
          startUtc: istDateTimeToUtc('2026-12-20', '09:00'),
          endUtc: istDateTimeToUtc('2026-12-20', '09:20'),
        },
      ],
      nowUtc,
    });
    expect(slots.every((s) => s.available === false)).toBe(true);
  });
});
