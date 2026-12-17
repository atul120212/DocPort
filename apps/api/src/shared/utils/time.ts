const IST_OFFSET_MINUTES = 330; // +05:30 UTC (Asia/Kolkata has no DST)
const IST_OFFSET_MS = IST_OFFSET_MINUTES * 60 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60 * 1000);
}

export function toIstShiftedDate(utcDate: Date): Date {
  return new Date(utcDate.getTime() + IST_OFFSET_MS);
}

/**
 * Returns YYYY-MM-DD in Asia/Kolkata for a UTC Date.
 */
export function toIstDateString(utcDate: Date): string {
  const ist = toIstShiftedDate(utcDate);
  const y = ist.getUTCFullYear();
  const m = pad2(ist.getUTCMonth() + 1);
  const d = pad2(ist.getUTCDate());
  return `${y}-${m}-${d}`;
}

/**
 * Returns HH:mm (24h) in Asia/Kolkata for a UTC Date.
 */
export function toIstTimeString(utcDate: Date): string {
  const ist = toIstShiftedDate(utcDate);
  return `${pad2(ist.getUTCHours())}:${pad2(ist.getUTCMinutes())}`;
}

/**
 * Returns 0 (Sunday) .. 6 (Saturday) in Asia/Kolkata.
 */
export function getIstWeekday(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 0, 0, 0));
  return dt.getUTCDay();
}

/**
 * Converts an IST YYYY-MM-DD + HH:mm (or HH:mm:ss) into a UTC Date.
 */
export function istDateTimeToUtc(dateStr: string, timeStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const parts = timeStr.split(':').map(Number);
  const hh = parts[0] ?? 0;
  const mm = parts[1] ?? 0;
  const ss = parts[2] ?? 0;
  const utcMs = Date.UTC(y, m - 1, d, hh, mm, ss) - IST_OFFSET_MS;
  return new Date(utcMs);
}

/**
 * Parses HH:mm(:ss) into minutes since 00:00.
 */
export function parseTimeToMinutes(timeStr: string): number {
  const [hh, mm] = timeStr.split(':').map(Number);
  return (hh ?? 0) * 60 + (mm ?? 0);
}

export function formatMinutesAsHHmm(minutes: number): string {
  const hh = Math.floor(minutes / 60);
  const mm = minutes % 60;
  return `${pad2(hh)}:${pad2(mm)}`;
}

export function formatIstDisplay(utcDate: Date, locale: 'en' | 'hi' = 'en'): string {
  return new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(utcDate);
}
