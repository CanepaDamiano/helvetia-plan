import type {
  AppDataState,
  GradeEntry,
  Semester,
  Subject,
  SwissRoundingMode,
} from '../../types/models';
import { normalizeNotificationSettings, normalizeTimeFormat } from '../../data/initialState';
import { formatGrade } from './grading';

const VALID_ROUNDING_MODES = new Set<SwissRoundingMode>([
  'half',
  'quarter',
  'tenth',
  'exact',
]);
const VALID_THEMES = new Set(['light', 'dark', 'system']);
const VALID_WEEK_TYPES = new Set(['A', 'B']);

function escapeCSV(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Export all grades for a given semester as an RFC 4180 CSV report.
 */
export function exportGradesCSV(
  semester: Semester,
  subjects: Subject[],
  grades: GradeEntry[],
): string {
  const semesterSubjects = subjects.filter((s) => s.semesterId === semester.id);
  const subjectById = new Map<string, Subject>();
  for (const s of semesterSubjects) {
    subjectById.set(s.id, s);
  }

  const header = [
    'Semester',
    'Subject',
    'Code',
    'Category',
    'Title',
    'Date',
    'Grade',
    'Weight',
    'Type',
    'Points Earned',
    'Points Max',
    'Notes',
  ];

  const rows: string[] = [header.map(escapeCSV).join(',')];

  const semesterGrades = grades
    .filter((g) => subjectById.has(g.subjectId))
    .sort((a, b) => {
      const subA = subjectById.get(a.subjectId)?.name ?? '';
      const subB = subjectById.get(b.subjectId)?.name ?? '';
      if (subA !== subB) return subA.localeCompare(subB);
      return a.date.localeCompare(b.date);
    });

  for (const grade of semesterGrades) {
    const subject = subjectById.get(grade.subjectId)!;
    const categoryName = grade.categoryId
      ? subject.categories.find((c) => c.id === grade.categoryId)?.name ?? ''
      : '';

    rows.push(
      [
        semester.name,
        subject.name,
        subject.shortCode,
        categoryName,
        grade.title,
        grade.date,
        formatGrade(grade.value, 2),
        grade.weight,
        grade.isWhatIf ? 'What-If' : 'Official',
        grade.pointsEarned ?? '',
        grade.pointsMax ?? '',
        grade.notes ?? '',
      ]
        .map(escapeCSV)
        .join(','),
    );
  }

  return `${rows.join('\r\n')}\r\n`;
}

/**
 * Serialize the full application state as pretty-printed JSON.
 */
export function serializeBackupJSON(state: AppDataState): string {
  return JSON.stringify(state, null, 2);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRoundingMode(value: unknown): value is SwissRoundingMode {
  return typeof value === 'string' && VALID_ROUNDING_MODES.has(value as SwissRoundingMode);
}

/**
 * Validate and parse a JSON backup string into a strongly-typed AppDataState.
 */
export function validateAndParseBackupJSON(
  jsonString: string,
): { ok: true; data: AppDataState } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    return { ok: false, error: 'Invalid JSON file: could not parse syntax.' };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: 'Invalid backup: root value must be a JSON object.' };
  }

  if (typeof parsed.version !== 'number' || !Number.isFinite(parsed.version)) {
    return { ok: false, error: 'Invalid backup: missing or invalid version number.' };
  }

  if (typeof parsed.activeSemesterId !== 'string') {
    return { ok: false, error: 'Invalid backup: missing activeSemesterId.' };
  }

  const arrayFields = [
    'semesters',
    'subjects',
    'grades',
    'scheduleSlots',
    'tasks',
    'studySessions',
  ] as const;

  for (const field of arrayFields) {
    if (!Array.isArray(parsed[field])) {
      return { ok: false, error: `Invalid backup: "${field}" must be an array.` };
    }
  }

  const semesters = parsed.semesters as unknown[];
  if (semesters.length === 0) {
    return { ok: false, error: 'Invalid backup: at least one semester is required.' };
  }

  for (let i = 0; i < semesters.length; i++) {
    const sem = semesters[i];
    if (!isRecord(sem)) {
      return { ok: false, error: `Invalid backup: semester at index ${i} is not an object.` };
    }
    if (
      typeof sem.id !== 'string' ||
      typeof sem.name !== 'string' ||
      typeof sem.startDate !== 'string' ||
      typeof sem.endDate !== 'string' ||
      !isRoundingMode(sem.roundingMode) ||
      !isRecord(sem.promotionRules)
    ) {
      return {
        ok: false,
        error: `Invalid backup: semester "${String(sem.name ?? i)}" is missing required fields or has an invalid rounding mode.`,
      };
    }
  }

  const subjects = parsed.subjects as unknown[];
  for (let i = 0; i < subjects.length; i++) {
    const sub = subjects[i];
    if (
      !isRecord(sub) ||
      typeof sub.id !== 'string' ||
      typeof sub.semesterId !== 'string' ||
      typeof sub.name !== 'string'
    ) {
      return {
        ok: false,
        error: `Invalid backup: subject at index ${i} is missing required fields.`,
      };
    }
  }

  const grades = parsed.grades as unknown[];
  for (let i = 0; i < grades.length; i++) {
    const g = grades[i];
    if (
      !isRecord(g) ||
      typeof g.id !== 'string' ||
      typeof g.subjectId !== 'string' ||
      typeof g.value !== 'number' ||
      !Number.isFinite(g.value) ||
      g.value < 1 ||
      g.value > 6 ||
      typeof g.weight !== 'number' ||
      !Number.isFinite(g.weight)
    ) {
      return {
        ok: false,
        error: `Invalid backup: grade at index ${i} must have a numeric value between 1.0 and 6.0 and a numeric weight.`,
      };
    }
  }

  if (!isRecord(parsed.settings)) {
    return { ok: false, error: 'Invalid backup: missing settings object.' };
  }

  const settings = parsed.settings;
  if (
    typeof settings.theme !== 'string' ||
    !VALID_THEMES.has(settings.theme) ||
    !isRoundingMode(settings.defaultRounding) ||
    typeof settings.currentWeekType !== 'string' ||
    !VALID_WEEK_TYPES.has(settings.currentWeekType)
  ) {
    return {
      ok: false,
      error: 'Invalid backup: settings contain invalid theme, rounding mode, or week type.',
    };
  }

  return {
    ok: true,
    data: {
      ...(parsed as unknown as AppDataState),
      attendanceRecords: Array.isArray(parsed.attendanceRecords)
        ? (parsed.attendanceRecords as AppDataState['attendanceRecords'])
        : [],
      settings: {
        ...(settings as unknown as AppDataState['settings']),
        timeFormat: normalizeTimeFormat(settings.timeFormat),
        enableWeekAB:
          typeof settings.enableWeekAB === 'boolean' ? settings.enableWeekAB : false,
        notifications: normalizeNotificationSettings(settings.notifications),
      },
    },
  };
}
