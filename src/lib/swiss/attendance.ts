import type { AttendanceRecord } from '../../types/models';

export type AttendanceHealth = 'none' | 'good' | 'at_risk' | 'below';

export interface SubjectAttendanceSummary {
  present: number;
  late: number;
  absent: number;
  excused: number;
  attended: number;
  counted: number;
  total: number;
  rate: number | null;
  targetPercent: number;
  status: AttendanceHealth;
  remainingAbsencesAllowed: number;
  classesNeededToRecover: number;
}

/**
 * Compute attendance stats for a subject (or overall semester).
 * - `present` and `late` count as attended.
 * - `absent` counts against the attendance rate.
 * - `excused` is tracked separately and excluded from the denominator.
 */
export function calculateSubjectAttendance(
  records: AttendanceRecord[],
  minAttendancePercent = 80,
): SubjectAttendanceSummary {
  const target = Math.min(100, Math.max(0, Number.isFinite(minAttendancePercent) ? minAttendancePercent : 80));

  let present = 0;
  let late = 0;
  let absent = 0;
  let excused = 0;

  for (const rec of records) {
    switch (rec.status) {
      case 'present':
        present += 1;
        break;
      case 'late':
        late += 1;
        break;
      case 'absent':
        absent += 1;
        break;
      case 'excused':
        excused += 1;
        break;
    }
  }

  const attended = present + late;
  const counted = present + late + absent;
  const total = counted + excused;

  if (counted === 0) {
    return {
      present,
      late,
      absent,
      excused,
      attended,
      counted,
      total,
      rate: null,
      targetPercent: target,
      status: 'none',
      remainingAbsencesAllowed: 0,
      classesNeededToRecover: 0,
    };
  }

  const rawRate = (attended / counted) * 100;
  const rate = Math.round(rawRate * 10) / 10;

  let status: AttendanceHealth = 'good';
  if (rawRate + 1e-9 < target - 10) {
    status = 'below';
  } else if (rawRate + 1e-9 < target) {
    status = 'at_risk';
  }

  let remainingAbsencesAllowed = 0;
  let classesNeededToRecover = 0;
  const targetRatio = target / 100;

  if (targetRatio > 0 && rawRate + 1e-9 >= target) {
    remainingAbsencesAllowed = Math.max(
      0,
      Math.floor(attended / targetRatio - counted + 1e-9),
    );
  } else if (rawRate + 1e-9 < target) {
    if (targetRatio >= 1) {
      classesNeededToRecover = 0;
    } else {
      classesNeededToRecover = Math.max(
        1,
        Math.ceil((targetRatio * counted - attended - 1e-9) / (1 - targetRatio)),
      );
    }
  }

  return {
    present,
    late,
    absent,
    excused,
    attended,
    counted,
    total,
    rate,
    targetPercent: target,
    status,
    remainingAbsencesAllowed,
    classesNeededToRecover,
  };
}
