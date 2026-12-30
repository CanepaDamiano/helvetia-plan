import { describe, expect, it } from 'vitest';
import type {
  AppDataState,
  AttendanceRecord,
  GradeEntry,
  ScheduleSlot,
  Semester,
  Subject,
  TaskItem,
} from '../../../types/models';
import {
  calculateExamGradeFromPoints,
  calculateNeededGrade,
  calculateSemesterSummary,
  calculateSubjectAttendance,
  calculateSubjectAverage,
  exportGradesCSV,
  exportToICS,
  formatGrade,
  generateGradeScaleTable,
  getGradeLabel,
  getGradeStatus,
  roundSwissGrade,
  serializeBackupJSON,
  validateAndParseBackupJSON,
} from '../index';

function makeSemester(overrides: Partial<Semester> = {}): Semester {
  return {
    id: 'sem-1',
    name: 'Autumn Semester 2026',
    startDate: '2026-09-14',
    endDate: '2026-12-18',
    isActive: true,
    roundingMode: 'half',
    promotionRules: {
      passingGrade: 4.0,
      useDoubleCompensation: true,
      maxInsufficientGrades: 2,
      minOverallAverage: 4.0,
      useEctsWeighting: true,
    },
    ...overrides,
  };
}

function makeSubject(overrides: Partial<Subject> = {}): Subject {
  return {
    id: 'sub-math',
    semesterId: 'sem-1',
    name: 'Mathematics',
    shortCode: 'MAT',
    color: '#D52B1E',
    teacher: 'Dr. Keller',
    room: 'B204',
    ects: 5,
    coefficient: 1,
    categories: [],
    notes: '',
    ...overrides,
  };
}

function makeGrade(overrides: Partial<GradeEntry> = {}): GradeEntry {
  return {
    id: 'g-1',
    subjectId: 'sub-math',
    title: 'Midterm',
    value: 5.0,
    weight: 1,
    date: '2026-10-15',
    ...overrides,
  };
}

describe('roundSwissGrade', () => {
  it('rounds half-up to nearest 0.5 in half mode', () => {
    expect(roundSwissGrade(4.25, 'half')).toBe(4.5);
    expect(roundSwissGrade(4.24, 'half')).toBe(4.0);
    expect(roundSwissGrade(4.75, 'half')).toBe(5.0);
    expect(roundSwissGrade(4.74, 'half')).toBe(4.5);
    expect(roundSwissGrade(3.75, 'half')).toBe(4.0);
    expect(roundSwissGrade(3.74, 'half')).toBe(3.5);
    expect(roundSwissGrade(4.24999999999, 'half')).toBe(4.5);
  });

  it('rounds to nearest 0.25 in quarter mode', () => {
    expect(roundSwissGrade(4.125, 'quarter')).toBe(4.25);
    expect(roundSwissGrade(4.12, 'quarter')).toBe(4.0);
    expect(roundSwissGrade(4.375, 'quarter')).toBe(4.5);
    expect(roundSwissGrade(4.875, 'quarter')).toBe(5.0);
  });

  it('rounds to nearest 0.1 in tenth mode', () => {
    expect(roundSwissGrade(4.25, 'tenth')).toBe(4.3);
    expect(roundSwissGrade(4.24, 'tenth')).toBe(4.2);
    expect(roundSwissGrade(5.95, 'tenth')).toBe(6.0);
  });

  it('rounds to 2 decimals in exact mode', () => {
    expect(roundSwissGrade(4.567, 'exact')).toBe(4.57);
    expect(roundSwissGrade(4.564, 'exact')).toBe(4.56);
    expect(roundSwissGrade(5.005, 'exact')).toBe(5.01);
  });

  it('clamps strictly to [1.0, 6.0] and handles non-finite inputs', () => {
    expect(roundSwissGrade(0.2, 'half')).toBe(1.0);
    expect(roundSwissGrade(-3, 'exact')).toBe(1.0);
    expect(roundSwissGrade(6.8, 'half')).toBe(6.0);
    expect(roundSwissGrade(Number.POSITIVE_INFINITY, 'half')).toBe(6.0);
    expect(roundSwissGrade(Number.NaN, 'half')).toBe(1.0);
  });
});

