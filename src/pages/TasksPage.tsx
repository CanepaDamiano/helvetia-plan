import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns3,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  addMonths,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { generateId, useAppStore } from '../store/useAppStore';
import { formatTimeHHMM, formatTimeRange } from '../lib/timeFormat';
import type { SubTask, TaskItem } from '../types/models';
import { ConfirmDialog, EmptyState, Modal, TimeInput } from '../components/common';

type ViewMode = 'list' | 'kanban' | 'calendar';
type TimeFilter = 'all' | 'overdue' | 'today' | 'upcoming';

const PRIORITY_DOT: Record<TaskItem['priority'], { className: string; label: string }> = {
  high: { className: 'bg-[#D52B1E] dark:bg-[#E5484D]', label: 'High priority' },
  medium: { className: 'bg-amber-500', label: 'Medium priority' },
  low: { className: 'bg-zinc-300 dark:bg-zinc-600', label: 'Low priority' },
};

const TYPE_LABEL: Record<TaskItem['type'], string> = {
  homework: 'Homework',
  exam: 'Exam',
  project: 'Project',
  reading: 'Reading',
  event: 'Event',
  holiday: 'Holiday',
};

const STATUS_COLUMNS: Array<{ id: TaskItem['status']; label: string }> = [
  { id: 'todo', label: 'To Do' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'done', label: 'Done' },
];

