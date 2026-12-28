import type { SwissRoundingMode } from '../../types/models';
import { roundSwissGrade, SWISS_DEFAULT_PASSING_GRADE, SWISS_MAX_GRADE, SWISS_MIN_GRADE } from './grading';

const EPS = 1e-9;

export type ExamCurveMode = 'linear' | 'piecewise';

export interface ExamGradeResult {
  rawGrade: number;
  roundedGrade: number;
  percentage: number;
  passed: boolean;
}

export interface GradeScaleRow extends ExamGradeResult {
  points: number;
}

/**
 * Convert exam points earned into a Swiss 1.0–6.0 grade.
 * - 'linear': 1 + 5 * (earned / max)
 * - 'piecewise': [0, passPts] -> [1.0, 4.0] linearly, [passPts, max] -> [4.0, 6.0] linearly
 */
export function calculateExamGradeFromPoints(
  earned: number,
  max: number,
  mode: ExamCurveMode,
  passThresholdPercent = 60,
  rounding: SwissRoundingMode = 'half',
): ExamGradeResult {
  if (!Number.isFinite(max) || max <= 0) {
    return {
      rawGrade: SWISS_MIN_GRADE,
      roundedGrade: SWISS_MIN_GRADE,
      percentage: 0,
      passed: false,
    };
  }

  const safeEarned = Math.min(max, Math.max(0, Number.isFinite(earned) ? earned : 0));
  const percentage = Math.round((safeEarned / max) * 1000) / 10;

  let raw: number;
  if (mode === 'linear') {
    raw = SWISS_MIN_GRADE + 5 * (safeEarned / max);
  } else {
    const safeThreshold = Math.min(99, Math.max(1, passThresholdPercent));
    const passPoints = max * (safeThreshold / 100);
    if (safeEarned <= passPoints) {
      raw = SWISS_MIN_GRADE + 3 * (safeEarned / passPoints);
    } else {
      raw =
        SWISS_DEFAULT_PASSING_GRADE +
        2 * ((safeEarned - passPoints) / (max - passPoints));
    }
  }

  const rawGrade = Math.min(
    SWISS_MAX_GRADE,
    Math.max(SWISS_MIN_GRADE, Math.round(raw * 10000) / 10000),
  );
  const roundedGrade = roundSwissGrade(rawGrade, rounding);

  return {
    rawGrade,
    roundedGrade,
    percentage,
    passed: roundedGrade + EPS >= SWISS_DEFAULT_PASSING_GRADE,
  };
}

/**
 * Generate a complete exam grade scale table from 0 to maxPoints.
 */
export function generateGradeScaleTable(
  maxPoints: number,
  mode: ExamCurveMode,
  passThresholdPercent = 60,
  rounding: SwissRoundingMode = 'half',
  step?: number,
): GradeScaleRow[] {
  if (!Number.isFinite(maxPoints) || maxPoints <= 0) {
    return [];
  }

  const defaultStep =
    maxPoints <= 20 ? 0.5 : maxPoints <= 50 ? 1 : maxPoints <= 100 ? 2 : 5;
  const safeStep = step && Number.isFinite(step) && step > 0 ? step : defaultStep;

  const rows: GradeScaleRow[] = [];
  for (let p = 0; p <= maxPoints + EPS; p += safeStep) {
    const points = Math.min(maxPoints, Math.round(p * 1000) / 1000);
    const result = calculateExamGradeFromPoints(
      points,
      maxPoints,
      mode,
      passThresholdPercent,
      rounding,
    );
    rows.push({ points, ...result });
  }

  const last = rows[rows.length - 1];
  if (!last || Math.abs(last.points - maxPoints) > EPS) {
    const result = calculateExamGradeFromPoints(
      maxPoints,
      maxPoints,
      mode,
      passThresholdPercent,
      rounding,
    );
    rows.push({ points: maxPoints, ...result });
  }

  return rows;
}