describe('formatGrade, getGradeStatus, getGradeLabel', () => {
  it('formats numbers cleanly and handles non-finite values', () => {
    expect(formatGrade(5)).toBe('5.00');
    expect(formatGrade(4.5, 1)).toBe('4.5');
    expect(formatGrade(Number.NaN)).toBe('—');
  });

  it('returns Swiss pass / borderline / fail statuses', () => {
    expect(getGradeStatus(4.5)).toBe('pass');
    expect(getGradeStatus(5.5)).toBe('pass');
    expect(getGradeStatus(4.0)).toBe('borderline');
    expect(getGradeStatus(4.25)).toBe('borderline');
    expect(getGradeStatus(3.75)).toBe('fail');
    expect(getGradeStatus(4.25, 4.5)).toBe('fail');
    expect(getGradeStatus(4.5, 4.5)).toBe('borderline');
    expect(getGradeStatus(5.0, 4.5)).toBe('pass');
  });

  it('returns accurate English Swiss grade labels', () => {
    expect(getGradeLabel(6.0)).toBe('Excellent / Very Good');
    expect(getGradeLabel(5.5)).toBe('Excellent / Very Good');
    expect(getGradeLabel(5.25)).toBe('Good');
    expect(getGradeLabel(4.5)).toBe('Satisfactory');
    expect(getGradeLabel(4.0)).toBe('Sufficient');
    expect(getGradeLabel(3.5)).toBe('Insufficient');
    expect(getGradeLabel(2.5)).toBe('Poor');
  });
});

describe('calculateSubjectAverage', () => {
  it('returns empty state when no valid grades exist', () => {
    const subject = makeSubject();
    const res = calculateSubjectAverage(subject, [], 'half');
    expect(res.rawAverage).toBeNull();
    expect(res.roundedAverage).toBeNull();
    expect(res.gradeCount).toBe(0);
    expect(res.status).toBe('none');
  });

  it('calculates weighted average across individual grades when no categories exist', () => {
    const subject = makeSubject();
    const grades = [
      makeGrade({ id: 'g1', value: 4.0, weight: 1 }),
      makeGrade({ id: 'g2', value: 5.5, weight: 2 }),
    ];
    const res = calculateSubjectAverage(subject, grades, 'half');
    expect(res.rawAverage).toBeCloseTo(5.0, 5);
    expect(res.roundedAverage).toBe(5.0);
    expect(res.gradeCount).toBe(2);
    expect(res.status).toBe('pass');
  });

  it('calculates weighted categories and normalizes across populated categories only', () => {
    const subject = makeSubject({
      categories: [
        { id: 'cat-exam', name: 'Exams', weight: 60 },
        { id: 'cat-lab', name: 'Labs', weight: 20 },
        { id: 'cat-hw', name: 'Homework', weight: 20 },
      ],
    });
    // Only Exams (60) and Homework (20) have grades -> normalize over 80
    const grades = [
      makeGrade({ id: 'g1', categoryId: 'cat-exam', value: 4.0, weight: 1 }),
      makeGrade({ id: 'g2', categoryId: 'cat-exam', value: 5.0, weight: 1 }), // cat avg 4.5
      makeGrade({ id: 'g3', categoryId: 'cat-hw', value: 5.5, weight: 1 }), // cat avg 5.5
    ];
    const res = calculateSubjectAverage(subject, grades, 'half');
    // (4.5 * 60 + 5.5 * 20) / 80 = 380 / 80 = 4.75 -> half-up = 5.0
    expect(res.rawAverage).toBeCloseTo(4.75, 5);
    expect(res.roundedAverage).toBe(5.0);
    expect(res.categoryBreakdown).toHaveLength(3);
    expect(res.categoryBreakdown[0].average).toBeCloseTo(4.5, 5);
    expect(res.categoryBreakdown[1].average).toBeNull();
    expect(res.categoryBreakdown[2].average).toBeCloseTo(5.5, 5);
  });

  it('respects subject roundingOverride', () => {
    const subject = makeSubject({ roundingOverride: 'quarter' });
    const grades = [makeGrade({ value: 4.3, weight: 1 })];
    expect(calculateSubjectAverage(subject, grades, 'half').roundedAverage).toBe(4.25);
  });

  it('includes or excludes what-if grades based on includeWhatIf', () => {
    const subject = makeSubject();
    const grades = [
      makeGrade({ id: 'g1', value: 4.0, weight: 1 }),
      makeGrade({ id: 'g2', value: 6.0, weight: 1, isWhatIf: true }),
    ];

    const withWhatIf = calculateSubjectAverage(subject, grades, 'half', true);
    expect(withWhatIf.rawAverage).toBeCloseTo(5.0, 5);
    expect(withWhatIf.whatIfCount).toBe(1);
    expect(withWhatIf.gradeCount).toBe(2);

    const withoutWhatIf = calculateSubjectAverage(subject, grades, 'half', false);
    expect(withoutWhatIf.rawAverage).toBeCloseTo(4.0, 5);
    expect(withoutWhatIf.whatIfCount).toBe(0);
    expect(withoutWhatIf.gradeCount).toBe(1);
  });

  it('falls back to weighted individual grades when grades lack categoryId', () => {
    const subject = makeSubject({
      categories: [{ id: 'cat-exam', name: 'Exams', weight: 100 }],
    });
    const grades = [
      makeGrade({ id: 'g1', value: 3.5, weight: 1 }),
      makeGrade({ id: 'g2', value: 5.5, weight: 1 }),
    ];
    const res = calculateSubjectAverage(subject, grades, 'half');
    expect(res.rawAverage).toBeCloseTo(4.5, 5);
    expect(res.roundedAverage).toBe(4.5);
  });
});

