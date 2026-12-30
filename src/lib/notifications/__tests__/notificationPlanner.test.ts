import { describe, expect, it } from 'vitest';
import type { AppDataState } from '../../../types/models';
import { DEFAULT_NOTIFICATION_SETTINGS } from '../../../data/initialState';
import { buildUpcomingNotifications, hashToInt32 } from '../notificationPlanner';

function makeState(
  overrides: Partial<AppDataState['settings']['notifications']> = {},
  timeFormat: AppDataState['settings']['timeFormat'] = '24h',
): AppDataState {
  return {
    version: 1,
    activeSemesterId: 'sem-1',
    semesters: [
      {
        id: 'sem-1',
        name: 'Autumn 2026',
        startDate: '2026-09-14',
        endDate: '2026-12-23',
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
    subjects: [
      {
        id: 'subj-math',
        semesterId: 'sem-1',
        name: 'Linear Algebra',
        shortCode: 'MATH',
        color: '#2563eb',
        teacher: 'Prof. Weber',
        room: 'B-204',
        ects: 4,
        coefficient: 1,
        categories: [],
        notes: '',
      },
    ],
    grades: [],
    scheduleSlots: [
      {
        id: 'slot-mon',
        subjectId: 'subj-math',
        semesterId: 'sem-1',
        dayOfWeek: 1, // Monday
        startTime: '10:00',
        endTime: '11:30',
        room: 'HG E-3',
        weekType: 'both',
      },
    ],
    tasks: [
      {
        id: 't-exam',
        semesterId: 'sem-1',
        subjectId: 'subj-math',
        title: 'Midterm Exam',
        description: '',
        type: 'exam',
        status: 'todo',
        priority: 'high',
        dueDate: '2026-10-13', // Tuesday
        subtasks: [],
      },
      {
        id: 't-hw',
        semesterId: 'sem-1',
        subjectId: 'subj-math',
        title: 'Problem Set 4',
        description: '',
        type: 'homework',
        status: 'todo',
        priority: 'medium',
        dueDate: '2026-10-13',
        subtasks: [],
      },
      {
        id: 't-done',
        semesterId: 'sem-1',
        subjectId: 'subj-math',
        title: 'Old Task',
        description: '',
        type: 'homework',
        status: 'done',
        priority: 'low',
        dueDate: '2026-10-13',
        subtasks: [],
      },
    ],
    studySessions: [],
    attendanceRecords: [],
    settings: {
      theme: 'system',
      timeFormat,
      defaultRounding: 'quarter',
      enableWeekAB: false,
      currentWeekType: 'A',
      timetableStartHour: 7,
      timetableEndHour: 19,
      pomodoroWorkMin: 25,
      pomodoroBreakMin: 5,
      showWeekendSaturday: false,
      notifications: {
        ...DEFAULT_NOTIFICATION_SETTINGS,
        enabled: true,
        ...overrides,
      },
    },
  };
}

describe('notificationPlanner', () => {
  it('returns empty list when notifications are disabled', () => {
    const now = new Date(2026, 9, 12, 8, 0); // Monday Oct 12, 2026 08:00
    expect(buildUpcomingNotifications(makeState({ enabled: false }), now, 7)).toEqual([]);
  });

  it('schedules class reminders with configured lead time and exam/task reminders', () => {
    const now = new Date(2026, 9, 12, 8, 0); // Monday Oct 12, 2026 08:00
    const planned = buildUpcomingNotifications(makeState({ classMinutesBefore: 15 }), now, 3);

    const classNotif = planned.find((p) => p.category === 'class');
    expect(classNotif).toBeDefined();
    expect(classNotif?.title).toBe('Upcoming class: Linear Algebra');
    expect(classNotif?.body).toContain('HG E-3');
    expect(classNotif?.fireAt.getHours()).toBe(9);
    expect(classNotif?.fireAt.getMinutes()).toBe(45);

    // Day-before and morning-of reminders for exam & homework (excludes completed task)
    expect(planned.some((p) => p.title === 'Exam tomorrow: Midterm Exam')).toBe(true);
    expect(planned.some((p) => p.title === 'Exam today: Midterm Exam')).toBe(true);
    expect(planned.some((p) => p.title === 'Due tomorrow: Problem Set 4')).toBe(true);
    expect(planned.some((p) => p.title === 'Due today: Problem Set 4')).toBe(true);
    expect(planned.some((p) => p.title.includes('Old Task'))).toBe(false);
  });

  it('formats class reminder start time in 12-hour format when configured', () => {
    const now = new Date(2026, 9, 12, 8, 0); // Monday Oct 12, 2026 08:00
    const state12h = makeState({ classMinutesBefore: 15 }, '12h');
    state12h.scheduleSlots.push({
      id: 'slot-pm',
      subjectId: 'subj-math',
      semesterId: 'sem-1',
      dayOfWeek: 1,
      startTime: '14:30',
      endTime: '16:00',
      room: 'HG E-3',
      weekType: 'both',
    });

    const planned = buildUpcomingNotifications(state12h, now, 1);
    const amClass = planned.find((p) => p.dedupKey.startsWith('class:slot-mon:'));
    const pmClass = planned.find((p) => p.dedupKey.startsWith('class:slot-pm:'));
    expect(amClass?.body).toContain('Starts at 10:00 AM');
    expect(pmClass?.body).toContain('Starts at 2:30 PM');
  });

  it('includes time and room in exam/task reminder body when provided', () => {
    const now = new Date(2026, 9, 12, 8, 0);
    const state = makeState({ classMinutesBefore: 15 }, '24h');
    state.tasks[0].dueTime = '13:30';
    state.tasks[0].dueEndTime = '15:00';
    state.tasks[0].room = 'HEIA_C20.18';

    const planned = buildUpcomingNotifications(state, now, 3);
    const examToday = planned.find((p) => p.title === 'Exam today: Midterm Exam');
    expect(examToday?.body).toContain('at 13:30–15:00');
    expect(examToday?.body).toContain('in HEIA_C20.18');
  });

  it('skips holiday reminders and labels event reminders properly', () => {
    const now = new Date(2026, 9, 12, 8, 0);
    const state = makeState({ classMinutesBefore: 15 }, '24h');
    state.tasks.push(
      {
        id: 't-hol',
        semesterId: 'sem-1',
        title: 'Autumn Break',
        description: '',
        type: 'holiday',
        status: 'todo',
        priority: 'low',
        dueDate: '2026-10-13',
        endDate: '2026-10-17',
        subtasks: [],
      },
      {
        id: 't-ev',
        semesterId: 'sem-1',
        title: 'Career Fair',
        description: '',
        type: 'event',
        status: 'todo',
        priority: 'medium',
        dueDate: '2026-10-13',
        subtasks: [],
      },
    );

    const planned = buildUpcomingNotifications(state, now, 3);
    expect(planned.some((p) => p.title.includes('Autumn Break'))).toBe(false);
    expect(planned.some((p) => p.title === 'Event today: Career Fair')).toBe(true);
    expect(planned.some((p) => p.title === 'Event tomorrow: Career Fair')).toBe(true);
  });

  it('generates deterministic positive 31-bit integer IDs', () => {
    const id1 = hashToInt32('class:slot-1:2026-10-12:15');
    const id2 = hashToInt32('class:slot-1:2026-10-12:15');
    expect(id1).toBe(id2);
    expect(id1).toBeGreaterThan(0);
    expect(id1).toBeLessThanOrEqual(0x7fffffff);
  });
});
