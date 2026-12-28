import type { AppDataState } from '../types/models';
import { normalizeNotificationSettings, normalizeTimeFormat } from '../data/initialState';

export const STORAGE_KEY = 'helvetia-plan-v1';
export const CURRENT_DATA_VERSION = 1;

function isLocalStorageAvailable(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    const testKey = '__helvetia_storage_test__';
    window.localStorage.setItem(testKey, '1');
    window.localStorage.removeItem(testKey);
    return true;
  } catch {
    return false;
  }
}

export function isValidAppDataState(value: unknown): value is AppDataState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.version === 'number' &&
    typeof candidate.activeSemesterId === 'string' &&
    Array.isArray(candidate.semesters) &&
    Array.isArray(candidate.subjects) &&
    Array.isArray(candidate.grades) &&
    Array.isArray(candidate.scheduleSlots) &&
    Array.isArray(candidate.tasks) &&
    Array.isArray(candidate.studySessions) &&
    typeof candidate.settings === 'object' &&
    candidate.settings !== null
  );
}

export function loadAppState(): AppDataState | null {
  if (!isLocalStorageAvailable()) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isValidAppDataState(parsed)) {
      console.warn('Stored HelvetiaPlan state failed validation; ignoring.');
      return null;
    }
    return {
      ...parsed,
      attendanceRecords: Array.isArray(parsed.attendanceRecords)
        ? parsed.attendanceRecords
        : [],
      settings: {
        ...parsed.settings,
        timeFormat: normalizeTimeFormat(parsed.settings.timeFormat),
        enableWeekAB:
          typeof parsed.settings.enableWeekAB === 'boolean'
            ? parsed.settings.enableWeekAB
            : false,
        notifications: normalizeNotificationSettings(parsed.settings.notifications),
      },
    };
  } catch (err) {
    console.warn('Failed to load HelvetiaPlan state from localStorage:', err);
    return null;
  }
}

export function saveAppState(state: AppDataState): boolean {
  if (!isLocalStorageAvailable()) return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn('Failed to save HelvetiaPlan state to localStorage:', err);
    return false;
  }
}

export function clearAppState(): void {
  if (!isLocalStorageAvailable()) return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    console.warn('Failed to clear HelvetiaPlan state from localStorage:', err);
  }
}