describe('calculateNeededGrade', () => {
  it('solves exact grade needed in simple weighted mode', () => {
    const subject = makeSubject();
    const grades = [makeGrade({ value: 3.5, weight: 1 })];
    const res = calculateNeededGrade(subject, grades, 4.0, 1, 'half');
    expect(res.achievable).toBe(true);
    expect(res.neededGrade).toBeCloseTo(4.5, 2);
  });

  it('solves exact grade needed in category mode', () => {
    const subject = makeSubject({
      categories: [
        { id: 'exam', name: 'Exams', weight: 60 },
        { id: 'hw', name: 'Homework', weight: 40 },
      ],
    });
    const grades = [makeGrade({ categoryId: 'exam', value: 4.0, weight: 1 })];
    const res = calculateNeededGrade(subject, grades, 4.6, 1, 'exact', 'hw');
    expect(res.achievable).toBe(true);
    expect(res.neededGrade).toBeCloseTo(5.5, 2);
  });

  it('reports already-achieved when even a 1.0 keeps the target', () => {
    const subject = makeSubject();
    const grades = [makeGrade({ value: 5.5, weight: 3 })];
    const res = calculateNeededGrade(subject, grades, 4.0, 1, 'half');
    expect(res.achievable).toBe(true);
    expect(res.neededGrade).toBe(1.0);
    expect(res.message).toMatch(/already secured/i);
  });

  it('reports impossible when required grade exceeds 6.0', () => {
    const subject = makeSubject();
    const grades = [makeGrade({ value: 2.0, weight: 2 })];
    const res = calculateNeededGrade(subject, grades, 4.0, 1, 'half');
    expect(res.achievable).toBe(false);
    expect(res.neededGrade).toBeGreaterThan(6.0);
    expect(res.message).toMatch(/not achievable/i);
  });
});

