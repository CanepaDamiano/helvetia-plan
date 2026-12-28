import type { AppDataState, NotificationSettings, TimeFormat } from '../types/models';
import { CURRENT_DATA_VERSION } from '../store/storage';

export function normalizeTimeFormat(raw: unknown): TimeFormat {
  return raw === '12h' ? '12h' : '24h';
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: false,
  classReminders: true,
  classMinutesBefore: 15,
  taskReminders: true,
  examReminders: true,
  dailyReminderTime: '08:30',
  remindDayBefore: true,
};

export function normalizeNotificationSettings(raw: unknown): NotificationSettings {
  const src = raw && typeof raw === 'object' ? (raw as Partial<NotificationSettings>) : {};
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_NOTIFICATION_SETTINGS.enabled,
    classReminders:
      typeof src.classReminders === 'boolean'
        ? src.classReminders
        : DEFAULT_NOTIFICATION_SETTINGS.classReminders,
    classMinutesBefore:
      typeof src.classMinutesBefore === 'number' && Number.isFinite(src.classMinutesBefore)
        ? Math.min(180, Math.max(1, Math.round(src.classMinutesBefore)))
        : DEFAULT_NOTIFICATION_SETTINGS.classMinutesBefore,
    taskReminders:
      typeof src.taskReminders === 'boolean'
        ? src.taskReminders
        : DEFAULT_NOTIFICATION_SETTINGS.taskReminders,
    examReminders:
      typeof src.examReminders === 'boolean'
        ? src.examReminders
        : DEFAULT_NOTIFICATION_SETTINGS.examReminders,
    dailyReminderTime:
      typeof src.dailyReminderTime === 'string' && /^\d{2}:\d{2}$/.test(src.dailyReminderTime)
        ? src.dailyReminderTime
        : DEFAULT_NOTIFICATION_SETTINGS.dailyReminderTime,
    remindDayBefore:
      typeof src.remindDayBefore === 'boolean'
        ? src.remindDayBefore
        : DEFAULT_NOTIFICATION_SETTINGS.remindDayBefore,
  };
}

export function createInitialState(): AppDataState {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1; // 1–12
  const isSpring = month >= 1 && month <= 6;

  const semesterId = 'sem-initial';
  const name = isSpring ? `Spring Semester ${year}` : `Autumn Semester ${year}`;
  const startDate = isSpring ? `${year}-02-15` : `${year}-09-14`;
  const endDate = isSpring ? `${year}-06-30` : `${year}-12-23`;

  return {
    version: CURRENT_DATA_VERSION,
    activeSemesterId: semesterId,
    semesters: [
      {
        id: semesterId,
        name,
        startDate,
        endDate,
        isActive: true,
        roundingMode: 'quarter',
        promotionRules: {
          passingGrade: 4.0,
          useDoubleCompensation: true,
          maxInsufficientGrades: 2,
          minOverallAverage: 4.0,
          useEctsWeighting: true,
        },
      },
    ],
    subjects: [],
    grades: [],
    scheduleSlots: [],
    tasks: [],
    studySessions: [],
    attendanceRecords: [],
    settings: {
      theme: 'system',
      timeFormat: '24h',
      defaultRounding: 'quarter',
      enableWeekAB: false,
      currentWeekType: 'A',
      timetableStartHour: 7,
      timetableEndHour: 19,
      pomodoroWorkMin: 25,
      pomodoroBreakMin: 5,
      showWeekendSaturday: false,
      notifications: { ...DEFAULT_NOTIFICATION_SETTINGS },
    },
  };
}
