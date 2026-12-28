import { create } from 'zustand';
import type {
  AppDataState,
  AppSettings,
  AttendanceRecord,
  AttendanceStatus,
  GradeEntry,
  ScheduleSlot,
  Semester,
  StudySession,
  Subject,
  TaskItem,
} from '../types/models';
import { createInitialState, normalizeNotificationSettings, normalizeTimeFormat } from '../data/initialState';
import { CURRENT_DATA_VERSION, loadAppState, saveAppState } from './storage';

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

function extractDataState(state: AppDataState): AppDataState {
  return {
    version: state.version,
    activeSemesterId: state.activeSemesterId,
    semesters: state.semesters,
    subjects: state.subjects,
    grades: state.grades,
    scheduleSlots: state.scheduleSlots,
    tasks: state.tasks,
    studySessions: state.studySessions,
    attendanceRecords: state.attendanceRecords,
    settings: state.settings,
  };
}

function loadInitialData(): AppDataState {
  const stored = loadAppState();
  if (stored && stored.semesters.length > 0) {
    const activeExists = stored.semesters.some((s) => s.id === stored.activeSemesterId);
    return {
      ...stored,
      activeSemesterId: activeExists ? stored.activeSemesterId : stored.semesters[0].id,
      attendanceRecords: Array.isArray(stored.attendanceRecords) ? stored.attendanceRecords : [],
      settings: {
        ...stored.settings,
        timeFormat: normalizeTimeFormat(stored.settings.timeFormat),
        enableWeekAB:
          typeof stored.settings.enableWeekAB === 'boolean'
            ? stored.settings.enableWeekAB
            : false,
        notifications: normalizeNotificationSettings(stored.settings.notifications),
      },
    };
  }
  const initial = createInitialState();
  saveAppState(initial);
  return initial;
}

export interface AppStore extends AppDataState {
  // Semester actions
  setActiveSemesterId: (semesterId: string) => void;
  addSemester: (semester: Omit<Semester, 'id'> & { id?: string }) => Semester;
  updateSemester: (id: string, patch: Partial<Omit<Semester, 'id'>>) => void;
  deleteSemester: (id: string) => void;

  // Subject actions
  addSubject: (subject: Omit<Subject, 'id'> & { id?: string }) => Subject;
  updateSubject: (id: string, patch: Partial<Omit<Subject, 'id'>>) => void;
  deleteSubject: (id: string) => void;

  // Grade actions
  addGrade: (grade: Omit<GradeEntry, 'id'> & { id?: string }) => GradeEntry;
  updateGrade: (id: string, patch: Partial<Omit<GradeEntry, 'id'>>) => void;
  deleteGrade: (id: string) => void;

  // Schedule slot actions
  addScheduleSlot: (slot: Omit<ScheduleSlot, 'id'> & { id?: string }) => ScheduleSlot;
  updateScheduleSlot: (id: string, patch: Partial<Omit<ScheduleSlot, 'id'>>) => void;
  deleteScheduleSlot: (id: string) => void;

  // Task actions
  addTask: (task: Omit<TaskItem, 'id'> & { id?: string }) => TaskItem;
  updateTask: (id: string, patch: Partial<Omit<TaskItem, 'id'>>) => void;
  deleteTask: (id: string) => void;
  toggleSubtask: (taskId: string, subtaskId: string) => void;

  // Study session actions
  addStudySession: (session: Omit<StudySession, 'id'> & { id?: string }) => StudySession;
  updateStudySession: (id: string, patch: Partial<Omit<StudySession, 'id'>>) => void;
  deleteStudySession: (id: string) => void;

  // Attendance actions
  addAttendanceRecord: (record: Omit<AttendanceRecord, 'id'> & { id?: string }) => AttendanceRecord;
  updateAttendanceRecord: (id: string, patch: Partial<Omit<AttendanceRecord, 'id'>>) => void;
  deleteAttendanceRecord: (id: string) => void;
  upsertSlotAttendance: (
    semesterId: string,
    subjectId: string,
    scheduleSlotId: string,
    date: string,
    status: AttendanceStatus | null,
  ) => void;

  // Settings & persistence actions
  updateSettings: (patch: Partial<AppSettings>) => void;
  importState: (data: AppDataState) => void;
  exportState: () => AppDataState;
  clearAllData: () => void;
}

const initialData = loadInitialData();

