import { describe, expect, it } from 'vitest';
import { normalizeTimeFormat } from '../../data/initialState';
import {
  formatClockDate,
  formatDateTimeWithFormat,
  formatHourLabel,
  formatTimeHHMM,
  formatTimeRange,
  from12HourParts,
  from24HourParts,
  parseHHMMParts,
} from '../timeFormat';

describe('timeFormat utilities', () => {
  it('formats HH:mm strings in 24h mode', () => {
    expect(formatTimeHHMM('00:00', '24h')).toBe('00:00');
    expect(formatTimeHHMM('00:15', '24h')).toBe('00:15');
    expect(formatTimeHHMM('08:30', '24h')).toBe('08:30');
    expect(formatTimeHHMM('12:00', '24h')).toBe('12:00');
    expect(formatTimeHHMM('14:05', '24h')).toBe('14:05');
    expect(formatTimeHHMM('23:59', '24h')).toBe('23:59');
  });

  it('formats HH:mm strings in 12h mode', () => {
    expect(formatTimeHHMM('00:00', '12h')).toBe('12:00 AM');
    expect(formatTimeHHMM('00:15', '12h')).toBe('12:15 AM');
    expect(formatTimeHHMM('08:30', '12h')).toBe('8:30 AM');
    expect(formatTimeHHMM('12:00', '12h')).toBe('12:00 PM');
    expect(formatTimeHHMM('12:45', '12h')).toBe('12:45 PM');
    expect(formatTimeHHMM('14:05', '12h')).toBe('2:05 PM');
    expect(formatTimeHHMM('23:59', '12h')).toBe('11:59 PM');
  });

  it('returns invalid time strings unchanged', () => {
    expect(formatTimeHHMM('invalid', '12h')).toBe('invalid');
    expect(formatTimeHHMM('25:00', '12h')).toBe('25:00');
    expect(formatTimeHHMM('12:60', '24h')).toBe('12:60');
  });

  it('formats time ranges in both formats', () => {
    expect(formatTimeRange('08:15', '10:00', '24h')).toBe('08:15–10:00');
    expect(formatTimeRange('08:15', '14:30', '12h')).toBe('8:15 AM–2:30 PM');
  });

  it('formats integer hour labels', () => {
    expect(formatHourLabel(0, '24h')).toBe('00:00');
    expect(formatHourLabel(9, '24h')).toBe('09:00');
    expect(formatHourLabel(18, '24h')).toBe('18:00');

    expect(formatHourLabel(0, '12h')).toBe('12 AM');
    expect(formatHourLabel(9, '12h')).toBe('9 AM');
    expect(formatHourLabel(12, '12h')).toBe('12 PM');
    expect(formatHourLabel(18, '12h')).toBe('6 PM');
  });

  it('formats Date instances with formatClockDate', () => {
    const morning = new Date(2026, 11, 29, 8, 5);
    const evening = new Date(2026, 11, 29, 19, 30);
    expect(formatClockDate(morning, '24h')).toBe('08:05');
    expect(formatClockDate(morning, '12h')).toBe('8:05 AM');
    expect(formatClockDate(evening, '24h')).toBe('19:30');
    expect(formatClockDate(evening, '12h')).toBe('7:30 PM');
  });

  it('formats ISO datetime strings with formatDateTimeWithFormat', () => {
    const iso = new Date(2026, 11, 29, 14, 5).toISOString();
    expect(formatDateTimeWithFormat(iso, '24h')).toBe('Dec 29, 2026 · 14:05');
    expect(formatDateTimeWithFormat(iso, '12h')).toBe('Dec 29, 2026 · 2:05 PM');
  });

  it('normalizes unknown timeFormat values to 24h', () => {
    expect(normalizeTimeFormat('12h')).toBe('12h');
    expect(normalizeTimeFormat('24h')).toBe('24h');
    expect(normalizeTimeFormat(undefined)).toBe('24h');
    expect(normalizeTimeFormat('invalid')).toBe('24h');
  });

  it('parses HH:mm into 24-hour and 12-hour parts', () => {
    expect(parseHHMMParts('00:05')).toEqual({ hour24: 0, minute: 5, hour12: 12, period: 'AM' });
    expect(parseHHMMParts('08:30')).toEqual({ hour24: 8, minute: 30, hour12: 8, period: 'AM' });
    expect(parseHHMMParts('12:00')).toEqual({ hour24: 12, minute: 0, hour12: 12, period: 'PM' });
    expect(parseHHMMParts('14:45')).toEqual({ hour24: 14, minute: 45, hour12: 2, period: 'PM' });
    expect(parseHHMMParts('invalid')).toEqual({ hour24: 8, minute: 0, hour12: 8, period: 'AM' });
  });

  it('converts 12-hour and 24-hour parts back to canonical HH:mm', () => {
    expect(from12HourParts(12, 0, 'AM')).toBe('00:00');
    expect(from12HourParts(1, 30, 'AM')).toBe('01:30');
    expect(from12HourParts(12, 0, 'PM')).toBe('12:00');
    expect(from12HourParts(2, 45, 'PM')).toBe('14:45');
    expect(from12HourParts(11, 59, 'PM')).toBe('23:59');

    expect(from24HourParts(0, 0)).toBe('00:00');
    expect(from24HourParts(9, 5)).toBe('09:05');
    expect(from24HourParts(23, 59)).toBe('23:59');
  });
});
