export {
  SWISS_MIN_GRADE,
  SWISS_MAX_GRADE,
  SWISS_DEFAULT_PASSING_GRADE,
  roundSwissGrade,
  formatGrade,
  getGradeStatus,
  getGradeLabel,
  calculateSubjectAverage,
  calculateNeededGrade,
  type GradeStatus,
  type SubjectGradeStatus,
  type CategoryBreakdownItem,
  type SubjectAverageResult,
  type NeededGradeResult,
} from './grading';

export {
  calculateSemesterSummary,
  type SubjectCompensationResult,
  type PromotionStatus,
  type SemesterSummaryResult,
} from './compensation';

export {
  calculateExamGradeFromPoints,
  generateGradeScaleTable,
  type ExamCurveMode,
  type ExamGradeResult,
  type GradeScaleRow,
} from './calculator';

export { exportToICS } from './icsExport';

export {
  exportGradesCSV,
  serializeBackupJSON,
  validateAndParseBackupJSON,
} from './jsonBackup';

export {
  calculateSubjectAttendance,
  type AttendanceHealth,
  type SubjectAttendanceSummary,
} from './attendance';