export const useAppStore = create<AppStore>((set, get) => ({
  ...initialData,

  setActiveSemesterId: (semesterId) => {
    set((state) => {
      if (!state.semesters.some((s) => s.id === semesterId)) return state;
      return {
        activeSemesterId: semesterId,
        semesters: state.semesters.map((s) => ({
          ...s,
          isActive: s.id === semesterId,
        })),
      };
    });
  },

  addSemester: (semester) => {
    const newSemester: Semester = {
      ...semester,
      id: semester.id ?? generateId('sem'),
    };
    set((state) => {
      const shouldActivate = newSemester.isActive || state.semesters.length === 0;
      const semesters = shouldActivate
        ? [...state.semesters.map((s) => ({ ...s, isActive: false })), { ...newSemester, isActive: true }]
        : [...state.semesters, newSemester];
      return {
        semesters,
        activeSemesterId: shouldActivate ? newSemester.id : state.activeSemesterId,
      };
    });
    return newSemester;
  },

  updateSemester: (id, patch) => {
    set((state) => {
      const semesters = state.semesters.map((s) => {
        if (s.id === id) {
          return {
            ...s,
            ...patch,
            promotionRules: patch.promotionRules
              ? { ...s.promotionRules, ...patch.promotionRules }
              : s.promotionRules,
          };
        }
        return patch.isActive ? { ...s, isActive: false } : s;
      });
      return {
        semesters,
        activeSemesterId: patch.isActive ? id : state.activeSemesterId,
      };
    });
  },

  deleteSemester: (id) => {
    set((state) => {
      if (state.semesters.length <= 1) return state;
      const remainingSemesters = state.semesters.filter((s) => s.id !== id);
      const removedSubjectIds = new Set(
        state.subjects.filter((subj) => subj.semesterId === id).map((subj) => subj.id)
      );
      const remainingSubjects = state.subjects.filter((subj) => subj.semesterId !== id);
      const remainingGrades = state.grades.filter((g) => !removedSubjectIds.has(g.subjectId));
      const remainingSlots = state.scheduleSlots.filter(
        (slot) => slot.semesterId !== id && !removedSubjectIds.has(slot.subjectId)
      );
      const remainingTasks = state.tasks.filter((t) => t.semesterId !== id);
      const remainingAttendance = state.attendanceRecords.filter((a) => a.semesterId !== id);
      const nextActiveId =
        state.activeSemesterId === id ? remainingSemesters[0].id : state.activeSemesterId;
      return {
        activeSemesterId: nextActiveId,
        semesters: remainingSemesters.map((s) => ({
          ...s,
          isActive: s.id === nextActiveId,
        })),
        subjects: remainingSubjects,
        grades: remainingGrades,
        scheduleSlots: remainingSlots,
        tasks: remainingTasks,
        attendanceRecords: remainingAttendance,
      };
    });
  },

  addSubject: (subject) => {
    const newSubject: Subject = {
      ...subject,
      id: subject.id ?? generateId('subj'),
    };
    set((state) => ({
      subjects: [...state.subjects, newSubject],
    }));
    return newSubject;
  },

  updateSubject: (id, patch) => {
    set((state) => ({
      subjects: state.subjects.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  },

  deleteSubject: (id) => {
    set((state) => ({
      subjects: state.subjects.filter((s) => s.id !== id),
      grades: state.grades.filter((g) => g.subjectId !== id),
      scheduleSlots: state.scheduleSlots.filter((slot) => slot.subjectId !== id),
      tasks: state.tasks.map((t) => (t.subjectId === id ? { ...t, subjectId: undefined } : t)),
      studySessions: state.studySessions.map((ss) =>
        ss.subjectId === id ? { ...ss, subjectId: undefined } : ss
      ),
      attendanceRecords: state.attendanceRecords.filter((a) => a.subjectId !== id),
    }));
  },

  addGrade: (grade) => {
    const newGrade: GradeEntry = {
      ...grade,
      id: grade.id ?? generateId('grd'),
    };
    set((state) => ({
      grades: [...state.grades, newGrade],
    }));
    return newGrade;
  },

  updateGrade: (id, patch) => {
    set((state) => ({
      grades: state.grades.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    }));
  },

  deleteGrade: (id) => {
    set((state) => ({
      grades: state.grades.filter((g) => g.id !== id),
    }));
  },

  addScheduleSlot: (slot) => {
    const newSlot: ScheduleSlot = {
      ...slot,
      id: slot.id ?? generateId('slot'),
    };
    set((state) => ({
      scheduleSlots: [...state.scheduleSlots, newSlot],
    }));
    return newSlot;
  },

  updateScheduleSlot: (id, patch) => {
    set((state) => ({
      scheduleSlots: state.scheduleSlots.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  },

  deleteScheduleSlot: (id) => {
    set((state) => ({
      scheduleSlots: state.scheduleSlots.filter((s) => s.id !== id),
    }));
  },

  addTask: (task) => {
    const newTask: TaskItem = {
      ...task,
      id: task.id ?? generateId('tsk'),
    };
    set((state) => ({
      tasks: [...state.tasks, newTask],
    }));
    return newTask;
  },

  updateTask: (id, patch) => {
    set((state) => ({
      tasks: state.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  },

  deleteTask: (id) => {
    set((state) => ({
      tasks: state.tasks.filter((t) => t.id !== id),
      studySessions: state.studySessions.map((ss) =>
        ss.taskId === id ? { ...ss, taskId: undefined } : ss
      ),
    }));
  },

  toggleSubtask: (taskId, subtaskId) => {
    set((state) => ({
      tasks: state.tasks.map((task) => {
        if (task.id !== taskId) return task;
        return {
          ...task,
          subtasks: task.subtasks.map((st) =>
            st.id === subtaskId ? { ...st, completed: !st.completed } : st
          ),
        };
      }),
    }));
  },

  addStudySession: (session) => {
    const newSession: StudySession = {
      ...session,
      id: session.id ?? generateId('ses'),
    };
    set((state) => ({
      studySessions: [newSession, ...state.studySessions],
    }));
    return newSession;
  },

  updateStudySession: (id, patch) => {
    set((state) => ({
      studySessions: state.studySessions.map((ss) => (ss.id === id ? { ...ss, ...patch } : ss)),
    }));
  },

  deleteStudySession: (id) => {
    set((state) => ({
      studySessions: state.studySessions.filter((ss) => ss.id !== id),
    }));
  },

  addAttendanceRecord: (record) => {
    const newRecord: AttendanceRecord = {
      ...record,
      id: record.id ?? generateId('att'),
    };
    set((state) => ({
      attendanceRecords: [newRecord, ...state.attendanceRecords],
    }));
    return newRecord;
  },

  updateAttendanceRecord: (id, patch) => {
    set((state) => ({
      attendanceRecords: state.attendanceRecords.map((a) =>
        a.id === id ? { ...a, ...patch } : a
      ),
    }));
  },

  deleteAttendanceRecord: (id) => {
    set((state) => ({
      attendanceRecords: state.attendanceRecords.filter((a) => a.id !== id),
    }));
  },

  upsertSlotAttendance: (semesterId, subjectId, scheduleSlotId, date, status) => {
    set((state) => {
      const existing = state.attendanceRecords.find(
        (a) =>
          a.semesterId === semesterId &&
          a.subjectId === subjectId &&
          a.scheduleSlotId === scheduleSlotId &&
          a.date === date
      );

      if (status === null) {
        if (!existing) return state;
        return {
          attendanceRecords: state.attendanceRecords.filter((a) => a.id !== existing.id),
        };
      }

      if (existing) {
        return {
          attendanceRecords: state.attendanceRecords.map((a) =>
            a.id === existing.id ? { ...a, status } : a
          ),
        };
      }

      const created: AttendanceRecord = {
        id: generateId('att'),
        semesterId,
        subjectId,
        scheduleSlotId,
        date,
        status,
      };
      return {
        attendanceRecords: [created, ...state.attendanceRecords],
      };
    });
  },

  updateSettings: (patch) => {
    set((state) => ({
      settings: {
        ...state.settings,
        ...patch,
      },
    }));
  },

  importState: (data) => {
    const normalizedActiveId = data.semesters.some((s) => s.id === data.activeSemesterId)
      ? data.activeSemesterId
      : data.semesters[0]?.id ?? '';
    const next: AppDataState = {
      ...data,
      version: data.version || CURRENT_DATA_VERSION,
      activeSemesterId: normalizedActiveId,
      semesters: data.semesters.map((s) => ({
        ...s,
        isActive: s.id === normalizedActiveId,
      })),
      attendanceRecords: Array.isArray(data.attendanceRecords) ? data.attendanceRecords : [],
      settings: {
        ...data.settings,
        timeFormat: normalizeTimeFormat(data.settings.timeFormat),
        enableWeekAB:
          typeof data.settings.enableWeekAB === 'boolean'
            ? data.settings.enableWeekAB
            : false,
        notifications: normalizeNotificationSettings(data.settings.notifications),
      },
    };
    set(next);
  },

  exportState: () => extractDataState(get()),

  clearAllData: () => {
    set(createInitialState());
  },
}));

// Persist every state change automatically to localStorage.
useAppStore.subscribe((state) => {
  saveAppState(extractDataState(state));
});