describe('calculateSemesterSummary (Swiss double compensation)', () => {
  it('returns no_grades when no grades are recorded', () => {
    const sem = makeSemester();
    const sub = makeSubject({ ects: 6 });
    const summary = calculateSemesterSummary(sem, [sub], []);
    expect(summary.status).toBe('no_grades');
    expect(summary.isPromoted).toBe(false);
    expect(summary.overallAverage).toBeNull();
    expect(summary.ectsAttempted).toBe(6);
    expect(summary.ectsEarned).toBe(0);
  });

  it('passes cleanly when all subjects are sufficient', () => {
    const sem = makeSemester();
    const s1 = makeSubject({ id: 's1', name: 'Math', ects: 6 });
    const s2 = makeSubject({ id: 's2', name: 'CS', ects: 4 });
    const grades = [
      makeGrade({ id: 'g1', subjectId: 's1', value: 5.0 }),
      makeGrade({ id: 'g2', subjectId: 's2', value: 4.5 }),
    ];
    const summary = calculateSemesterSummary(sem, [s1, s2], grades);
    expect(summary.isPromoted).toBe(true);
    expect(summary.status).toBe('promoted');
    expect(summary.overallAverage).toBeCloseTo(4.8, 4);
    expect(summary.deficitPoints).toBe(0);
    expect(summary.surplusPoints).toBeCloseTo(1.5, 4);
    expect(summary.ectsEarned).toBe(10);
    expect(summary.ectsAttempted).toBe(10);
  });

  it('marks borderline (at_risk) when 1 insufficient grade is covered by 2x surplus', () => {
    const sem = makeSemester();
    const s1 = makeSubject({ id: 's1', name: 'Physics', ects: 5 });
    const s2 = makeSubject({ id: 's2', name: 'Math', ects: 5 });
    const grades = [
      makeGrade({ id: 'g1', subjectId: 's1', value: 3.5 }), // deficit 0.5
      makeGrade({ id: 'g2', subjectId: 's2', value: 5.0 }), // surplus 1.0 == 2 * 0.5
    ];
    const summary = calculateSemesterSummary(sem, [s1, s2], grades);
    expect(summary.deficitPoints).toBe(0.5);
    expect(summary.surplusPoints).toBe(1.0);
    expect(summary.requiredSurplus).toBe(1.0);
    expect(summary.compensationSatisfied).toBe(true);
    expect(summary.isPromoted).toBe(true);
    expect(summary.status).toBe('at_risk');
    expect(summary.ectsEarned).toBe(5);
    expect(summary.ectsAttempted).toBe(10);
  });

  it('fails when surplus is below 2x deficit', () => {
    const sem = makeSemester();
    const s1 = makeSubject({ id: 's1', name: 'Physics', ects: 5 });
    const s2 = makeSubject({ id: 's2', name: 'Math', ects: 5 });
    const grades = [
      makeGrade({ id: 'g1', subjectId: 's1', value: 3.5 }), // deficit 0.5 -> req 1.0
      makeGrade({ id: 'g2', subjectId: 's2', value: 4.5 }), // surplus 0.5
    ];
    const summary = calculateSemesterSummary(sem, [s1, s2], grades);
    expect(summary.compensationSatisfied).toBe(false);
    expect(summary.isPromoted).toBe(false);
    expect(summary.status).toBe('failing');
    expect(summary.reasons.some((r) => /double compensation/i.test(r))).toBe(true);
  });

  it('fails when insufficient grade count exceeds maxInsufficientGrades', () => {
    const sem = makeSemester({
      promotionRules: {
        passingGrade: 4.0,
        useDoubleCompensation: true,
        maxInsufficientGrades: 1,
        minOverallAverage: 4.0,
        useEctsWeighting: true,
      },
    });
    const subjects = [
      makeSubject({ id: 's1', ects: 2 }),
      makeSubject({ id: 's2', ects: 2 }),
      makeSubject({ id: 's3', ects: 10 }),
    ];
    const grades = [
      makeGrade({ id: 'g1', subjectId: 's1', value: 3.5 }),
      makeGrade({ id: 'g2', subjectId: 's2', value: 3.5 }),
      makeGrade({ id: 'g3', subjectId: 's3', value: 6.0 }),
    ];
    const summary = calculateSemesterSummary(sem, subjects, grades);
    expect(summary.insufficientCount).toBe(2);
    expect(summary.compensationSatisfied).toBe(true);
    expect(summary.isPromoted).toBe(false);
    expect(summary.status).toBe('failing');
    expect(summary.reasons.some((r) => /too many insufficient/i.test(r))).toBe(true);
  });

  it('counts manual/exempted ECTS even when no grades are recorded', () => {
    const sem = makeSemester({ manualEcts: 6 });
    const summary = calculateSemesterSummary(sem, [], []);
    expect(summary.status).toBe('no_grades');
    expect(summary.manualEcts).toBe(6);
    expect(summary.ectsAttempted).toBe(6);
    expect(summary.ectsEarned).toBe(6);
    expect(summary.overallAverage).toBeNull();
  });

  it('adds manual/exempted ECTS to totals without affecting overall average', () => {
    const sem = makeSemester({ manualEcts: 4 });
    const s1 = makeSubject({ id: 's1', name: 'Math', ects: 6 });
    const s2 = makeSubject({ id: 's2', name: 'CS', ects: 4 });
    const grades = [
      makeGrade({ id: 'g1', subjectId: 's1', value: 5.0 }),
      makeGrade({ id: 'g2', subjectId: 's2', value: 4.5 }),
    ];
    const summary = calculateSemesterSummary(sem, [s1, s2], grades);
    expect(summary.overallAverage).toBeCloseTo(4.8, 4);
    expect(summary.manualEcts).toBe(4);
    expect(summary.ectsEarned).toBe(14);
    expect(summary.ectsAttempted).toBe(14);
  });

  it('ignores missing or negative manual/exempted ECTS', () => {
    const s1 = makeSubject({ id: 's1', name: 'Math', ects: 5 });
    const g1 = makeGrade({ id: 'g1', subjectId: 's1', value: 5.0 });
    expect(calculateSemesterSummary(makeSemester(), [s1], [g1]).manualEcts).toBe(0);
    expect(calculateSemesterSummary(makeSemester({ manualEcts: -3 }), [s1], [g1]).ectsEarned).toBe(5);
    expect(calculateSemesterSummary(makeSemester({ manualEcts: -3 }), [s1], [g1]).manualEcts).toBe(0);
  });

  it('fails when overall average is below minOverallAverage', () => {
    const sem = makeSemester({
      promotionRules: {
        passingGrade: 4.0,
        useDoubleCompensation: false,
        maxInsufficientGrades: 3,
        minOverallAverage: 4.5,
        useEctsWeighting: false,
      },
    });
    const s1 = makeSubject({ id: 's1', coefficient: 2 });
    const s2 = makeSubject({ id: 's2', coefficient: 1 });
    const grades = [
      makeGrade({ id: 'g1', subjectId: 's1', value: 4.0 }),
      makeGrade({ id: 'g2', subjectId: 's2', value: 5.0 }),
    ];
    // Weighted by coefficient: (4*2 + 5*1)/3 = 4.3333 < 4.5
    const summary = calculateSemesterSummary(sem, [s1, s2], grades);
    expect(summary.overallAverage).toBeCloseTo(4.3333, 3);
    expect(summary.isPromoted).toBe(false);
    expect(summary.status).toBe('failing');
    expect(summary.reasons.some((r) => /below the required minimum/i.test(r))).toBe(true);
  });
});

