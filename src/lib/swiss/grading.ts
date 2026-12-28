import type { GradeEntry, Subject, SwissRoundingMode } from '../../types/models';

export const SWISS_MIN_GRADE = 1.0;
export const SWISS_MAX_GRADE = 6.0;
export const SWISS_DEFAULT_PASSING_GRADE = 4.0;
const EPS = 1e-9;

export type GradeStatus = 'pass' | 'borderline' | 'fail';
export type SubjectGradeStatus = GradeStatus | 'none';

export interface CategoryBreakdownItem {
  categoryId: string;
  name: string;
  weight: number;
  average: number | null;
  gradeCount: number;
}

export interface SubjectAverageResult {
  rawAverage: number | null;
  roundedAverage: number | null;
  gradeCount: number;
  whatIfCount: number;
  status: SubjectGradeStatus;
  categoryBreakdown: CategoryBreakdownItem[];
}

export interface NeededGradeResult {
  neededGrade: number;
  achievable: boolean;
  message: string;
}

/**
 * Clamp a grade value strictly into the Swiss 1.0–6.0 scale.
 */
function clampGrade(value: number): number {
  if (Number.isNaN(value)) return SWISS_MIN_GRADE;
  return Math.min(SWISS_MAX_GRADE, Math.max(SWISS_MIN_GRADE, value));
}

/**
 * Round a grade according to standard Swiss rounding modes, clamped to [1.0, 6.0].
 * Uses half-up rounding with a small epsilon (1e-9) to avoid IEEE 754 drift
 * (e.g. 4.25 -> 4.5, 4.75 -> 5.0 in 'half' mode).
 */
export function roundSwissGrade(value: number, mode: SwissRoundingMode): number {
  const clamped = clampGrade(value);
  let rounded: number;

  switch (mode) {
    case 'half':
      rounded = Math.floor(clamped * 2 + 0.5 + EPS) / 2;
      break;
    case 'quarter':
      rounded = Math.floor(clamped * 4 + 0.5 + EPS) / 4;
      break;
    case 'tenth':
      rounded = Math.floor(clamped * 10 + 0.5 + EPS) / 10;
      break;
    case 'exact':
      rounded = Math.floor(clamped * 100 + 0.5 + EPS) / 100;
      break;
  }

  return clampGrade(rounded);
}

/**
 * Format a numeric grade (or point value) to a fixed number of decimal places.
 */
export function formatGrade(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  return value.toFixed(decimals);
}

/**
 * Determine pass / borderline / fail status from a rounded grade.
 * - 'pass': >= passingGrade + 0.5 (default >= 4.5)
 * - 'borderline': >= passingGrade and < passingGrade + 0.5 (default 4.0–4.49)
 * - 'fail': < passingGrade (default < 4.0)
 */
export function getGradeStatus(
  roundedValue: number,
  passingGrade = SWISS_DEFAULT_PASSING_GRADE,
): GradeStatus {
  if (roundedValue + EPS >= passingGrade + 0.5) return 'pass';
  if (roundedValue + EPS >= passingGrade) return 'borderline';
  return 'fail';
}

/**
 * Human-readable English descriptor for a Swiss 1.0–6.0 grade.
 */
export function getGradeLabel(value: number): string {
  const clamped = clampGrade(value);
  if (clamped + EPS >= 5.5) return 'Excellent / Very Good';
  if (clamped + EPS >= 5.0) return 'Good';
  if (clamped + EPS >= 4.5) return 'Satisfactory';
  if (clamped + EPS >= 4.0) return 'Sufficient';
  if (clamped + EPS >= 3.0) return 'Insufficient';
  return 'Poor';
}

function weightedMean(grades: GradeEntry[]): number | null {
  let weightedSum = 0;
  let totalWeight = 0;

  for (const g of grades) {
    if (g.weight > 0 && Number.isFinite(g.value)) {
      weightedSum += g.value * g.weight;
      totalWeight += g.weight;
    }
  }

  if (totalWeight <= 0) return null;
  return weightedSum / totalWeight;
}

/**
 * Calculate a subject's raw and rounded average, category breakdown, and status.
 *
 * When the subject defines weighted categories and grades reference those category IDs
 * (with no uncategorized grades mixed in), computes the weighted average of populated
 * categories normalized across populated category weights. Otherwise falls back to
 * weighted individual grades.
 */
