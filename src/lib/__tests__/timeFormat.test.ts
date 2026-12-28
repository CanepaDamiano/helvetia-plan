import { describe, expect, it } from 'vitest';
import { normalizeTimeFormat } from '../../data/initialState';
import {
  formatClockDate,
  formatDateTimeWithFormat,
  formatHourLabel,
  formatTimeHHMM,
  formatTimeRange,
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
});
