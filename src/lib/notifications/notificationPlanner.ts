import type { AppDataState } from '../../types/models';
import { formatTimeHHMM, formatTimeRange } from '../timeFormat';

export interface PlannedNotification {
  id: number;
  dedupKey: string;
  title: string;
  body: string;
  fireAt: Date;
  category: 'class' | 'task' | 'exam';
}

function parseTimeHHMM(hhmm: string): { hour: number; minute: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return { hour: 8, minute: 30 };
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  const minute = Math.min(59, Math.max(0, Number(match[2])));
  return { hour, minute };
}

function parseISODateLocal(dateStr: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return null;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Deterministic positive 31-bit integer ID for Android LocalNotifications.
 */
export function hashToInt32(key: string): number {
  let hash = 5381;
  for (let i = 0; i < key.length; i += 1) {
    hash = ((hash << 5) + hash + key.charCodeAt(i)) | 0;
  }
  const positive = hash & 0x7fffffff;
  return positive === 0 ? 1 : positive;
}

/**
 * Build all upcoming class, exam, and task reminder notifications within `horizonDays`.
 */
export function buildUpcomingNotifications(
  state: AppDataState,
  now: Date = new Date(),
  horizonDays = 7,
): PlannedNotification[] {
  const prefs = state.settings?.notifications;
  if (!prefs || !prefs.enabled) return [];

  const activeSemester =
    state.semesters.find((s) => s.id === state.activeSemesterId) ?? state.semesters[0];
  if (!activeSemester) return [];

  const subjectById = new Map(state.subjects.map((s) => [s.id, s]));
  const horizonEnd = new Date(now.getTime() + horizonDays * 24 * 60 * 60 * 1000);
  const results: PlannedNotification[] = [];

  // 1. Class reminders
  if (prefs.classReminders) {
    const leadMin = Math.max(1, prefs.classMinutesBefore || 15);
    const semesterSlots = state.scheduleSlots.filter(
      (slot) => slot.semesterId === activeSemester.id,
    );

    for (let dayOffset = 0; dayOffset <= horizonDays; dayOffset += 1) {
      const targetDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset);
      const jsDay = targetDay.getDay(); // 0=Sun, 1=Mon..6=Sat
      if (jsDay === 0) continue;
      const dateKey = toLocalDateKey(targetDay);

      for (const slot of semesterSlots) {
        if (slot.dayOfWeek !== jsDay) continue;
        if (
          state.settings.enableWeekAB &&
          slot.weekType !== 'both' &&
          slot.weekType !== state.settings.currentWeekType
        ) {
          continue;
        }

        const { hour, minute } = parseTimeHHMM(slot.startTime);
        const classStart = new Date(
          targetDay.getFullYear(),
          targetDay.getMonth(),
          targetDay.getDate(),
          hour,
          minute,
          0,
          0,
        );
        const fireAt = new Date(classStart.getTime() - leadMin * 60 * 1000);
        if (fireAt <= now || fireAt > horizonEnd) continue;

        const subject = subjectById.get(slot.subjectId);
        const room = slot.room || subject?.room;
        const dedupKey = `class:${slot.id}:${dateKey}:${leadMin}`;
        results.push({
          id: hashToInt32(dedupKey),
          dedupKey,
          title: `Upcoming class: ${subject?.name ?? 'Class'}`,
          body: `Starts at ${formatTimeHHMM(slot.startTime, state.settings.timeFormat)}${room ? ` in ${room}` : ''} (in ${leadMin} min)`,
          fireAt,
          category: 'class',
        });
      }
    }
  }

  // 2. Exam & task reminders
  const { hour: remHour, minute: remMinute } = parseTimeHHMM(prefs.dailyReminderTime);
  const openTasks = state.tasks.filter(
    (t) => t.semesterId === activeSemester.id && t.status !== 'done',
  );

  for (const task of openTasks) {
    if (task.type === 'holiday') continue;
    const isExam = task.type === 'exam';
    const isEvent = task.type === 'event';
    if (isExam && !prefs.examReminders) continue;
    if (!isExam && !prefs.taskReminders) continue;

    const due = parseISODateLocal(task.dueDate);
    if (!due) continue;

    const subject = task.subjectId ? subjectById.get(task.subjectId) : undefined;
    const subjectSuffix = subject ? ` (${subject.shortCode || subject.name})` : '';
    const timeSuffix = task.dueTime
      ? ` at ${
          task.dueEndTime
            ? formatTimeRange(task.dueTime, task.dueEndTime, state.settings.timeFormat)
            : formatTimeHHMM(task.dueTime, state.settings.timeFormat)
        }`
      : '';
    const roomSuffix = task.room ? ` in ${task.room}` : '';
    const taskBody = `${isExam ? 'Exam' : isEvent ? 'Event' : task.type[0].toUpperCase() + task.type.slice(1)}${subjectSuffix}${timeSuffix}${roomSuffix}`;

    // Morning-of reminder
    const sameDayFire = new Date(
      due.getFullYear(),
      due.getMonth(),
      due.getDate(),
      remHour,
      remMinute,
      0,
      0,
    );
    if (sameDayFire > now && sameDayFire <= horizonEnd) {
      const dedupKey = `${isExam ? 'exam' : isEvent ? 'event' : 'task'}:${task.id}:today:${toLocalDateKey(sameDayFire)}`;
      results.push({
        id: hashToInt32(dedupKey),
        dedupKey,
        title: isExam
          ? `Exam today: ${task.title}`
          : isEvent
            ? `Event today: ${task.title}`
            : `Due today: ${task.title}`,
        body: taskBody,
        fireAt: sameDayFire,
        category: isExam ? 'exam' : 'task',
      });
    }

    // Day-before reminder
    if (prefs.remindDayBefore) {
      const dayBefore = new Date(due.getFullYear(), due.getMonth(), due.getDate() - 1);
      const dayBeforeFire = new Date(
        dayBefore.getFullYear(),
        dayBefore.getMonth(),
        dayBefore.getDate(),
        remHour,
        remMinute,
        0,
        0,
      );
      if (dayBeforeFire > now && dayBeforeFire <= horizonEnd) {
        const dedupKey = `${isExam ? 'exam' : isEvent ? 'event' : 'task'}:${task.id}:tomorrow:${toLocalDateKey(dayBeforeFire)}`;
        results.push({
          id: hashToInt32(dedupKey),
          dedupKey,
          title: isExam
            ? `Exam tomorrow: ${task.title}`
            : isEvent
              ? `Event tomorrow: ${task.title}`
              : `Due tomorrow: ${task.title}`,
          body: taskBody,
          fireAt: dayBeforeFire,
          category: isExam ? 'exam' : 'task',
        });
      }
    }
  }

  results.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
  return results;
}