describe('exam calculator and scale table', () => {
  it('computes linear Swiss exam grades', () => {
    expect(calculateExamGradeFromPoints(0, 40, 'linear', 60, 'exact').rawGrade).toBe(1.0);
    expect(calculateExamGradeFromPoints(40, 40, 'linear', 60, 'exact').rawGrade).toBe(6.0);
    expect(calculateExamGradeFromPoints(20, 40, 'linear', 60, 'exact').rawGrade).toBe(3.5);
    const res = calculateExamGradeFromPoints(24, 40, 'linear', 60, 'half');
    expect(res.rawGrade).toBe(4.0);
    expect(res.roundedGrade).toBe(4.0);
    expect(res.percentage).toBe(60);
    expect(res.passed).toBe(true);
  });

  it('computes piecewise Swiss exam grades around passThresholdPercent', () => {
    // 60% of 50 = 30 pts -> exactly 4.0
    expect(calculateExamGradeFromPoints(30, 50, 'piecewise', 60, 'exact').rawGrade).toBe(4.0);
    // Half of pass points (15 pts) -> 2.5
    expect(calculateExamGradeFromPoints(15, 50, 'piecewise', 60, 'exact').rawGrade).toBe(2.5);
    // Halfway from pass to max (40 pts) -> 5.0
    expect(calculateExamGradeFromPoints(40, 50, 'piecewise', 60, 'exact').rawGrade).toBe(5.0);
    // Failing score
    expect(calculateExamGradeFromPoints(10, 50, 'piecewise', 60, 'half').passed).toBe(false);
  });

  it('generates a complete scale table ending at maxPoints', () => {
    const table = generateGradeScaleTable(25, 'piecewise', 60, 'half', 10);
    expect(table.map((r) => r.points)).toEqual([0, 10, 20, 25]);
    expect(table[0].roundedGrade).toBe(1.0);
    expect(table[table.length - 1].roundedGrade).toBe(6.0);
  });
});

