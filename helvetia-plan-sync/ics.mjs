const CRLF = '\r\n';

function escapeICS(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

function parseISODate(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month, day));
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatICSDateOnly(date) {
  return `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}`;
}

function formatICSDateTimeLocal(date, timeStr) {
  const match = typeof timeStr === 'string' ? /^(\d{1,2}):(\d{2})/.exec(timeStr.trim()) : null;
  const hour = match ? Number(match[1]) : 0;
  const minute = match ? Number(match[2]) : 0;
  return `${formatICSDateOnly(date)}T${pad2(hour)}${pad2(minute)}00`;
}

function formatICSStampUTC(date) {
  return (
    `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}` +
    `T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`
  );
}

function parseValidTime(timeStr) {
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

function computeTaskEnd(due, startParts, dueEndTime, estimatedMinutes) {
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

function addDaysUTC(date, days) {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function firstOccurrenceOnOrAfter(startDate, dayOfWeek) {
  const jsDay = startDate.getUTCDay();
  const normalizedCurrent = jsDay === 0 ? 7 : jsDay;
  const delta = (dayOfWeek - normalizedCurrent + 7) % 7;
  return addDaysUTC(startDate, delta);
}

function taskTypeLabel(type) {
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

function feedDisplayName(feedType, semesterName) {
  const base =
    feedType === 'classes'
      ? 'HelvetiaPlan — Classes'
      : feedType === 'tasks'
        ? 'HelvetiaPlan — Tasks & Exams'
        : 'HelvetiaPlan';
  return semesterName ? `${base} (${semesterName})` : base;
}

/**
 * Generate a live RFC 5545 iCalendar (.ics) feed from stored HelvetiaPlan state.
 * feedType: 'all' | 'classes' | 'tasks'
 */
export function generateCalendarICS(state, feedType = 'all') {
  const dtStamp = formatICSStampUTC(new Date());
  const semesters = Array.isArray(state?.semesters) ? state.semesters : [];
  const activeSemester =
    semesters.find((s) => s.id === state?.activeSemesterId) || semesters[0] || null;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HelvetiaPlan//Swiss Student Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeICS(feedDisplayName(feedType, activeSemester?.name))}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];

  if (!activeSemester) {
    lines.push('END:VCALENDAR');
    return `${lines.join(CRLF)}${CRLF}`;
  }

  const subjects = Array.isArray(state?.subjects) ? state.subjects : [];
  const subjectById = new Map();
  for (const s of subjects) {
    if (s && typeof s.id === 'string') {
      subjectById.set(s.id, s);
    }
  }

  const enableWeekAB = Boolean(state?.settings?.enableWeekAB);
  const startDate = parseISODate(activeSemester.startDate) || new Date();
  const endDate = parseISODate(activeSemester.endDate) || addDaysUTC(startDate, 120);
  const untilStr = `${formatICSDateOnly(endDate)}T235959Z`;

  // Weekly recurring timetable classes
  if (feedType === 'all' || feedType === 'classes') {
    const scheduleSlots = Array.isArray(state?.scheduleSlots) ? state.scheduleSlots : [];
    for (const slot of scheduleSlots) {
      if (!slot || slot.semesterId !== activeSemester.id) continue;
      const subject = subjectById.get(slot.subjectId);
      const firstDate = firstOccurrenceOnOrAfter(startDate, Number(slot.dayOfWeek) || 1);
      const effectiveWeekType =
        enableWeekAB && (slot.weekType === 'A' || slot.weekType === 'B') ? slot.weekType : 'both';
      const eventDate = effectiveWeekType === 'B' ? addDaysUTC(firstDate, 7) : firstDate;
      const interval = effectiveWeekType === 'both' ? 1 : 2;
      const weekSuffix = effectiveWeekType === 'both' ? '' : ` (Week ${effectiveWeekType})`;

      const summary = `${subject?.name || 'Class'}${weekSuffix}`;
      const location = slot.room || subject?.room || '';
      const descParts = [];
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
  }

  // Upcoming task & exam deadlines
  if (feedType === 'all' || feedType === 'tasks') {
    const tasks = Array.isArray(state?.tasks) ? state.tasks : [];
    for (const task of tasks) {
      if (!task || task.semesterId !== activeSemester.id || task.status === 'done') continue;
      const due = parseISODate(task.dueDate);
      if (!due) continue;
      const parsedEnd = parseISODate(task.endDate);
      const hasMultiDayEnd = Boolean(parsedEnd && parsedEnd.getTime() > due.getTime());
      const lastDay = hasMultiDayEnd ? parsedEnd : due;
      const nextDay = addDaysUTC(lastDay, 1);
      const subject = task.subjectId ? subjectById.get(task.subjectId) : undefined;
      const summary = task.title || 'Task';

      const descParts = [];
      descParts.push(`Type: ${taskTypeLabel(task.type)}`);
      if (subject) descParts.push(`Subject: ${subject.name} (${subject.shortCode || ''})`);
      if (task.priority) descParts.push(`Priority: ${task.priority}`);
      if (task.description) descParts.push(task.description);

      const startParts = parseValidTime(task.dueTime);
      const location = typeof task.room === 'string' && task.room.trim() ? task.room.trim() : '';

      lines.push('BEGIN:VEVENT');
      lines.push(`UID:task-${escapeICS(task.id)}@helvetiaplan.app`);
      lines.push(`DTSTAMP:${dtStamp}`);
      if (startParts) {
        const startTimeStr = `${pad2(startParts.h)}:${pad2(startParts.m)}`;
        if (hasMultiDayEnd) {
          const endParts = parseValidTime(task.dueEndTime);
          const endTimeStr = endParts ? `${pad2(endParts.h)}:${pad2(endParts.m)}` : startTimeStr;
          lines.push(`DTSTART:${formatICSDateTimeLocal(due, startTimeStr)}`);
          lines.push(`DTEND:${formatICSDateTimeLocal(lastDay, endTimeStr)}`);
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
  }

  lines.push('END:VCALENDAR');
  return `${lines.join(CRLF)}${CRLF}`;
}