export function calculateSubjectAverage(
  subject: Subject,
  grades: GradeEntry[],
  semesterRounding: SwissRoundingMode,
  includeWhatIf = true,
  passingGrade = SWISS_DEFAULT_PASSING_GRADE,
): SubjectAverageResult {
  const roundingMode = subject.roundingOverride ?? semesterRounding;
  const subjectGrades = grades.filter((g) => g.subjectId === subject.id);
  const activeGrades = includeWhatIf
    ? subjectGrades
    : subjectGrades.filter((g) => !g.isWhatIf);
  const validGrades = activeGrades.filter((g) => g.weight > 0 && Number.isFinite(g.value));
  const whatIfCount = validGrades.filter((g) => g.isWhatIf === true).length;

  const validCategoryIds = new Set(subject.categories.map((c) => c.id));

  const categoryBreakdown: CategoryBreakdownItem[] = subject.categories.map((cat) => {
    const catGrades = validGrades.filter((g) => g.categoryId === cat.id);
    return {
      categoryId: cat.id,
      name: cat.name,
      weight: cat.weight,
      average: weightedMean(catGrades),
      gradeCount: catGrades.length,
    };
  });

  if (validGrades.length === 0) {
    return {
      rawAverage: null,
      roundedAverage: null,
      gradeCount: 0,
      whatIfCount: 0,
      status: 'none',
      categoryBreakdown,
    };
  }

  let rawAverage: number | null = null;

  const populatedCategories = categoryBreakdown.filter(
    (c) => c.average !== null && c.weight > 0,
  );
  const hasUncategorizedGrades = validGrades.some(
    (g) => !g.categoryId || !validCategoryIds.has(g.categoryId),
  );

  if (
    subject.categories.length > 0 &&
    populatedCategories.length > 0 &&
    !hasUncategorizedGrades
  ) {
    let catWeightedSum = 0;
    let catWeightTotal = 0;
    for (const c of populatedCategories) {
      catWeightedSum += (c.average as number) * c.weight;
      catWeightTotal += c.weight;
    }
    rawAverage = catWeightTotal > 0 ? catWeightedSum / catWeightTotal : null;
  } else {
    rawAverage = weightedMean(validGrades);
  }

  if (rawAverage === null) {
    return {
      rawAverage: null,
      roundedAverage: null,
      gradeCount: 0,
      whatIfCount: 0,
      status: 'none',
      categoryBreakdown,
    };
  }

  const roundedAverage = roundSwissGrade(rawAverage, roundingMode);
  const status = getGradeStatus(roundedAverage, passingGrade);

  return {
    rawAverage,
    roundedAverage,
    gradeCount: validGrades.length,
    whatIfCount,
    status,
    categoryBreakdown,
  };
}

/**
 * Solve for the exact grade needed (1.0–6.0) on the next exam to reach targetAverage.
 */
export function calculateNeededGrade(
  subject: Subject,
  grades: GradeEntry[],
  targetAverage: number,
  nextExamWeight: number,
  semesterRounding: SwissRoundingMode,
  categoryId?: string,
): NeededGradeResult {
  const safeTarget = clampGrade(targetAverage);
  const roundingMode = subject.roundingOverride ?? semesterRounding;

  if (!Number.isFinite(nextExamWeight) || nextExamWeight <= 0) {
    return {
      neededGrade: SWISS_MAX_GRADE,
      achievable: false,
      message: 'Next exam weight must be greater than 0.',
    };
  }

  const existingGrades = grades.filter(
    (g) =>
      g.subjectId === subject.id &&
      !g.isWhatIf &&
      g.weight > 0 &&
      Number.isFinite(g.value),
  );

  let exactNeeded: number;

  const targetCategory =
    categoryId && subject.categories.length > 0
      ? subject.categories.find((c) => c.id === categoryId && c.weight > 0)
      : undefined;

  const validCategoryIds = new Set(subject.categories.map((c) => c.id));
  const hasUncategorized = existingGrades.some(
    (g) => !g.categoryId || !validCategoryIds.has(g.categoryId),
  );

  if (targetCategory && !hasUncategorized) {
    let otherWeightedSum = 0;
    let otherWeightTotal = 0;

    for (const cat of subject.categories) {
      if (cat.id === targetCategory.id || cat.weight <= 0) continue;
      const catAvg = weightedMean(existingGrades.filter((g) => g.categoryId === cat.id));
      if (catAvg !== null) {
        otherWeightedSum += catAvg * cat.weight;
        otherWeightTotal += cat.weight;
      }
    }

    const neededCategoryAverage =
      (safeTarget * (otherWeightTotal + targetCategory.weight) - otherWeightedSum) /
      targetCategory.weight;

    const targetCatGrades = existingGrades.filter((g) => g.categoryId === targetCategory.id);
    const existingCatSum = targetCatGrades.reduce((sum, g) => sum + g.value * g.weight, 0);
    const existingCatWeight = targetCatGrades.reduce((sum, g) => sum + g.weight, 0);

    exactNeeded =
      (neededCategoryAverage * (existingCatWeight + nextExamWeight) - existingCatSum) /
      nextExamWeight;
  } else {
    const existingSum = existingGrades.reduce((sum, g) => sum + g.value * g.weight, 0);
    const existingWeight = existingGrades.reduce((sum, g) => sum + g.weight, 0);
    exactNeeded =
      (safeTarget * (existingWeight + nextExamWeight) - existingSum) / nextExamWeight;
  }

  const roundedNeeded = Math.round(exactNeeded * 100) / 100;

  if (exactNeeded <= SWISS_MIN_GRADE + EPS) {
    return {
      neededGrade: SWISS_MIN_GRADE,
      achievable: true,
      message: `Target of ${formatGrade(safeTarget)} is already secured — even a 1.00 keeps your average at or above it.`,
    };
  }

  if (exactNeeded > SWISS_MAX_GRADE + EPS) {
    return {
      neededGrade: roundedNeeded,
      achievable: false,
      message: `Target of ${formatGrade(safeTarget)} is not achievable on a single exam (you would need ${formatGrade(exactNeeded)}, above 6.00).`,
    };
  }

  const clampedNeeded = clampGrade(roundedNeeded);
  const roundedHint =
    roundingMode !== 'exact'
      ? ` (rounds to ${formatGrade(roundSwissGrade(clampedNeeded, roundingMode))})`
      : '';

  return {
    neededGrade: clampedNeeded,
    achievable: true,
    message: `You need at least ${formatGrade(clampedNeeded)}${roundedHint} on your next exam to reach an average of ${formatGrade(safeTarget)}.`,
  };
}