describe('exportToICS', () => {
  it('generates valid RFC 5545 calendar with weekly A/B slots and escaped task deadlines', () => {
    const sem = makeSemester();
    const subject = makeSubject({
      id: 's1',
      name: 'Algorithms, Data Structures; Lab',
      teacher: 'Prof. Meier',
      room: 'HG F1',
    });
    const slots: ScheduleSlot[] = [
      {
        id: 'slot-1',
        subjectId: 's1',
        semesterId: 'sem-1',
        dayOfWeek: 1,
        startTime: '08:15',
        endTime: '10:00',
        weekType: 'both',
      },
      {
        id: 'slot-2',
        subjectId: 's1',
        semesterId: 'sem-1',
        dayOfWeek: 3,
        startTime: '13:15',
        endTime: '15:00',
        weekType: 'B',
      },
    ];
    const tasks: TaskItem[] = [
      {
        id: 't1',
        semesterId: 'sem-1',
        subjectId: 's1',
        title: 'Midterm, Part 1',
        description: 'Chapters 1–4\nBring calculator',
        type: 'exam',
        status: 'todo',
        priority: 'high',
        dueDate: '2026-11-05',
        subtasks: [],
      },
      {
        id: 't2',
        semesterId: 'sem-1',
        title: 'Completed task',
        description: '',
        type: 'homework',
        status: 'done',
        priority: 'low',
        dueDate: '2026-10-01',
        subtasks: [],
      },
    ];

    const ics = exportToICS(sem, [subject], slots, tasks);
    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('VERSION:2.0\r\n');
    expect(ics).toContain('PRODID:');
    expect(ics).toContain('RRULE:FREQ=WEEKLY;INTERVAL=1;UNTIL=20261218T235959Z');
    expect(ics).toContain('RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20261218T235959Z');
    expect(ics).toContain('Algorithms\\, Data Structures\\; Lab');
    expect(ics).toContain('SUMMARY:Midterm\\, Part 1');
    expect(ics).not.toContain('SUMMARY:[Exam]');
    expect(ics).toContain('Type: Exam');
    expect(ics).toContain('Chapters 1–4\\nBring calculator');
    expect(ics).not.toContain('Completed task');
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
  });

  it('exports timed task events with DTSTART/DTEND and LOCATION when dueTime and room are set', () => {
    const sem = makeSemester();
    const tasks: TaskItem[] = [
      {
        id: 't-timed',
        semesterId: 'sem-1',
        title: 'Final Exam',
        description: '',
        type: 'exam',
        status: 'todo',
        priority: 'high',
        dueDate: '2026-11-05',
        dueTime: '09:30',
        dueEndTime: '11:15',
        room: 'HEIA_C20.18',
        estimatedMinutes: 90,
        subtasks: [],
      },
    ];

    const ics = exportToICS(sem, [], [], tasks);
    expect(ics).toContain('DTSTART:20261105T093000\r\n');
    expect(ics).toContain('DTEND:20261105T111500\r\n');
    expect(ics).toContain('LOCATION:HEIA_C20.18\r\n');
    expect(ics).toContain('SUMMARY:Final Exam\r\n');
  });

  it('exports multi-day holidays (all-day exclusive DTEND) and multi-day timed events', () => {
    const sem = makeSemester();
    const tasks: TaskItem[] = [
      {
        id: 't-hol',
        semesterId: 'sem-1',
        title: 'Winter Break',
        description: '',
        type: 'holiday',
        status: 'todo',
        priority: 'low',
        dueDate: '2026-12-24',
        endDate: '2027-01-03',
        subtasks: [],
      },
      {
        id: 't-evt',
        semesterId: 'sem-1',
        title: 'Hackathon',
        description: '',
        type: 'event',
        status: 'todo',
        priority: 'medium',
        dueDate: '2026-11-20',
        endDate: '2026-11-22',
        dueTime: '09:00',
        dueEndTime: '17:00',
        room: 'Main Hall',
        subtasks: [],
      },
    ];

    const ics = exportToICS(sem, [], [], tasks);
    expect(ics).toContain('DTSTART;VALUE=DATE:20261224\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20270104\r\n');
    expect(ics).toContain('SUMMARY:Winter Break\r\n');
    expect(ics).toContain('Type: Holiday');

    expect(ics).toContain('DTSTART:20261120T090000\r\n');
    expect(ics).toContain('DTEND:20261122T170000\r\n');
    expect(ics).toContain('LOCATION:Main Hall\r\n');
    expect(ics).toContain('Type: Event');
  });

  it('treats all slots as weekly when enableWeekAB is false', () => {
    const sem = makeSemester();
    const subject = makeSubject({ id: 's1', name: 'Linear Algebra' });
    const slots: ScheduleSlot[] = [
      {
        id: 'slot-1',
        subjectId: 's1',
        semesterId: 'sem-1',
        dayOfWeek: 2,
        startTime: '10:00',
        endTime: '12:00',
        weekType: 'B',
      },
    ];

    const ics = exportToICS(sem, [subject], slots, [], { enableWeekAB: false });
    expect(ics).toContain('RRULE:FREQ=WEEKLY;INTERVAL=1;UNTIL=20261218T235959Z');
    expect(ics).not.toContain('INTERVAL=2');
    expect(ics).not.toContain('(Week A)');
    expect(ics).not.toContain('(Week B)');
    expect(ics).toContain('Schedule: Every week');
  });
});

