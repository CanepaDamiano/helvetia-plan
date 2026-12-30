import type { ScheduleSlot, Semester, Subject, TaskItem } from '../../types/models';

const CRLF = '\r\n';

/**
 * Escape text according to RFC 5545 iCalendar rules.
 */
function escapeICS(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function parseISODate(dateStr: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month, day));
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatICSDateOnly(date: Date): string {
  return `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}`;
}

function formatICSDateTimeLocal(date: Date, timeStr: string): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(timeStr.trim());
  const hour = match ? Number(match[1]) : 0;
  const minute = match ? Number(match[2]) : 0;
  return `${formatICSDateOnly(date)}T${pad2(hour)}${pad2(minute)}00`;
}

function formatICSStampUTC(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}` +
    `T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`
  );
}

function parseValidTime(timeStr?: string): { h: number; m: number } | null {
  if (typeof timeStr !== 'string') return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return { h, m };
}

function computeTaskEnd(
  due: Date,
  startParts: { h: number; m: number },
  dueEndTime?: string,
  estimatedMinutes?: number,
): { endDate: Date; endTime: string } {
  const endParts = parseValidTime(dueEndTime);
  if (endParts && endParts.h * 60 + endParts.m > startParts.h * 60 + startParts.m) {
    return { endDate: due, endTime: `${pad2(endParts.h)}:${pad2(endParts.m)}` };
  }
  const durationMin =
    typeof estimatedMinutes === 'number' &&
    Number.isFinite(estimatedMinutes) &&
    estimatedMinutes >= 15 &&
    estimatedMinutes <= 720
      ? Math.round(estimatedMinutes)
      : 60;
  const totalMin = startParts.h * 60 + startParts.m + durationMin;
  const extraDays = Math.floor(totalMin / 1440);
  const remMin = totalMin % 1440;
  const endDate = extraDays > 0 ? addDaysUTC(due, extraDays) : due;
  const endTime = `${pad2(Math.floor(remMin / 60))}:${pad2(remMin % 60)}`;
  return { endDate, endTime };
}

function addDaysUTC(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

/**
 * Find the first date on or after `startDate` matching `dayOfWeek` (1=Mon..6=Sat).
 */
function firstOccurrenceOnOrAfter(startDate: Date, dayOfWeek: number): Date {
  // JS getUTCDay(): 0=Sun, 1=Mon..6=Sat
  const jsDay = startDate.getUTCDay();
  const normalizedCurrent = jsDay === 0 ? 7 : jsDay;
  const delta = (dayOfWeek - normalizedCurrent + 7) % 7;
  return addDaysUTC(startDate, delta);
}

function taskTypeLabel(type: TaskItem['type']): string {
  switch (type) {
    case 'exam':
      return 'Exam';
    case 'project':
      return 'Project';
    case 'reading':
      return 'Reading';
    case 'event':
      return 'Event';
    case 'holiday':
      return 'Holiday';
    default:
      return 'Homework';
  }
}

export interface ICSExportOptions {
  enableWeekAB?: boolean;
}

/**
 * Export a semester's weekly timetable slots (with optional Week A/B recurrence)
 * and upcoming task/exam deadlines as a valid RFC 5545 iCalendar (.ics) string.
 */
export function exportToICS(
  semester: Semester,
  subjects: Subject[],
  scheduleSlots: ScheduleSlot[],
  tasks: TaskItem[],
  options: ICSExportOptions = {},
): string {
  const enableWeekAB = options.enableWeekAB ?? true;
  const subjectById = new Map<string, Subject>();
  for (const s of subjects) {
    subjectById.set(s.id, s);
  }

  const dtStamp = formatICSStampUTC(new Date());
  const startDate = parseISODate(semester.startDate) ?? new Date();
  const endDate = parseISODate(semester.endDate) ?? addDaysUTC(startDate, 120);
  const untilStr = `${formatICSDateOnly(endDate)}T235959Z`;

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HelvetiaPlan//Swiss Student Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeICS(`HelvetiaPlan — ${semester.name}`)}`,
  ];

  // Weekly recurring class slots
  const semesterSlots = scheduleSlots.filter((slot) => slot.semesterId === semester.id);
  for (const slot of semesterSlots) {
    const subject = subjectById.get(slot.subjectId);
    const firstDate = firstOccurrenceOnOrAfter(startDate, slot.dayOfWeek);
    const effectiveWeekType = enableWeekAB ? slot.weekType : 'both';
    const eventDate = effectiveWeekType === 'B' ? addDaysUTC(firstDate, 7) : firstDate;
    const interval = effectiveWeekType === 'both' ? 1 : 2;
    const weekSuffix = effectiveWeekType === 'both' ? '' : ` (Week ${effectiveWeekType})`;

    const summary = `${subject ? subject.name : 'Class'}${weekSuffix}`;
    const location = slot.room || subject?.room || '';
    const descParts: string[] = [];
    if (subject?.shortCode) descParts.push(`Code: ${subject.shortCode}`);
    if (subject?.teacher) descParts.push(`Teacher: ${subject.teacher}`);
    descParts.push(
      effectiveWeekType === 'both' ? 'Schedule: Every week' : `Schedule: Week ${effectiveWeekType}`,
    );

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:slot-${escapeICS(slot.id)}@helvetiaplan.app`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART:${formatICSDateTimeLocal(eventDate, slot.startTime)}`);
    lines.push(`DTEND:${formatICSDateTimeLocal(eventDate, slot.endTime)}`);
    lines.push(`RRULE:FREQ=WEEKLY;INTERVAL=${interval};UNTIL=${untilStr}`);
    lines.push(`SUMMARY:${escapeICS(summary)}`);
    if (location) {
      lines.push(`LOCATION:${escapeICS(location)}`);
    }
    lines.push(`DESCRIPTION:${escapeICS(descParts.join('\n'))}`);
    lines.push('END:VEVENT');
  }

  // Upcoming task & exam deadlines
  const semesterTasks = tasks.filter(
    (task) => task.semesterId === semester.id && task.status !== 'done',
  );
  for (const task of semesterTasks) {
    const due = parseISODate(task.dueDate);
    if (!due) continue;
    const parsedEnd = task.endDate ? parseISODate(task.endDate) : null;
    const hasMultiDayEnd = Boolean(parsedEnd && parsedEnd.getTime() > due.getTime());
    const lastDay = hasMultiDayEnd && parsedEnd ? parsedEnd : due;
    const nextDay = addDaysUTC(lastDay, 1);
    const subject = task.subjectId ? subjectById.get(task.subjectId) : undefined;
    const summary = task.title;

    const descParts: string[] = [];
    descParts.push(`Type: ${taskTypeLabel(task.type)}`);
    if (subject) descParts.push(`Subject: ${subject.name} (${subject.shortCode})`);
    descParts.push(`Priority: ${task.priority}`);
    if (task.description) descParts.push(task.description);

    const startParts = parseValidTime(task.dueTime);
    const location = task.room?.trim() ?? '';

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:task-${escapeICS(task.id)}@helvetiaplan.app`);
    lines.push(`DTSTAMP:${dtStamp}`);
    if (startParts) {
      const startTimeStr = `${pad2(startParts.h)}:${pad2(startParts.m)}`;
      if (hasMultiDayEnd && parsedEnd) {
        const endParts = parseValidTime(task.dueEndTime);
        const endTimeStr = endParts ? `${pad2(endParts.h)}:${pad2(endParts.m)}` : startTimeStr;
        lines.push(`DTSTART:${formatICSDateTimeLocal(due, startTimeStr)}`);
        lines.push(`DTEND:${formatICSDateTimeLocal(parsedEnd, endTimeStr)}`);
      } else {
        const { endDate, endTime } = computeTaskEnd(due, startParts, task.dueEndTime, task.estimatedMinutes);
        lines.push(`DTSTART:${formatICSDateTimeLocal(due, startTimeStr)}`);
        lines.push(`DTEND:${formatICSDateTimeLocal(endDate, endTime)}`);
      }
    } else {
      lines.push(`DTSTART;VALUE=DATE:${formatICSDateOnly(due)}`);
      lines.push(`DTEND;VALUE=DATE:${formatICSDateOnly(nextDay)}`);
    }
    lines.push(`SUMMARY:${escapeICS(summary)}`);
    if (location) {
      lines.push(`LOCATION:${escapeICS(location)}`);
    }
    lines.push(`DESCRIPTION:${escapeICS(descParts.join('\n'))}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join(CRLF)}${CRLF}`;
}
