export type SwissRoundingMode = 'half' | 'quarter' | 'tenth' | 'exact';

export type TimeFormat = '12h' | '24h';

export type WeekType = 'both' | 'A' | 'B';

export type RouteId =
  | 'dashboard'
  | 'timetable'
  | 'tasks'
  | 'subjects'
  | 'grades'
  | 'attendance'
  | 'focus'
  | 'analytics'
  | 'calculator'
  | 'settings';

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';

export interface AttendanceRecord {
  id: string;
  semesterId: string;
  subjectId: string;
  scheduleSlotId?: string;
  date: string;
  status: AttendanceStatus;
  notes?: string;
}

export interface PromotionRules {
  passingGrade: number;
  useDoubleCompensation: boolean;
  maxInsufficientGrades: number;
  minOverallAverage: number;
  useEctsWeighting: boolean;
}

export interface Semester {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  roundingMode: SwissRoundingMode;
  promotionRules: PromotionRules;
  manualEcts?: number;
}

export interface GradeCategory {
  id: string;
  name: string;
  weight: number;
}

export interface Subject {
  id: string;
  semesterId: string;
  name: string;
  shortCode: string;
  color: string;
  teacher: string;
  room: string;
  ects: number;
  coefficient: number;
  roundingOverride?: SwissRoundingMode;
  categories: GradeCategory[];
  notes: string;
  targetGrade?: number;
  minAttendancePercent?: number;
}

export interface GradeEntry {
  id: string;
  subjectId: string;
  categoryId?: string;
  title: string;
  value: number;
  weight: number;
  date: string;
  isWhatIf?: boolean;
  pointsEarned?: number;
  pointsMax?: number;
  notes?: string;
}

export interface ScheduleSlot {
  id: string;
  subjectId: string;
  semesterId: string;
  dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6;
  startTime: string;
  endTime: string;
  room?: string;
  weekType: WeekType;
}

export interface SubTask {
  id: string;
  title: string;
  completed: boolean;
}

export interface TaskItem {
  id: string;
  semesterId: string;
  subjectId?: string;
  title: string;
  description: string;
  type: 'homework' | 'exam' | 'project' | 'reading' | 'event' | 'holiday';
  status: 'todo' | 'in_progress' | 'done';
  priority: 'low' | 'medium' | 'high';
  dueDate: string;
  endDate?: string;
  dueTime?: string;
  dueEndTime?: string;
  room?: string;
  estimatedMinutes?: number;
  subtasks: SubTask[];
  reminderMinutesBefore?: number;
}

export interface StudySession {
  id: string;
  subjectId?: string;
  taskId?: string;
  startedAt: string;
  durationMinutes: number;
  mode: 'pomodoro' | 'custom';
  notes?: string;
}

export interface NotificationSettings {
  enabled: boolean;
  classReminders: boolean;
  classMinutesBefore: number;
  taskReminders: boolean;
  examReminders: boolean;
  dailyReminderTime: string;
  remindDayBefore: boolean;
}

export interface AppSettings {
  theme: 'light' | 'dark' | 'system';
  timeFormat: TimeFormat;
  defaultRounding: SwissRoundingMode;
  enableWeekAB: boolean;
  currentWeekType: 'A' | 'B';
  timetableStartHour: number;
  timetableEndHour: number;
  pomodoroWorkMin: number;
  pomodoroBreakMin: number;
  showWeekendSaturday: boolean;
  notifications: NotificationSettings;
}

export interface AppDataState {
  version: number;
  activeSemesterId: string;
  semesters: Semester[];
  subjects: Subject[];
  grades: GradeEntry[];
  scheduleSlots: ScheduleSlot[];
  tasks: TaskItem[];
  studySessions: StudySession[];
  attendanceRecords: AttendanceRecord[];
  settings: AppSettings;
}