describe('CSV export & JSON backup validation', () => {
  it('exports semester grades as escaped CSV', () => {
    const sem = makeSemester();
    const subject = makeSubject({
      id: 's1',
      name: 'Economics, Macro',
      shortCode: 'ECO',
      categories: [{ id: 'c1', name: 'Exams', weight: 100 }],
    });
    const grades = [
      makeGrade({
        id: 'g1',
        subjectId: 's1',
        categoryId: 'c1',
        title: 'Quiz "A"',
        value: 5.25,
        weight: 1,
        isWhatIf: true,
      }),
    ];
    const csv = exportGradesCSV(sem, [subject], grades);
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('Semester,Subject,Code');
    expect(lines[1]).toContain('"Economics, Macro"');
    expect(lines[1]).toContain('"Quiz ""A"""');
    expect(lines[1]).toContain('5.25');
    expect(lines[1]).toContain('What-If');
  });

  it('round-trips valid backup JSON and rejects malformed backups', () => {
    const state: AppDataState = {
      version: 1,
      activeSemesterId: 'sem-1',
      semesters: [makeSemester()],
      subjects: [makeSubject()],
      grades: [makeGrade()],
      scheduleSlots: [],
      tasks: [],
      studySessions: [],
      attendanceRecords: [],
      settings: {
        theme: 'system',
        timeFormat: '24h',
        defaultRounding: 'half',
        enableWeekAB: false,
        currentWeekType: 'A',
        timetableStartHour: 8,
        timetableEndHour: 18,
        pomodoroWorkMin: 25,
        pomodoroBreakMin: 5,
        showWeekendSaturday: false,
        notifications: {
          enabled: false,
          classReminders: true,
          classMinutesBefore: 15,
          taskReminders: true,
          examReminders: true,
          dailyReminderTime: '08:30',
          remindDayBefore: true,
        },
      },
    };

    const json = serializeBackupJSON(state);
    const parsed = validateAndParseBackupJSON(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.activeSemesterId).toBe('sem-1');
      expect(parsed.data.grades[0].value).toBe(5.0);
      expect(parsed.data.settings.enableWeekAB).toBe(false);
    }

    // Legacy backups missing enableWeekAB and attendanceRecords default cleanly
    const { enableWeekAB: _omitted, ...legacySettings } = state.settings;
    const { attendanceRecords: _omittedAtt, ...legacyRoot } = state;
    const legacyParsed = validateAndParseBackupJSON(
      JSON.stringify({ ...legacyRoot, settings: legacySettings }),
    );
    expect(legacyParsed.ok).toBe(true);
    if (legacyParsed.ok) {
      expect(legacyParsed.data.settings.enableWeekAB).toBe(false);
      expect(legacyParsed.data.attendanceRecords).toEqual([]);
    }

    // Explicit true is preserved
    const enabledParsed = validateAndParseBackupJSON(
      JSON.stringify({ ...state, settings: { ...state.settings, enableWeekAB: true } }),
    );
    expect(enabledParsed.ok).toBe(true);
    if (enabledParsed.ok) {
      expect(enabledParsed.data.settings.enableWeekAB).toBe(true);
    }

    expect(validateAndParseBackupJSON('{bad json').ok).toBe(false);
    expect(
      validateAndParseBackupJSON(JSON.stringify({ ...state, semesters: [] })).ok,
    ).toBe(false);
    expect(
      validateAndParseBackupJSON(
        JSON.stringify({ ...state, grades: [makeGrade({ value: 7.0 })] }),
      ).ok,
    ).toBe(false);
    expect(
      validateAndParseBackupJSON(
        JSON.stringify({
          ...state,
          settings: { ...state.settings, theme: 'neon' },
        }),
      ).ok,
    ).toBe(false);
  });
});

