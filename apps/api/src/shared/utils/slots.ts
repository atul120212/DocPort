import {
  addMinutes,
  formatMinutesAsHHmm,
  getIstWeekday,
  istDateTimeToUtc,
  parseTimeToMinutes,
  toIstDateString,
} from './time';

export interface WeeklyRuleInput {
  weekday: number; // 0 (Sun) - 6 (Sat)
  startTime: string; // HH:mm or HH:mm:ss
  endTime: string;
}

export interface ExceptionInput {
  date: string; // YYYY-MM-DD in IST
  type: 'block' | 'extra';
  startTime: string;
  endTime: string;
}

export interface OccupiedInterval {
  startUtc: Date;
  endUtc: Date;
}

export interface GeneratedSlot {
  startUtc: string; // ISO
  endUtc: string; // ISO
  dateIst: string; // YYYY-MM-DD
  startIst: string; // HH:mm
  endIst: string; // HH:mm
  available: boolean;
}

interface MinuteRange {
  start: number;
  end: number;
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function subtractBlockRanges(windows: MinuteRange[], blocks: MinuteRange[]): MinuteRange[] {
  let result = [...windows];
  for (const block of blocks) {
    const next: MinuteRange[] = [];
    for (const win of result) {
      if (!overlaps(win.start, win.end, block.start, block.end)) {
        next.push(win);
        continue;
      }
      if (win.start < block.start) {
        next.push({ start: win.start, end: block.start });
      }
      if (block.end < win.end) {
        next.push({ start: block.end, end: win.end });
      }
    }
    result = next;
  }
  return result;
}

export interface GenerateSlotsInput {
  dateIst: string; // YYYY-MM-DD
  rules: WeeklyRuleInput[];
  exceptions: ExceptionInput[];
  slotMinutes: number;
  bufferMinutes: number;
  minNoticeMinutes: number;
  advanceDays: number;
  maxPerDay: number;
  occupied: OccupiedInterval[];
  nowUtc: Date;
}

export function generateSlotsForDay(input: GenerateSlotsInput): GeneratedSlot[] {
  const {
    dateIst,
    rules,
    exceptions,
    slotMinutes,
    bufferMinutes,
    minNoticeMinutes,
    advanceDays,
    maxPerDay,
    occupied,
    nowUtc,
  } = input;

  if (slotMinutes <= 0) return [];

  // Check advance window in IST days
  const todayIst = toIstDateString(nowUtc);
  const todayMs = Date.parse(`${todayIst}T00:00:00Z`);
  const targetMs = Date.parse(`${dateIst}T00:00:00Z`);
  const diffDays = Math.round((targetMs - todayMs) / (24 * 60 * 60 * 1000));
  if (diffDays < 0 || diffDays > advanceDays) {
    return [];
  }

  // Check maxPerDay cap against occupied appointments on this IST date
  const occupiedCountForDay = occupied.filter((o) => toIstDateString(o.startUtc) === dateIst).length;
  const dayCapReached = maxPerDay > 0 && occupiedCountForDay >= maxPerDay;

  const weekday = getIstWeekday(dateIst);
  const dayRules = rules
    .filter((r) => r.weekday === weekday)
    .map((r) => ({
      start: parseTimeToMinutes(r.startTime),
      end: parseTimeToMinutes(r.endTime),
    }))
    .filter((r) => r.end > r.start);

  const dayExtras = exceptions
    .filter((e) => e.date === dateIst && e.type === 'extra')
    .map((e) => ({
      start: parseTimeToMinutes(e.startTime),
      end: parseTimeToMinutes(e.endTime),
    }))
    .filter((e) => e.end > e.start);

  const dayBlocks = exceptions
    .filter((e) => e.date === dateIst && e.type === 'block')
    .map((e) => ({
      start: parseTimeToMinutes(e.startTime),
      end: parseTimeToMinutes(e.endTime),
    }))
    .filter((e) => e.end > e.start);

  const baseWindows = [...dayRules, ...dayExtras].sort((a, b) => a.start - b.start);
  const effectiveWindows = subtractBlockRanges(baseWindows, dayBlocks);

  const minAllowedStartUtc = addMinutes(nowUtc, minNoticeMinutes);
  const step = slotMinutes + Math.max(0, bufferMinutes);
  const seenStarts = new Set<number>();
  const slots: GeneratedSlot[] = [];

  for (const win of effectiveWindows) {
    for (let cursor = win.start; cursor + slotMinutes <= win.end; cursor += step) {
      if (seenStarts.has(cursor)) continue;
      seenStarts.add(cursor);

      const startIst = formatMinutesAsHHmm(cursor);
      const endIst = formatMinutesAsHHmm(cursor + slotMinutes);
      const startUtc = istDateTimeToUtc(dateIst, startIst);
      const endUtc = istDateTimeToUtc(dateIst, endIst);

      if (startUtc < minAllowedStartUtc) {
        continue;
      }

      const isOccupied = occupied.some(
        (occ) => startUtc.getTime() < occ.endUtc.getTime() && occ.startUtc.getTime() < endUtc.getTime(),
      );

      slots.push({
        startUtc: startUtc.toISOString(),
        endUtc: endUtc.toISOString(),
        dateIst,
        startIst,
        endIst,
        available: !dayCapReached && !isOccupied,
      });
    }
  }

  return slots.sort((a, b) => a.startUtc.localeCompare(b.startUtc));
}