export function TasksPage() {
  const activeSemesterId = useAppStore((s) => s.activeSemesterId);
  const subjects = useAppStore((s) => s.subjects);
  const tasks = useAppStore((s) => s.tasks);
  const settings = useAppStore((s) => s.settings);
  const addTask = useAppStore((s) => s.addTask);
  const updateTask = useAppStore((s) => s.updateTask);
  const deleteTask = useAppStore((s) => s.deleteTask);
  const toggleSubtask = useAppStore((s) => s.toggleSubtask);

  const [viewMode, setViewMode] = useState<ViewMode>('calendar');
  const [searchQuery, setSearchQuery] = useState('');
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [calendarMonth, setCalendarMonth] = useState(new Date());

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskItem | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<TaskItem['type']>('homework');
  const [status, setStatus] = useState<TaskItem['status']>('todo');
  const [priority, setPriority] = useState<TaskItem['priority']>('medium');
  const [subjectId, setSubjectId] = useState('');
  const [dueDate, setDueDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [endDate, setEndDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [dueEndTime, setDueEndTime] = useState('');
  const [room, setRoom] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState('');
  const [subtasks, setSubtasks] = useState<SubTask[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');

  const semesterSubjects = useMemo(
    () => subjects.filter((s) => s.semesterId === activeSemesterId),
    [subjects, activeSemesterId]
  );

  const subjectMap = useMemo(() => {
    const map = new Map<string, (typeof subjects)[number]>();
    for (const s of subjects) map.set(s.id, s);
    return map;
  }, [subjects]);

  const today = new Date();

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks
      .filter((task) => {
        if (task.semesterId !== activeSemesterId) return false;
        if (subjectFilter !== 'all' && (task.subjectId ?? 'none') !== subjectFilter) return false;
        if (typeFilter !== 'all' && task.type !== typeFilter) return false;
        if (q) {
          const subj = task.subjectId ? subjectMap.get(task.subjectId) : undefined;
          const haystack = `${task.title} ${task.description} ${task.room ?? ''} ${subj?.name ?? ''} ${subj?.shortCode ?? ''}`.toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        if (timeFilter !== 'all') {
          const effectiveEnd = task.endDate && task.endDate > task.dueDate ? task.endDate : task.dueDate;
          const startDiff = differenceInCalendarDays(parseISO(task.dueDate), today);
          const endDiff = differenceInCalendarDays(parseISO(effectiveEnd), today);
          if (timeFilter === 'overdue' && !(endDiff < 0 && task.status !== 'done' && task.type !== 'holiday')) return false;
          if (timeFilter === 'today' && !(startDiff <= 0 && endDiff >= 0)) return false;
          if (timeFilter === 'upcoming' && !(startDiff > 0 && task.status !== 'done')) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status === 'done' && b.status !== 'done') return 1;
        if (a.status !== 'done' && b.status === 'done') return -1;
        const dateCmp = a.dueDate.localeCompare(b.dueDate);
        if (dateCmp !== 0) return dateCmp;
        return (a.dueTime ?? '99:99').localeCompare(b.dueTime ?? '99:99');
      });
  }, [tasks, activeSemesterId, subjectFilter, typeFilter, searchQuery, timeFilter, subjectMap]);

  const openCount = useMemo(
    () => tasks.filter((t) => t.semesterId === activeSemesterId && t.status !== 'done').length,
    [tasks, activeSemesterId]
  );

  const overdueCount = useMemo(
    () =>
      tasks.filter((t) => {
        if (t.semesterId !== activeSemesterId || t.status === 'done' || t.type === 'holiday') {
          return false;
        }
        const effectiveEnd = t.endDate && t.endDate > t.dueDate ? t.endDate : t.dueDate;
        return differenceInCalendarDays(parseISO(effectiveEnd), today) < 0;
      }).length,
    [tasks, activeSemesterId]
  );

  const openAddModal = (presetDate?: string) => {
    setEditingTask(null);
    setFormError(null);
    setTitle('');
    setDescription('');
    setType('homework');
    setStatus('todo');
    setPriority('medium');
    setSubjectId(semesterSubjects[0]?.id ?? '');
    setDueDate(presetDate ?? format(new Date(), 'yyyy-MM-dd'));
    setEndDate('');
    setDueTime('');
    setDueEndTime('');
    setRoom('');
    setEstimatedMinutes('');
    setSubtasks([]);
    setNewSubtaskTitle('');
    setModalOpen(true);
  };

  const openEditModal = (task: TaskItem) => {
    setEditingTask(task);
    setFormError(null);
    setTitle(task.title);
    setDescription(task.description);
    setType(task.type);
    setStatus(task.status);
    setPriority(task.priority);
    setSubjectId(task.subjectId ?? '');
    setDueDate(task.dueDate);
    setEndDate(task.endDate ?? '');
    setDueTime(task.dueTime ?? '');
    setDueEndTime(task.dueEndTime ?? '');
    setRoom(task.room ?? '');
    setEstimatedMinutes(task.estimatedMinutes ? String(task.estimatedMinutes) : '');
    setSubtasks(task.subtasks.map((st) => ({ ...st })));
    setNewSubtaskTitle('');
    setModalOpen(true);
  };

  const addDraftSubtask = () => {
    const trimmed = newSubtaskTitle.trim();
    if (!trimmed) return;
    setSubtasks((prev) => [...prev, { id: generateId('sub'), title: trimmed, completed: false }]);
    setNewSubtaskTitle('');
  };

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (!title.trim()) {
      setFormError('Please enter a title.');
      return;
    }
    if (dueTime && dueEndTime && dueEndTime <= dueTime) {
      setFormError('End time must be after start time.');
      return;
    }
    if (endDate && endDate < dueDate) {
      setFormError('End date cannot be before start date.');
      return;
    }

    const payload = {
      semesterId: activeSemesterId,
      subjectId: subjectId || undefined,
      title: title.trim(),
      description: description.trim(),
      type,
      status,
      priority,
      dueDate,
      endDate: endDate && endDate > dueDate ? endDate : undefined,
      dueTime: dueTime || undefined,
      dueEndTime: dueTime && dueEndTime ? dueEndTime : undefined,
      room: room.trim() || undefined,
      estimatedMinutes: estimatedMinutes ? Number(estimatedMinutes) : undefined,
      subtasks,
    };

    if (editingTask) {
      updateTask(editingTask.id, payload);
    } else {
      addTask(payload);
    }
    setModalOpen(false);
  };

  const quickToggleDone = (task: TaskItem) => {
    updateTask(task.id, { status: task.status === 'done' ? 'todo' : 'done' });
  };

  const formatDateRangeLabel = (startIso: string, endIso?: string) => {
    const start = parseISO(startIso);
    if (!endIso || endIso <= startIso) return format(start, 'MMM d');
    const end = parseISO(endIso);
    return start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()
      ? `${format(start, 'MMM d')}–${format(end, 'd')}`
      : `${format(start, 'MMM d')}–${format(end, 'MMM d')}`;
  };

  const getDueMeta = (task: TaskItem) => {
    const hasRange = Boolean(task.endDate && task.endDate > task.dueDate);
    const rangeLabel = formatDateRangeLabel(task.dueDate, task.endDate);
    if (task.type === 'holiday') {
      return { label: rangeLabel, className: 'text-emerald-700 dark:text-emerald-400 font-medium' };
    }
    if (task.status === 'done') {
      return { label: rangeLabel, className: 'text-zinc-600 dark:text-zinc-300' };
    }
    const startDiff = differenceInCalendarDays(parseISO(task.dueDate), today);
    const endDiff = differenceInCalendarDays(parseISO(hasRange ? task.endDate! : task.dueDate), today);
    if (hasRange) {
      if (endDiff < 0) return { label: rangeLabel, className: 'text-[#D52B1E] dark:text-[#E5484D] font-medium' };
      if (startDiff <= 0 && endDiff >= 0) return { label: rangeLabel, className: 'text-emerald-700 dark:text-emerald-400 font-medium' };
      return { label: rangeLabel, className: 'text-zinc-600 dark:text-zinc-300' };
    }
    if (startDiff < 0) return { label: `${Math.abs(startDiff)}d overdue`, className: 'text-[#D52B1E] dark:text-[#E5484D] font-medium' };
    if (startDiff === 0) return { label: 'Today', className: 'text-[#D52B1E] dark:text-[#E5484D] font-medium' };
    if (startDiff === 1) return { label: 'Tomorrow', className: 'text-amber-700 dark:text-amber-400 font-medium' };
    return { label: rangeLabel, className: 'text-zinc-600 dark:text-zinc-300' };
  };

  // Calendar dates
  const calendarDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(calendarMonth), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(calendarMonth), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [calendarMonth]);

  const inputClass =
    'w-full rounded-md border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-[#09090B] px-3 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-400 dark:focus:ring-zinc-600 focus:border-zinc-400 dark:focus:border-zinc-600';
  const selectToolbarClass =
    'h-8 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] px-2.5 text-xs text-zinc-700 dark:text-zinc-300 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600';
  const labelClass = 'block text-xs font-medium text-zinc-600 dark:text-zinc-300 mb-1';

  const renderListRow = (task: TaskItem) => {
    const subject = task.subjectId ? subjectMap.get(task.subjectId) : undefined;
    const isDone = task.status === 'done';
    const due = getDueMeta(task);
    const doneSubtasks = task.subtasks.filter((st) => st.completed).length;

    return (
      <div
        key={task.id}
        className={`group px-3.5 py-2.5 transition-colors hover:bg-zinc-50/70 dark:hover:bg-zinc-800/25 ${
          isDone ? 'opacity-60' : ''
        }`}
      >
        <div className="flex items-center gap-3">
          {/* Crisp checkbox */}
          <button
            type="button"
            onClick={() => quickToggleDone(task)}
            aria-label={isDone ? 'Mark as incomplete' : 'Mark as completed'}
            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors cursor-pointer ${
              isDone
                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                : 'border-zinc-300 dark:border-zinc-600 hover:border-zinc-500 dark:hover:border-zinc-400'
            }`}
          >
            {isDone && <Check className="w-3 h-3 stroke-[2.5]" />}
          </button>

          {/* Priority dot */}
          <span
            title={PRIORITY_DOT[task.priority].label}
            className={`h-1.5 w-1.5 rounded-full shrink-0 ${PRIORITY_DOT[task.priority].className}`}
          />

          {/* Title + inline metadata */}
          <button
            type="button"
            onClick={() => openEditModal(task)}
            className="min-w-0 flex-1 text-left flex flex-wrap items-baseline gap-x-2 gap-y-0.5 cursor-pointer"
          >
            <span
              className={`text-sm font-medium truncate ${
                isDone
                  ? 'line-through text-zinc-600 dark:text-zinc-300'
                  : 'text-zinc-900 dark:text-zinc-100'
              }`}
            >
              {task.title}
            </span>
            {task.dueTime && (
              <span className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums shrink-0">
                {task.dueEndTime
                  ? formatTimeRange(task.dueTime, task.dueEndTime, settings.timeFormat)
                  : formatTimeHHMM(task.dueTime, settings.timeFormat)}
              </span>
            )}
            {task.room && (
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate max-w-[140px]">
                {task.room}
              </span>
            )}
            {task.subtasks.length > 0 && (
              <span className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums shrink-0">
                {doneSubtasks}/{task.subtasks.length}
              </span>
            )}
          </button>

          {/* Right compact metadata cluster */}
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-[11px] text-zinc-600 dark:text-zinc-300">
              {TYPE_LABEL[task.type]}
            </span>

            {subject && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                <span
                  className="h-1.5 w-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: subject.color }}
                />
                {subject.shortCode}
              </span>
            )}

            <span className={`text-xs tabular-nums w-[72px] text-right ${due.className}`}>
              {due.label}
            </span>

            <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
              <button
                type="button"
                onClick={() => openEditModal(task)}
                aria-label="Edit task"
                className="p-1 rounded-md text-zinc-600 hover:text-zinc-800 hover:bg-zinc-200/70 dark:hover:text-zinc-200 dark:hover:bg-zinc-700/70 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(task)}
                aria-label="Delete task"
                className="p-1 rounded-md text-zinc-600 hover:text-[#D52B1E] hover:bg-[#D52B1E]/10 dark:hover:text-[#E5484D] dark:hover:bg-[#E5484D]/15 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Inline subtasks checklist */}
        {task.subtasks.length > 0 && (
          <div className="mt-2 ml-9 pl-3 border-l border-zinc-300 dark:border-zinc-700 space-y-1">
            {task.subtasks.map((st) => (
              <label
                key={st.id}
                className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={st.completed}
                  onChange={() => toggleSubtask(task.id, st.id)}
                  className="h-3.5 w-3.5 rounded-[3px] border-zinc-300 dark:border-zinc-600 accent-zinc-900 dark:accent-zinc-100"
                />
                <span className={st.completed ? 'line-through text-zinc-600 dark:text-zinc-300' : ''}>
                  {st.title}
                </span>
              </label>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderBoardCard = (task: TaskItem) => {
    const subject = task.subjectId ? subjectMap.get(task.subjectId) : undefined;
    const isDone = task.status === 'done';
    const due = getDueMeta(task);
    const doneSubtasks = task.subtasks.filter((st) => st.completed).length;

    return (
      <div
        key={task.id}
        className={`rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] p-3 transition-colors hover:border-zinc-300 dark:hover:border-zinc-700 ${
          isDone ? 'opacity-65' : ''
        }`}
      >
        <div className="flex items-start gap-2.5">
          <button
            type="button"
            onClick={() => quickToggleDone(task)}
            aria-label={isDone ? 'Mark as incomplete' : 'Mark as completed'}
            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors cursor-pointer ${
              isDone
                ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                : 'border-zinc-300 dark:border-zinc-600 hover:border-zinc-500'
            }`}
          >
            {isDone && <Check className="w-3 h-3 stroke-[2.5]" />}
          </button>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-1.5">
              <button
                type="button"
                onClick={() => openEditModal(task)}
                className={`text-left text-[13px] font-medium leading-snug cursor-pointer ${
                  isDone
                    ? 'line-through text-zinc-600 dark:text-zinc-300'
                    : 'text-zinc-900 dark:text-zinc-100'
                }`}
              >
                {task.title}
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(task)}
                aria-label="Delete task"
                className="p-0.5 rounded text-zinc-600 hover:text-[#D52B1E] dark:hover:text-[#E5484D] shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>

            <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  title={PRIORITY_DOT[task.priority].label}
                  className={`h-1.5 w-1.5 rounded-full shrink-0 ${PRIORITY_DOT[task.priority].className}`}
                />
                {subject ? (
                  <span className="inline-flex items-center gap-1 font-medium text-zinc-600 dark:text-zinc-300 truncate">
                    <span
                      className="h-1.5 w-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: subject.color }}
                    />
                    {subject.shortCode}
                  </span>
                ) : (
                  <span className="text-zinc-600 dark:text-zinc-300">{TYPE_LABEL[task.type]}</span>
                )}
                {task.subtasks.length > 0 && (
                  <span className="text-zinc-600 dark:text-zinc-300 tabular-nums">
                    {doneSubtasks}/{task.subtasks.length}
                  </span>
                )}
              </div>
              <span className={`tabular-nums shrink-0 ${due.className}`}>{due.label}</span>
            </div>

            {(task.dueTime || task.room) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                {task.dueTime && (
                  <span>
                    {task.dueEndTime
                      ? formatTimeRange(task.dueTime, task.dueEndTime, settings.timeFormat)
                      : formatTimeHHMM(task.dueTime, settings.timeFormat)}
                  </span>
                )}
                {task.room && <span className="truncate">{task.room}</span>}
              </div>
            )}

            <div className="mt-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-700/90">
              <select
                value={task.status}
                onChange={(e) =>
                  updateTask(task.id, { status: e.target.value as TaskItem['status'] })
                }
                aria-label="Change task status"
                className="w-full rounded-md border border-zinc-300 dark:border-zinc-600 bg-zinc-50 dark:bg-[#09090B] px-2 py-1 text-[11px] text-zinc-700 dark:text-zinc-300 focus:outline-none"
              >
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="done">Done</option>
              </select>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Tasks
          </h1>
          <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
            {openCount} open
            {overdueCount > 0 ? (
              <>
                {' '}
                &middot;{' '}
                <span className="text-[#D52B1E] dark:text-[#E5484D] font-medium">
                  {overdueCount} overdue
                </span>
              </>
            ) : null}{' '}
            &middot; {filteredTasks.length} shown
          </p>
        </div>

        <button
          type="button"
          onClick={() => openAddModal()}
          className="inline-flex items-center gap-1.5 h-8 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 px-3 text-xs font-medium transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          New Task
        </button>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-zinc-600 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks..."
              className="w-full h-8 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] pl-8 pr-3 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
            />
          </div>

          <select
            value={timeFilter}
            onChange={(e) => setTimeFilter(e.target.value as TimeFilter)}
            aria-label="Filter by timeframe"
            className={selectToolbarClass}
          >
            <option value="all">All Dates</option>
            <option value="overdue">Overdue</option>
            <option value="today">Today</option>
            <option value="upcoming">Upcoming</option>
          </select>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Filter by subject"
            className={selectToolbarClass}
          >
            <option value="all">All Subjects</option>
            {semesterSubjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.shortCode} — {s.name}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by type"
            className={selectToolbarClass}
          >
            <option value="all">All Types</option>
            <option value="homework">Homework</option>
            <option value="exam">Exam</option>
            <option value="project">Project</option>
            <option value="reading">Reading</option>
            <option value="event">Event</option>
            <option value="holiday">Holiday / Vacation</option>
          </select>
        </div>

        {/* Understated Segmented View Switcher */}
        <div className="inline-flex items-center gap-0.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-100/80 dark:bg-zinc-900 p-0.5 self-start lg:self-auto shrink-0">
          {[
            { id: 'calendar' as const, label: 'Calendar', icon: CalendarIcon },
            { id: 'list' as const, label: 'List', icon: List },
            { id: 'kanban' as const, label: 'Board', icon: Columns3 },
          ].map((item) => {
            const Icon = item.icon;
            const active = viewMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setViewMode(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-[5px] px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#1A1A1F] text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-600'
                    : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-200 border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* View Content */}
      {viewMode === 'list' &&
        (filteredTasks.length === 0 ? (
          <EmptyState
            icon={<List className="w-4 h-4" />}
            title="No matching tasks"
            description="Adjust your filters or create a new task."
            action={
              <button
                type="button"
                onClick={() => openAddModal()}
                className="text-xs font-medium text-zinc-900 dark:text-zinc-100 underline underline-offset-4 cursor-pointer"
              >
                Create task
              </button>
            }
          />
        ) : (
          <div className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] divide-y divide-zinc-200 dark:divide-zinc-700/90 overflow-hidden">
            {filteredTasks.map((task) => renderListRow(task))}
          </div>
        ))}

      {viewMode === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {STATUS_COLUMNS.map((col) => {
            const colTasks = filteredTasks.filter((t) => t.status === col.id);
            return (
              <div
                key={col.id}
                className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-[#111114] p-2.5 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between px-1 py-0.5">
                  <h2 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    {col.label}
                  </h2>
                  <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300 tabular-nums">
                    {colTasks.length}
                  </span>
                </div>
                {colTasks.length === 0 ? (
                  <div className="rounded-md border border-dashed border-zinc-300 dark:border-zinc-700 py-8 text-center text-xs text-zinc-600 dark:text-zinc-300">
                    No tasks
                  </div>
                ) : (
                  <div className="space-y-2">{colTasks.map((task) => renderBoardCard(task))}</div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {viewMode === 'calendar' && (
        <div className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-300 dark:border-zinc-700">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {format(calendarMonth, 'MMMM yyyy')}
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCalendarMonth((m) => subMonths(m, 1))}
                aria-label="Previous month"
                className="p-1.5 rounded-md text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCalendarMonth(new Date())}
                className="px-2.5 py-1 text-xs font-medium rounded-md text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setCalendarMonth((m) => addMonths(m, 1))}
                aria-label="Next month"
                className="p-1.5 rounded-md text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 border-b border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-[#111114]">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div
                key={d}
                className="py-1.5 text-center text-[10px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300"
              >
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {calendarDays.map((day) => {
              const inMonth = isSameMonth(day, calendarMonth);
              const isToday = isSameDay(day, today);
              const dateKey = format(day, 'yyyy-MM-dd');
              const dayTasks = filteredTasks.filter((t) =>
                t.endDate && t.endDate > t.dueDate
                  ? dateKey >= t.dueDate && dateKey <= t.endDate
                  : t.dueDate === dateKey
              );
              return (
                <div
                  key={dateKey}
                  onClick={() => openAddModal(dateKey)}
                  className={`min-h-[82px] sm:min-h-[96px] p-1.5 border-b border-r border-zinc-100 dark:border-zinc-700/90 cursor-pointer transition-colors hover:bg-zinc-50/70 dark:hover:bg-zinc-800/25 ${
                    !inMonth ? 'opacity-40 bg-zinc-50/40 dark:bg-[#0B0B0D]/40' : ''
                  }`}
                >
                  <div
                    className={`inline-flex h-5 w-5 items-center justify-center rounded-md text-[11px] font-medium tabular-nums ${
                      isToday
                        ? 'bg-[#D52B1E] text-white'
                        : 'text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {format(day, 'd')}
                  </div>
                  <div className="mt-1 space-y-1">
                    {dayTasks.slice(0, 3).map((task) => {
                      const subj = task.subjectId ? subjectMap.get(task.subjectId) : undefined;
                      const isHoliday = task.type === 'holiday';
                      const isEvent = task.type === 'event';
                      const isFirstDay = dateKey === task.dueDate;
                      const pillColor = isHoliday
                        ? '#10B981'
                        : subj?.color ?? (isEvent ? '#3B82F6' : '#71717a');
                      return (
                        <button
                          key={task.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(task);
                          }}
                          className={`w-full text-left rounded-[3px] border-l-2 px-1.5 py-0.5 text-[10px] font-medium truncate block cursor-pointer ${
                            isHoliday
                              ? 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-500/25'
                              : 'bg-zinc-100/80 dark:bg-zinc-800/70 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200/80 dark:hover:bg-zinc-700/80'
                          } ${task.status === 'done' ? 'line-through opacity-55' : ''}`}
                          title={[
                            task.dueTime
                              ? task.dueEndTime
                                ? formatTimeRange(task.dueTime, task.dueEndTime, settings.timeFormat)
                                : formatTimeHHMM(task.dueTime, settings.timeFormat)
                              : '',
                            task.title,
                            task.endDate && task.endDate > task.dueDate
                              ? `(${formatDateRangeLabel(task.dueDate, task.endDate)})`
                              : '',
                            task.room ? `(${task.room})` : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          style={{
                            borderLeftColor: pillColor,
                          }}
                        >
                          {isFirstDay && task.dueTime
                            ? `${formatTimeHHMM(task.dueTime, settings.timeFormat)} ${task.title}`
                            : task.title}
                        </button>
                      );
                    })}
                    {dayTasks.length > 3 && (
                      <div className="text-[10px] text-zinc-600 dark:text-zinc-300 px-1 tabular-nums">
                        +{dayTasks.length - 3} more
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Add / Edit Task Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingTask ? 'Edit Task' : 'New Task'}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="task-form"
              className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 cursor-pointer"
            >
              {editingTask ? 'Save' : 'Create Task'}
            </button>
          </>
        }
      >
        {formError && (
          <div className="mb-3 rounded-md border border-[#D52B1E]/30 bg-[#D52B1E]/5 px-3 py-2 text-xs text-[#D52B1E] dark:text-[#E5484D]">
            {formError}
          </div>
        )}

        <form id="task-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className={labelClass}>Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Physics Lab Report"
              className={inputClass}
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className={labelClass}>Type</label>
              <select
                value={type}
                onChange={(e) => {
                  const nextType = e.target.value as TaskItem['type'];
                  setType(nextType);
                  if (!editingTask && nextType === 'holiday') {
                    setSubjectId('');
                  }
                }}
                className={inputClass}
              >
                <option value="homework">Homework</option>
                <option value="exam">Exam</option>
                <option value="project">Project</option>
                <option value="reading">Reading</option>
                <option value="event">Event</option>
                <option value="holiday">Holiday / Vacation</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskItem['status'])}
                className={inputClass}
              >
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="done">Done</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskItem['priority'])}
                className={inputClass}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Est. Minutes</label>
              <input
                type="number"
                min={5}
                step={5}
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(e.target.value)}
                placeholder="60"
                className={`${inputClass} tabular-nums`}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Subject</label>
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className={inputClass}
            >
              <option value="">General (no subject)</option>
              {semesterSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shortCode} — {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Start / Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  setDueDate(nextStart);
                  if (endDate && endDate < nextStart) {
                    setEndDate(nextStart);
                  }
                }}
                className={`${inputClass} tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>End Date (optional)</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  min={dueDate}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className={`${inputClass} tabular-nums`}
                />
                {endDate && (
                  <button
                    type="button"
                    onClick={() => setEndDate('')}
                    aria-label="Clear end date"
                    title="Single day"
                    className="shrink-0 p-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className={labelClass}>Time (optional)</label>
            {dueTime ? (
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <TimeInput
                    value={dueTime}
                    onChange={setDueTime}
                    ariaLabel="Start time"
                  />
                </div>
                <span className="text-xs text-zinc-500 dark:text-zinc-400 shrink-0">–</span>
                <div className="flex-1 min-w-0">
                  <TimeInput
                    value={dueEndTime || '10:00'}
                    onChange={setDueEndTime}
                    ariaLabel="End time"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDueTime('');
                    setDueEndTime('');
                  }}
                  aria-label="Clear time"
                  title="Clear time (all-day)"
                  className="shrink-0 p-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDueTime('09:00');
                  setDueEndTime('10:00');
                }}
                className="w-full h-[34px] rounded-md border border-dashed border-zinc-300 dark:border-zinc-700 px-3 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-colors cursor-pointer text-left"
              >
                + Add time
              </button>
            )}
          </div>

          <div>
            <label className={labelClass}>Room (optional)</label>
            <input
              type="text"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              placeholder="e.g. HEIA_C20.18"
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Chapters, exam format, links, or notes..."
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Subtasks</label>
            <div className="flex gap-2 mb-2">
              <input
                type="text"
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addDraftSubtask();
                  }
                }}
                placeholder="Add a subtask..."
                className={inputClass}
              />
              <button
                type="button"
                onClick={addDraftSubtask}
                className="shrink-0 rounded-md border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Add
              </button>
            </div>
            {subtasks.length > 0 && (
              <div className="space-y-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 p-2.5 bg-zinc-50/70 dark:bg-[#0B0B0D]/60">
                {subtasks.map((st) => (
                  <div key={st.id} className="flex items-center justify-between gap-2 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0 text-zinc-700 dark:text-zinc-300">
                      <input
                        type="checkbox"
                        checked={st.completed}
                        onChange={() =>
                          setSubtasks((prev) =>
                            prev.map((item) =>
                              item.id === st.id ? { ...item, completed: !item.completed } : item
                            )
                          )
                        }
                        className="h-3.5 w-3.5 rounded-[3px] border-zinc-300 accent-zinc-900 dark:accent-zinc-100"
                      />
                      <span className={`truncate ${st.completed ? 'line-through text-zinc-600' : ''}`}>
                        {st.title}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setSubtasks((prev) => prev.filter((item) => item.id !== st.id))}
                      aria-label="Remove subtask"
                      className="p-1 text-zinc-600 hover:text-[#D52B1E] dark:hover:text-[#E5484D] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteTask(deleteTarget.id);
        }}
        title="Delete task?"
        message={`Are you sure you want to delete "${deleteTarget?.title ?? ''}"? This cannot be undone.`}
        confirmLabel="Delete"
      />
    </div>
  );
}
