import type { GradeEntry, Semester, Subject } from '../../types/models';
import {
  calculateSubjectAverage,
  formatGrade,
  roundSwissGrade,
  type SubjectAverageResult,
} from './grading';

const EPS = 1e-9;

function roundClean(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export interface SubjectCompensationResult {
  subject: Subject;
  average: SubjectAverageResult;
  deficit: number;
  surplus: number;
  isInsufficient: boolean;
}

export type PromotionStatus = 'promoted' | 'at_risk' | 'failing' | 'no_grades';

export interface SemesterSummaryResult {
  overallAverage: number | null;
  overallRounded: number | null;
  ectsAttempted: number;
  ectsEarned: number;
  manualEcts: number;
  subjectResults: SubjectCompensationResult[];
  deficitPoints: number;
  surplusPoints: number;
  requiredSurplus: number;
  insufficientCount: number;
  compensationSatisfied: boolean;
  isPromoted: boolean;
  status: PromotionStatus;
  reasons: string[];
}

/**
 * Evaluate Swiss semester promotion and double compensation rules.
 */
export function calculateSemesterSummary(
  semester: Semester,
  subjects: Subject[],
  grades: GradeEntry[],
  includeWhatIf = true,
): SemesterSummaryResult {
  const rules = semester.promotionRules;
  const semesterSubjects = subjects.filter((s) => s.semesterId === semester.id);

  const subjectResults: SubjectCompensationResult[] = semesterSubjects.map((subject) => {
    const average = calculateSubjectAverage(
      subject,
      grades,
      semester.roundingMode,
      includeWhatIf,
      rules.passingGrade,
    );

    if (average.roundedAverage === null) {
      return {
        subject,
        average,
        deficit: 0,
        surplus: 0,
        isInsufficient: false,
      };
    }

    const diff = average.roundedAverage - rules.passingGrade;
    const isInsufficient = diff < -EPS;
    const deficit = isInsufficient ? roundClean(rules.passingGrade - average.roundedAverage) : 0;
    const surplus = diff > EPS ? roundClean(diff) : 0;

    return {
      subject,
      average,
      deficit,
      surplus,
      isInsufficient,
    };
  });

  const gradedResults = subjectResults.filter((r) => r.average.roundedAverage !== null);
  const manualEcts =
    typeof semester.manualEcts === 'number' &&
    Number.isFinite(semester.manualEcts) &&
    semester.manualEcts > 0
      ? roundClean(semester.manualEcts)
      : 0;
  const ectsAttempted = roundClean(
    semesterSubjects.reduce((sum, s) => sum + (s.ects > 0 ? s.ects : 0), 0) + manualEcts,
  );
  const ectsEarned = roundClean(
    gradedResults.reduce((sum, r) => {
      const rounded = r.average.roundedAverage as number;
      return rounded + EPS >= rules.passingGrade && r.subject.ects > 0
        ? sum + r.subject.ects
        : sum;
    }, 0) + manualEcts,
  );

  if (gradedResults.length === 0) {
    return {
      overallAverage: null,
      overallRounded: null,
      ectsAttempted,
      ectsEarned: manualEcts,
      manualEcts,
      subjectResults,
      deficitPoints: 0,
      surplusPoints: 0,
      requiredSurplus: 0,
      insufficientCount: 0,
      compensationSatisfied: true,
      isPromoted: false,
      status: 'no_grades',
      reasons: ['No grades recorded for this semester yet.'],
    };
  }

  let weightedSum = 0;
  let totalWeight = 0;
  for (const r of gradedResults) {
    const weight = rules.useEctsWeighting ? r.subject.ects : r.subject.coefficient;
    if (weight > 0) {
      weightedSum += (r.average.roundedAverage as number) * weight;
      totalWeight += weight;
    }
  }

  // Fallback to equal weighting if every graded subject has 0 ECTS/coefficient
  const overallAverage =
    totalWeight > 0
      ? roundClean(weightedSum / totalWeight)
      : roundClean(
          gradedResults.reduce((sum, r) => sum + (r.average.roundedAverage as number), 0) /
            gradedResults.length,
        );
  const overallRounded = roundSwissGrade(overallAverage, semester.roundingMode);

  const deficitPoints = roundClean(
    gradedResults.reduce((sum, r) => sum + r.deficit, 0),
  );
  const surplusPoints = roundClean(
    gradedResults.reduce((sum, r) => sum + r.surplus, 0),
  );
  const requiredSurplus = roundClean(
    rules.useDoubleCompensation ? 2 * deficitPoints : deficitPoints,
  );
  const insufficientCount = gradedResults.filter((r) => r.isInsufficient).length;
  const compensationSatisfied =
    !rules.useDoubleCompensation || surplusPoints + EPS >= 2 * deficitPoints;

  const avgPassed = overallAverage + EPS >= rules.minOverallAverage;
  const countPassed = insufficientCount <= rules.maxInsufficientGrades;
  const isPromoted = avgPassed && countPassed && compensationSatisfied;

  const reasons: string[] = [];

  if (!avgPassed) {
    reasons.push(
      `Overall average (${formatGrade(overallAverage)}) is below the required minimum (${formatGrade(rules.minOverallAverage)}).`,
    );
  }
  if (!countPassed) {
    reasons.push(
      `Too many insufficient grades: ${insufficientCount} (maximum allowed: ${rules.maxInsufficientGrades}).`,
    );
  }
  if (!compensationSatisfied) {
    reasons.push(
      `Double compensation not met: ${formatGrade(surplusPoints)} surplus points available, but ${formatGrade(requiredSurplus)} required (2× deficit of ${formatGrade(deficitPoints)}).`,
    );
  }

  let status: PromotionStatus;
  if (!isPromoted) {
    status = 'failing';
  } else if (insufficientCount > 0 || overallAverage < rules.minOverallAverage + 0.2) {
    status = 'at_risk';
    if (insufficientCount > 0) {
      reasons.push(
        `Compensating ${insufficientCount} insufficient grade${insufficientCount === 1 ? '' : 's'} with ${formatGrade(surplusPoints)} surplus points (required: ${formatGrade(requiredSurplus)}).`,
      );
    }
    if (overallAverage < rules.minOverallAverage + 0.2) {
      reasons.push(
        `Overall average (${formatGrade(overallAverage)}) is close to the minimum requirement (${formatGrade(rules.minOverallAverage)}).`,
      );
    }
  } else {
    status = 'promoted';
    reasons.push(
      `All promotion requirements met with an overall average of ${formatGrade(overallAverage)} and no insufficient grades.`,
    );
  }

  return {
    overallAverage,
    overallRounded,
    ectsAttempted,
    ectsEarned,
    manualEcts,
    subjectResults,
    deficitPoints,
    surplusPoints,
    requiredSurplus,
    insufficientCount,
    compensationSatisfied,
    isPromoted,
    status,
    reasons,
  };
}