describe('calculateSubjectAttendance', () => {
  const makeRec = (status: AttendanceRecord['status'], idx: number): AttendanceRecord => ({
    id: `att-${idx}`,
    semesterId: 'sem-1',
    subjectId: 'subj-1',
    date: `2026-10-0${(idx % 9) + 1}`,
    status,
  });

  it('returns empty state when no counted records exist (even with excused)', () => {
    const res = calculateSubjectAttendance([makeRec('excused', 1)], 80);
    expect(res.rate).toBeNull();
    expect(res.status).toBe('none');
    expect(res.excused).toBe(1);
    expect(res.counted).toBe(0);
  });

  it('counts present and late as attended, excludes excused from rate, and computes spare absences', () => {
    // 7 present + 1 late = 8 attended; 2 absent => 8/10 = 80.0%
    const recs = [
      ...Array.from({ length: 7 }, (_, i) => makeRec('present', i)),
      makeRec('late', 7),
      makeRec('absent', 8),
      makeRec('absent', 9),
      makeRec('excused', 10),
    ];
    const res = calculateSubjectAttendance(recs, 80);
    expect(res.rate).toBe(80.0);
    expect(res.status).toBe('good');
    expect(res.excused).toBe(1);
    expect(res.remainingAbsencesAllowed).toBe(0);
    expect(res.classesNeededToRecover).toBe(0);
  });

  it('computes spare absences when above target and recovery classes when below target', () => {
    // 9/10 = 90% with 80% target -> can miss 1 more (9/11 = 81.8%)
    const good = calculateSubjectAttendance(
      [...Array.from({ length: 9 }, (_, i) => makeRec('present', i)), makeRec('absent', 9)],
      80,
    );
    expect(good.status).toBe('good');
    expect(good.remainingAbsencesAllowed).toBe(1);

    // 7/10 = 70% with 80% target -> at_risk, needs 5 consecutive present (12/15 = 80%)
    const risk = calculateSubjectAttendance(
      [...Array.from({ length: 7 }, (_, i) => makeRec('present', i)), ...Array.from({ length: 3 }, (_, i) => makeRec('absent', i + 7))],
      80,
    );
    expect(risk.status).toBe('at_risk');
    expect(risk.classesNeededToRecover).toBe(5);

    // 5/10 = 50% with 80% target -> below
    const below = calculateSubjectAttendance(
      [...Array.from({ length: 5 }, (_, i) => makeRec('present', i)), ...Array.from({ length: 5 }, (_, i) => makeRec('absent', i + 5))],
      80,
    );
    expect(below.status).toBe('below');
  });
});
