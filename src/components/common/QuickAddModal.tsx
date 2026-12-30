import React, { useEffect, useMemo, useState } from 'react';
import { Award, CalendarClock, CheckSquare, X } from 'lucide-react';
import { format } from 'date-fns';
import { useAppStore } from '../../store/useAppStore';
import type { TaskItem, WeekType } from '../../types/models';
import { Modal } from './Modal';
import { TimeInput } from './TimeInput';

export interface QuickAddModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'task' | 'grade' | 'slot';
}

type QuickTab = 'task' | 'grade' | 'slot';

const DAY_OPTIONS: Array<{ value: 1 | 2 | 3 | 4 | 5 | 6; label: string }> = [
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
];

export function QuickAddModal({
  isOpen,
  onClose,
  initialTab = 'task',
}: QuickAddModalProps) {
  const activeSemesterId = useAppStore((s) => s.activeSemesterId);
  const subjects = useAppStore((s) => s.subjects);
  const settings = useAppStore((s) => s.settings);
  const addTask = useAppStore((s) => s.addTask);
  const addGrade = useAppStore((s) => s.addGrade);
  const addScheduleSlot = useAppStore((s) => s.addScheduleSlot);

  const semesterSubjects = useMemo(
    () => subjects.filter((subj) => subj.semesterId === activeSemesterId),
    [subjects, activeSemesterId]
  );

  const [tab, setTab] = useState<QuickTab>(initialTab);
  const [error, setError] = useState<string | null>(null);

  // Task fields
  const [taskTitle, setTaskTitle] = useState('');
  const [taskType, setTaskType] = useState<TaskItem['type']>('homework');
  const [taskPriority, setTaskPriority] = useState<TaskItem['priority']>('medium');
  const [taskSubjectId, setTaskSubjectId] = useState('');
  const [taskDueDate, setTaskDueDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [taskEndDate, setTaskEndDate] = useState('');
  const [taskDueTime, setTaskDueTime] = useState('');
  const [taskDueEndTime, setTaskDueEndTime] = useState('');
  const [taskRoom, setTaskRoom] = useState('');
  const [taskDescription, setTaskDescription] = useState('');

  // Grade fields
  const [gradeTitle, setGradeTitle] = useState('');
  const [gradeSubjectId, setGradeSubjectId] = useState('');
  const [gradeCategoryId, setGradeCategoryId] = useState('');
  const [gradeValue, setGradeValue] = useState('5.0');
  const [gradeWeight, setGradeWeight] = useState('1');
  const [gradeDate, setGradeDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [gradeWhatIf, setGradeWhatIf] = useState(false);

  // Schedule slot fields
  const [slotSubjectId, setSlotSubjectId] = useState('');
  const [slotDay, setSlotDay] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [slotStartTime, setSlotStartTime] = useState('08:30');
  const [slotEndTime, setSlotEndTime] = useState('10:00');
  const [slotRoom, setSlotRoom] = useState('');
  const [slotWeekType, setSlotWeekType] = useState<WeekType>('both');

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setError(null);
    const defaultSubject = semesterSubjects[0]?.id ?? '';
    setTaskSubjectId(defaultSubject);
    setGradeSubjectId(defaultSubject);
    setSlotSubjectId(defaultSubject);
    setGradeCategoryId('');
    setSlotRoom(semesterSubjects[0]?.room ?? '');
    setTaskTitle('');
    setTaskDescription('');
    setGradeTitle('');
    setGradeValue('5.0');
    setGradeWeight('1');
    setGradeWhatIf(false);
    setTaskDueDate(format(new Date(), 'yyyy-MM-dd'));
    setTaskEndDate('');
    setTaskDueTime('');
    setTaskDueEndTime('');
    setTaskRoom('');
    setGradeDate(format(new Date(), 'yyyy-MM-dd'));
  }, [isOpen, initialTab, semesterSubjects]);

  const selectedGradeSubject = useMemo(
    () => semesterSubjects.find((s) => s.id === gradeSubjectId),
    [semesterSubjects, gradeSubjectId]
  );

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (tab === 'task') {
      if (!taskTitle.trim()) {
        setError('Please enter a task title.');
        return;
      }
      if (taskDueTime && taskDueEndTime && taskDueEndTime <= taskDueTime) {
        setError('End time must be after start time.');
        return;
      }
      if (taskEndDate && taskEndDate < taskDueDate) {
        setError('End date cannot be before start date.');
        return;
      }
      addTask({
        semesterId: activeSemesterId,
        subjectId: taskSubjectId || undefined,
        title: taskTitle.trim(),
        description: taskDescription.trim(),
        type: taskType,
        status: 'todo',
        priority: taskPriority,
        dueDate: taskDueDate,
        endDate: taskEndDate && taskEndDate > taskDueDate ? taskEndDate : undefined,
        dueTime: taskDueTime || undefined,
        dueEndTime: taskDueTime && taskDueEndTime ? taskDueEndTime : undefined,
        room: taskRoom.trim() || undefined,
        subtasks: [],
      });
      onClose();
      return;
    }

    if (tab === 'grade') {
      if (!gradeSubjectId) {
        setError('Please add a subject before recording a grade.');
        return;
      }
      if (!gradeTitle.trim()) {
        setError('Please enter a title for the grade.');
        return;
      }
      const parsedValue = Number(gradeValue);
      const parsedWeight = Number(gradeWeight);
      if (Number.isNaN(parsedValue) || parsedValue < 1 || parsedValue > 6) {
        setError('Swiss grade must be between 1.0 and 6.0.');
        return;
      }
      if (Number.isNaN(parsedWeight) || parsedWeight <= 0) {
        setError('Weight must be greater than 0.');
        return;
      }
      addGrade({
        subjectId: gradeSubjectId,
        categoryId: gradeCategoryId || undefined,
        title: gradeTitle.trim(),
        value: parsedValue,
        weight: parsedWeight,
        date: gradeDate,
        isWhatIf: gradeWhatIf,
      });
      onClose();
      return;
    }

    if (!slotSubjectId) {
      setError('Please add a subject before scheduling a class.');
      return;
    }
    if (slotStartTime >= slotEndTime) {
      setError('End time must be after start time.');
      return;
    }
    addScheduleSlot({
      semesterId: activeSemesterId,
      subjectId: slotSubjectId,
      dayOfWeek: slotDay,
      startTime: slotStartTime,
      endTime: slotEndTime,
      room: slotRoom.trim() || undefined,
      weekType: settings.enableWeekAB ? slotWeekType : 'both',
    });
    onClose();
  };

  const inputClass =
    'w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#09090B] px-2.5 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 focus:ring-1 focus:ring-zinc-900/15 dark:focus:ring-zinc-400/20';
  const labelClass = 'block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1';

  const tabs: Array<{ id: QuickTab; label: string; icon: React.ReactNode }> = [
    { id: 'task', label: 'Task', icon: <CheckSquare className="w-3.5 h-3.5" /> },
    { id: 'grade', label: 'Grade', icon: <Award className="w-3.5 h-3.5" /> },
    { id: 'slot', label: 'Class', icon: <CalendarClock className="w-3.5 h-3.5" /> },
  ];

  const dayOptions = settings.showWeekendSaturday ? DAY_OPTIONS : DAY_OPTIONS.slice(0, 5);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Quick Add"
      size="md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-transparent text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="quick-add-form"
            className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 transition-colors cursor-pointer"
          >
            {tab === 'task' ? 'Save Task' : tab === 'grade' ? 'Save Grade' : 'Save Class'}
          </button>
        </>
      }
    >
      <div className="mb-4 grid grid-cols-3 gap-0.5 rounded-md bg-zinc-100 dark:bg-[#09090B] border border-zinc-300 dark:border-zinc-700 p-0.5">
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-[5px] px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-white dark:bg-zinc-800/90 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-600'
                  : 'border border-transparent text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="mb-3 rounded-md border border-[#D52B1E]/25 dark:border-[#E5484D]/30 bg-[#D52B1E]/[0.06] dark:bg-[#E5484D]/10 px-3 py-2 text-xs text-[#B42318] dark:text-[#F29194]">
          {error}
        </div>
      )}

      <form id="quick-add-form" onSubmit={handleSubmit} className="space-y-3">
        {tab === 'task' && (
          <>
            <div>
              <label className={labelClass}>Title</label>
              <input
                type="text"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Linear Algebra Problem Set 5"
                className={inputClass}
                autoFocus
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Type</label>
                <select
                  value={taskType}
                  onChange={(e) => setTaskType(e.target.value as TaskItem['type'])}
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
                <label className={labelClass}>Priority</label>
                <select
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as TaskItem['priority'])}
                  className={inputClass}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
            </div>

            <div>
              <label className={labelClass}>Subject</label>
              <select
                value={taskSubjectId}
                onChange={(e) => setTaskSubjectId(e.target.value)}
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
                  value={taskDueDate}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setTaskDueDate(nextStart);
                    if (taskEndDate && taskEndDate < nextStart) {
                      setTaskEndDate(nextStart);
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
                    min={taskDueDate}
                    value={taskEndDate}
                    onChange={(e) => setTaskEndDate(e.target.value)}
                    className={`${inputClass} tabular-nums`}
                  />
                  {taskEndDate && (
                    <button
                      type="button"
                      onClick={() => setTaskEndDate('')}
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
              {taskDueTime ? (
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <TimeInput
                      value={taskDueTime}
                      onChange={setTaskDueTime}
                      ariaLabel="Start time"
                    />
                  </div>
                  <span className="text-xs text-zinc-500 dark:text-zinc-400 shrink-0">–</span>
                  <div className="flex-1 min-w-0">
                    <TimeInput
                      value={taskDueEndTime || '10:00'}
                      onChange={setTaskDueEndTime}
                      ariaLabel="End time"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTaskDueTime('');
                      setTaskDueEndTime('');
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
                    setTaskDueTime('09:00');
                    setTaskDueEndTime('10:00');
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
                value={taskRoom}
                onChange={(e) => setTaskRoom(e.target.value)}
                placeholder="e.g. HEIA_C20.18"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Notes (optional)</label>
              <textarea
                rows={2}
                value={taskDescription}
                onChange={(e) => setTaskDescription(e.target.value)}
                placeholder="Chapters, deliverables, or exam topics..."
                className={inputClass}
              />
            </div>
          </>
        )}

        {tab === 'grade' && (
          <>
            <div>
              <label className={labelClass}>Subject</label>
              <select
                value={gradeSubjectId}
                onChange={(e) => {
                  setGradeSubjectId(e.target.value);
                  setGradeCategoryId('');
                }}
                className={inputClass}
              >
                {semesterSubjects.length === 0 && <option value="">No subjects in semester</option>}
                {semesterSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.shortCode} — {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Assessment Title</label>
              <input
                type="text"
                value={gradeTitle}
                onChange={(e) => setGradeTitle(e.target.value)}
                placeholder="Midterm Exam"
                className={inputClass}
                autoFocus
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className={labelClass}>Grade (1.0–6.0)</label>
                <input
                  type="number"
                  min={1}
                  max={6}
                  step={0.05}
                  value={gradeValue}
                  onChange={(e) => setGradeValue(e.target.value)}
                  className={`${inputClass} tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>Weight</label>
                <input
                  type="number"
                  min={0.1}
                  step={0.1}
                  value={gradeWeight}
                  onChange={(e) => setGradeWeight(e.target.value)}
                  className={`${inputClass} tabular-nums`}
                />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label className={labelClass}>Date</label>
                <input
                  type="date"
                  value={gradeDate}
                  onChange={(e) => setGradeDate(e.target.value)}
                  className={`${inputClass} tabular-nums`}
                />
              </div>
            </div>

            {selectedGradeSubject && selectedGradeSubject.categories.length > 0 && (
              <div>
                <label className={labelClass}>Category (optional)</label>
                <select
                  value={gradeCategoryId}
                  onChange={(e) => setGradeCategoryId(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Uncategorized</option>
                  {selectedGradeSubject.categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name} ({cat.weight}%)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={gradeWhatIf}
                onChange={(e) => setGradeWhatIf(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-zinc-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100"
              />
              <span>Mark as hypothetical &ldquo;What-If&rdquo; grade</span>
            </label>
          </>
        )}

        {tab === 'slot' && (
          <>
            <div>
              <label className={labelClass}>Subject</label>
              <select
                value={slotSubjectId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSlotSubjectId(id);
                  const found = semesterSubjects.find((s) => s.id === id);
                  if (found) setSlotRoom(found.room);
                }}
                className={inputClass}
              >
                {semesterSubjects.length === 0 && <option value="">No subjects in semester</option>}
                {semesterSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.shortCode} — {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className={settings.enableWeekAB ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
              <div>
                <label className={labelClass}>Day of Week</label>
                <select
                  value={slotDay}
                  onChange={(e) => setSlotDay(Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6)}
                  className={inputClass}
                >
                  {dayOptions.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              {settings.enableWeekAB && (
                <div>
                  <label className={labelClass}>Week Pattern</label>
                  <select
                    value={slotWeekType}
                    onChange={(e) => setSlotWeekType(e.target.value as WeekType)}
                    className={inputClass}
                  >
                    <option value="both">Every week (A &amp; B)</option>
                    <option value="A">Week A only</option>
                    <option value="B">Week B only</option>
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Start Time</label>
                <TimeInput
                  value={slotStartTime}
                  onChange={setSlotStartTime}
                  ariaLabel="Start time"
                />
              </div>
              <div>
                <label className={labelClass}>End Time</label>
                <TimeInput
                  value={slotEndTime}
                  onChange={setSlotEndTime}
                  ariaLabel="End time"
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Room (optional)</label>
              <input
                type="text"
                value={slotRoom}
                onChange={(e) => setSlotRoom(e.target.value)}
                placeholder="Room B-204"
                className={inputClass}
              />
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}
