import { format, parseISO } from 'date-fns';
import type { TimeFormat } from '../types/models';

const HHMM_REGEX = /^(\d{1,2}):(\d{2})$/;

/**
 * Format a canonical 24-hour "HH:mm" string using the selected 12h or 24h clock format.
 * Returns the input unchanged if it is not a valid time string.
 */
export function formatTimeHHMM(hhmm: string, timeFormat: TimeFormat = '24h'): string {
  const match = HHMM_REGEX.exec(hhmm.trim());
  if (!match) return hhmm;

  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return hhmm;
  }

  const mm = String(m).padStart(2, '0');
  if (timeFormat === '12h') {
    const period = h >= 12 ? 'PM' : 'AM';
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    return `${hour12}:${mm} ${period}`;
  }

  return `${String(h).padStart(2, '0')}:${mm}`;
}

/**
 * Format a start–end time range using the selected 12h or 24h clock format.
 */
export function formatTimeRange(
  startHHMM: string,
  endHHMM: string,
  timeFormat: TimeFormat = '24h',
): string {
  return `${formatTimeHHMM(startHHMM, timeFormat)}–${formatTimeHHMM(endHHMM, timeFormat)}`;
}

/**
 * Format an integer hour (0–23) for timetable axis labels and range summaries.
 */
export function formatHourLabel(hour: number, timeFormat: TimeFormat = '24h'): string {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (timeFormat === '12h') {
    const period = h >= 12 ? 'PM' : 'AM';
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    return `${hour12} ${period}`;
  }
  return `${String(h).padStart(2, '0')}:00`;
}

/**
 * Format a Date instance's local clock time using the selected 12h or 24h format.
 */
export function formatClockDate(date: Date, timeFormat: TimeFormat = '24h'): string {
  const hhmm = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return formatTimeHHMM(hhmm, timeFormat);
}

/**
 * Format an ISO datetime string as "MMM d, yyyy · HH:mm" or "MMM d, yyyy · h:mm a".
 */
export function formatDateTimeWithFormat(
  isoString: string,
  timeFormat: TimeFormat = '24h',
): string {
  const pattern = timeFormat === '12h' ? 'MMM d, yyyy · h:mm a' : 'MMM d, yyyy · HH:mm';
  return format(parseISO(isoString), pattern);
}

/**
 * Parse a canonical "HH:mm" string into 24-hour and 12-hour parts.
 * Falls back to 08:00 if the input is invalid.
 */
export function parseHHMMParts(hhmm: string): {
  hour24: number;
  minute: number;
  hour12: number;
  period: 'AM' | 'PM';
} {
  const match = HHMM_REGEX.exec(hhmm.trim());
  let hour24 = 8;
  let minute = 0;

  if (match) {
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (Number.isInteger(h) && Number.isInteger(m) && h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      hour24 = h;
      minute = m;
    }
  }

  const period: 'AM' | 'PM' = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return { hour24, minute, hour12, period };
}

/**
 * Convert 24-hour hour (0–23) and minute (0–59) parts into canonical "HH:mm".
 */
export function from24HourParts(hour24: number, minute: number): string {
  const h = Math.min(23, Math.max(0, Math.floor(hour24)));
  const m = Math.min(59, Math.max(0, Math.floor(minute)));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Convert 12-hour hour (1–12), minute (0–59), and AM/PM period into canonical "HH:mm".
 */
export function from12HourParts(hour12: number, minute: number, period: 'AM' | 'PM'): string {
  const normalized12 = Math.min(12, Math.max(1, Math.floor(hour12)));
  let hour24: number;
  if (period === 'AM') {
    hour24 = normalized12 === 12 ? 0 : normalized12;
  } else {
    hour24 = normalized12 === 12 ? 12 : normalized12 + 12;
  }
  return from24HourParts(hour24, minute);
}
