import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { endOfWeek, format, isSameDay, isWithinInterval, parseISO, startOfWeek } from 'date-fns';
import { useAppStore } from '../store/useAppStore';
import { formatDateTimeWithFormat } from '../lib/timeFormat';
import { Badge, EmptyState, Modal } from '../components/common';

type TimerMode = 'pomodoro' | 'custom';
type TimerPhase = 'work' | 'break';

const INPUT_CLASS =
  'w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] px-3 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-400 dark:focus:ring-zinc-600 transition-colors';

function playCompletionChime() {
  try {
    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.14;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1000);
  } catch {
    // Gracefully ignore audio errors on restricted devices
  }
}

function sendCompletionNotification(title: string, body: string) {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission === 'granted') {
      new Notification(title, { body });
    }
  } catch {
    // Gracefully ignore notification errors
  }
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function FocusTimerPage() {
  const activeSemesterId = useAppStore((s) => s.activeSemesterId);
  const subjects = useAppStore((s) => s.subjects);
  const tasks = useAppStore((s) => s.tasks);
  const studySessions = useAppStore((s) => s.studySessions);
  const settings = useAppStore((s) => s.settings);
  const addStudySession = useAppStore((s) => s.addStudySession);
  const deleteStudySession = useAppStore((s) => s.deleteStudySession);

  const semesterSubjects = useMemo(
    () => subjects.filter((s) => s.semesterId === activeSemesterId),
    [subjects, activeSemesterId]
  );

  const openTasks = useMemo(
    () => tasks.filter((t) => t.semesterId === activeSemesterId && t.status !== 'done'),
    [tasks, activeSemesterId]
  );

  const [mode, setMode] = useState<TimerMode>('pomodoro');
  const [phase, setPhase] = useState<TimerPhase>('work');
  const [customWorkMin, setCustomWorkMin] = useState<number>(45);
  const [customBreakMin, setCustomBreakMin] = useState<number>(10);
  const [isRunning, setIsRunning] = useState(false);

  const workDurationMin = mode === 'pomodoro' ? settings.pomodoroWorkMin : customWorkMin;
  const breakDurationMin = mode === 'pomodoro' ? settings.pomodoroBreakMin : customBreakMin;
  const totalPhaseSeconds = (phase === 'work' ? workDurationMin : breakDurationMin) * 60;

  const [secondsLeft, setSecondsLeft] = useState<number>(workDurationMin * 60);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [selectedTaskId, setSelectedTaskId] = useState<string>('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Manual log modal
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [manualSubjectId, setManualSubjectId] = useState('');
  const [manualTaskId, setManualTaskId] = useState('');
  const [manualMinutes, setManualMinutes] = useState('30');
  const [manualDate, setManualDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [manualNotes, setManualNotes] = useState('');

  const sessionStartRef = useRef<string | null>(null);
  const loggedPhaseRef = useRef(false);

  useEffect(() => {
    if (!isRunning) {
      setSecondsLeft(totalPhaseSeconds);
    }
  }, [totalPhaseSeconds, isRunning]);

  const completeCurrentPhase = useCallback(
    (logIfWork: boolean) => {
      setIsRunning(false);

      if (phase === 'work' && logIfWork && !loggedPhaseRef.current) {
        loggedPhaseRef.current = true;
        const durationMinutes = Math.max(1, Math.round(workDurationMin));
        addStudySession({
          subjectId: selectedSubjectId || undefined,
          taskId: selectedTaskId || undefined,
          startedAt: sessionStartRef.current ?? new Date().toISOString(),
          durationMinutes,
          mode,
          notes: 'Completed focus session',
        });
        setStatusBanner(`Logged ${durationMinutes} min focus session. Time for a break.`);
      } else if (phase === 'break') {
        setStatusBanner('Break complete. Ready for the next focus block.');
      }

      if (soundEnabled) {
        playCompletionChime();
      }
      if (notificationsEnabled) {
        sendCompletionNotification(
          phase === 'work' ? 'Focus session complete' : 'Break complete',
          phase === 'work'
            ? `${workDurationMin} min logged. Take a short break.`
            : 'Ready to resume focus mode.'
        );
      }

      const nextPhase: TimerPhase = phase === 'work' ? 'break' : 'work';
      setPhase(nextPhase);
      setSecondsLeft((nextPhase === 'work' ? workDurationMin : breakDurationMin) * 60);
      sessionStartRef.current = null;
      loggedPhaseRef.current = false;
    },
    [
      phase,
      workDurationMin,
      breakDurationMin,
      addStudySession,
      selectedSubjectId,
      selectedTaskId,
      mode,
      soundEnabled,
      notificationsEnabled,
    ]
  );

  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          window.setTimeout(() => completeCurrentPhase(true), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRunning, completeCurrentPhase]);

  const handleStartPause = () => {
    if (!isRunning) {
      if (!sessionStartRef.current) {
        sessionStartRef.current = new Date().toISOString();
      }
      loggedPhaseRef.current = false;
      setStatusBanner(null);
      setIsRunning(true);
    } else {
      setIsRunning(false);
    }
  };

  const handleReset = () => {
    setIsRunning(false);
    setSecondsLeft(totalPhaseSeconds);
    sessionStartRef.current = null;
    loggedPhaseRef.current = false;
    setStatusBanner(null);
  };

  const handleSkip = () => {
    setIsRunning(false);
    const nextPhase: TimerPhase = phase === 'work' ? 'break' : 'work';
    setPhase(nextPhase);
    setSecondsLeft((nextPhase === 'work' ? workDurationMin : breakDurationMin) * 60);
    sessionStartRef.current = null;
    loggedPhaseRef.current = false;
  };

  const handleToggleNotifications = async () => {
    if (notificationsEnabled) {
      setNotificationsEnabled(false);
      return;
    }
    try {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        if (Notification.permission === 'granted') {
          setNotificationsEnabled(true);
        } else if (Notification.permission !== 'denied') {
          const perm = await Notification.requestPermission();
          setNotificationsEnabled(perm === 'granted');
        }
      }
    } catch {
      setNotificationsEnabled(false);
    }
  };

  const handleManualLogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Number.parseInt(manualMinutes, 10);
    if (!Number.isFinite(mins) || mins <= 0) return;
    const isoDate = manualDate
      ? new Date(`${manualDate}T12:00:00`).toISOString()
      : new Date().toISOString();
    addStudySession({
      subjectId: manualSubjectId || undefined,
      taskId: manualTaskId || undefined,
      startedAt: isoDate,
      durationMinutes: mins,
      mode: 'custom',
      notes: manualNotes.trim() || undefined,
    });
    setManualNotes('');
    setManualMinutes('30');
    setLogModalOpen(false);
  };

  const filteredTasks = useMemo(
    () =>
      selectedSubjectId ? openTasks.filter((t) => t.subjectId === selectedSubjectId) : openTasks,
    [openTasks, selectedSubjectId]
  );

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  const { todayMinutes, weekMinutes, subjectSummary } = useMemo(() => {
    const now = new Date();
    const weekStart = startOfWeek(now, { weekStartsOn: 1 });
    const weekEnd = endOfWeek(now, { weekStartsOn: 1 });

    let todaySum = 0;
    let weekSum = 0;
    const perSubject = new Map<string, number>();

    for (const session of studySessions) {
      let dt: Date;
      try {
        dt = parseISO(session.startedAt);
      } catch {
        continue;
      }
      if (Number.isNaN(dt.getTime())) continue;

      if (isSameDay(dt, now)) {
        todaySum += session.durationMinutes;
      }
      if (isWithinInterval(dt, { start: weekStart, end: weekEnd })) {
        weekSum += session.durationMinutes;
      }
      const key = session.subjectId ?? '__general__';
      perSubject.set(key, (perSubject.get(key) ?? 0) + session.durationMinutes);
    }

    const summaryList = Array.from(perSubject.entries())
      .map(([id, minutes]) => {
        const subject = id === '__general__' ? undefined : subjectMap.get(id);
        return {
          id,
          name: subject ? subject.name : 'General Study',
          color: subject?.color ?? '#71717A',
          minutes,
        };
      })
      .sort((a, b) => b.minutes - a.minutes);

    return {
      todayMinutes: todaySum,
      weekMinutes: weekSum,
      subjectSummary: summaryList,
    };
  }, [studySessions, subjectMap]);

  const totalAllMinutes = subjectSummary.reduce((acc, item) => acc + item.minutes, 0);

  // Minimalist architectural SVG ring (2.5px stroke)
  const size = 256;
  const center = size / 2;
  const radius = 114;
  const circumference = 2 * Math.PI * radius;
  const progress =
    totalPhaseSeconds > 0 ? Math.min(1, Math.max(0, 1 - secondsLeft / totalPhaseSeconds)) : 0;
  const strokeDashoffset = circumference * (1 - progress);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Focus
          </h1>
          <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5">
            Pomodoro &amp; custom study timer
          </p>
        </div>
        <button
          type="button"
          onClick={() => setLogModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          Log Session
        </button>
      </div>

      {statusBanner && (
        <div className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] text-zinc-700 dark:text-zinc-300 px-3.5 py-2 text-xs flex items-center justify-between gap-3">
          <span>{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="font-medium text-zinc-900 dark:text-zinc-100 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Main Minimalist Timer Panel */}
        <section className="xl:col-span-7 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] p-5 sm:p-6 flex flex-col items-center">
          {/* Top Bar */}
          <div className="w-full flex flex-wrap items-center justify-between gap-3 mb-6">
            <div className="inline-flex rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#111114] p-0.5">
              <button
                type="button"
                onClick={() => {
                  setIsRunning(false);
                  setMode('pomodoro');
                  setPhase('work');
                  setSecondsLeft(settings.pomodoroWorkMin * 60);
                }}
                className={`px-3 py-1 rounded-[5px] text-xs font-medium transition-colors cursor-pointer tabular-nums ${
                  mode === 'pomodoro'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                    : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                Pomodoro ({settings.pomodoroWorkMin}/{settings.pomodoroBreakMin})
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsRunning(false);
                  setMode('custom');
                  setPhase('work');
                  setSecondsLeft(customWorkMin * 60);
                }}
                className={`px-3 py-1 rounded-[5px] text-xs font-medium transition-colors cursor-pointer ${
                  mode === 'custom'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                    : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                Custom
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                aria-label={soundEnabled ? 'Mute chime' : 'Enable chime'}
                title={soundEnabled ? 'Chime enabled' : 'Chime muted'}
                className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                  soundEnabled
                    ? 'border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 bg-zinc-50 dark:bg-zinc-800/70'
                    : 'border-transparent text-zinc-600 hover:text-zinc-600 dark:hover:text-zinc-300'
                }`}
              >
                {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={handleToggleNotifications}
                aria-label={
                  notificationsEnabled ? 'Disable notifications' : 'Enable notifications'
                }
                title={
                  notificationsEnabled ? 'Notifications enabled' : 'Enable desktop notifications'
                }
                className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                  notificationsEnabled
                    ? 'border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 bg-zinc-50 dark:bg-zinc-800/70'
                    : 'border-transparent text-zinc-600 hover:text-zinc-600 dark:hover:text-zinc-300'
                }`}
              >
                {notificationsEnabled ? (
                  <Bell className="w-3.5 h-3.5" />
                ) : (
                  <BellOff className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {mode === 'custom' && (
            <div className="w-full max-w-xs grid grid-cols-2 gap-3 mb-5">
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                  Focus (min)
                </label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  disabled={isRunning}
                  value={customWorkMin}
                  onChange={(e) =>
                    setCustomWorkMin(Math.min(180, Math.max(1, Number(e.target.value) || 25)))
                  }
                  className={`${INPUT_CLASS} tabular-nums disabled:opacity-50`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                  Break (min)
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  disabled={isRunning}
                  value={customBreakMin}
                  onChange={(e) =>
                    setCustomBreakMin(Math.min(60, Math.max(1, Number(e.target.value) || 5)))
                  }
                  className={`${INPUT_CLASS} tabular-nums disabled:opacity-50`}
                />
              </div>
            </div>
          )}

          {/* Hairline Circular Ring */}
          <div className="relative flex items-center justify-center my-4">
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
              <circle
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                strokeWidth="2.5"
                className="stroke-zinc-200 dark:stroke-zinc-800"
              />
              <circle
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className={`transition-all duration-500 ${
                  phase === 'work'
                    ? 'stroke-[#D52B1E] dark:stroke-[#E5484D]'
                    : 'stroke-zinc-900 dark:stroke-zinc-100'
                }`}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
              <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-600 dark:text-zinc-300 mb-2">
                {phase === 'work' ? 'Focus' : 'Break'}
              </span>
              <div className="text-6xl font-light tracking-tight tabular-nums text-zinc-900 dark:text-zinc-100 leading-none">
                {formatClock(secondsLeft)}
              </div>
              <span className="text-xs text-zinc-600 dark:text-zinc-300 mt-3 truncate max-w-[180px]">
                {selectedSubjectId
                  ? subjectMap.get(selectedSubjectId)?.name ?? 'Linked subject'
                  : 'General Study'}
              </span>
            </div>
          </div>

          {/* Controls */}
          <div className="flex items-center gap-2.5 mt-4">
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset timer"
              title="Reset"
              className="p-2.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:text-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleStartPause}
              className="inline-flex items-center justify-center gap-2 min-w-[120px] px-5 py-2.5 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 transition-colors cursor-pointer"
            >
              {isRunning ? (
                <>
                  <Pause className="w-3.5 h-3.5" /> Pause
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" /> Start
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSkip}
              aria-label="Skip phase"
              title="Skip to next phase"
              className="p-2.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:text-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          {/* Link Subject & Task */}
          <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 mt-7 pt-5 border-t border-zinc-300 dark:border-zinc-700">
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Subject
              </label>
              <select
                value={selectedSubjectId}
                onChange={(e) => {
                  setSelectedSubjectId(e.target.value);
                  setSelectedTaskId('');
                }}
                className={INPUT_CLASS}
              >
                <option value="">General Study</option>
                {semesterSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.shortCode} — {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Task
              </label>
              <select
                value={selectedTaskId}
                onChange={(e) => setSelectedTaskId(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">None</option>
                {filteredTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Stats & Breakdown */}
        <section className="xl:col-span-5 space-y-5">
          <div className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] grid grid-cols-2 divide-x divide-zinc-300 dark:divide-zinc-700">
            <div className="p-4">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                Today
              </div>
              <div className="text-2xl font-semibold tabular-nums tracking-tight text-zinc-900 dark:text-zinc-100 mt-1.5">
                {formatDuration(todayMinutes)}
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-0.5 tabular-nums">
                {todayMinutes} min logged
              </p>
            </div>

            <div className="p-4">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                This Week
              </div>
              <div className="text-2xl font-semibold tabular-nums tracking-tight text-zinc-900 dark:text-zinc-100 mt-1.5">
                {formatDuration(weekMinutes)}
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-0.5 tabular-nums">
                {weekMinutes} min logged
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-300 dark:border-zinc-700 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                Time by Subject
              </h2>
              <span className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
                {formatDuration(totalAllMinutes)} total
              </span>
            </div>

            {subjectSummary.length === 0 ? (
              <p className="px-4 py-6 text-xs text-zinc-600 dark:text-zinc-300 text-center">
                No study time recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-zinc-200/60 dark:divide-zinc-800/70">
                {subjectSummary.map((item) => {
                  const pct = totalAllMinutes > 0 ? (item.minutes / totalAllMinutes) * 100 : 0;
                  return (
                    <div key={item.id} className="px-4 py-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                            {item.name}
                          </span>
                        </div>
                        <span className="tabular-nums text-zinc-600 dark:text-zinc-300 shrink-0">
                          {formatDuration(item.minutes)} · {Math.round(pct)}%
                        </span>
                      </div>
                      <div className="h-1 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${pct}%`, backgroundColor: item.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Hairline-divided Recent Study Sessions */}
      <section className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] overflow-hidden">
        <div className="px-4 py-3 border-b border-zinc-300 dark:border-zinc-700 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
            Recent Sessions
          </h2>
          <span className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
            {studySessions.length} total
          </span>
        </div>

        {studySessions.length === 0 ? (
          <EmptyState
            icon={<Timer className="w-5 h-5" />}
            title="No study sessions yet"
            description="Start the timer or log a completed study block manually."
          />
        ) : (
          <div className="divide-y divide-zinc-200/70 dark:divide-zinc-700/90">
            {studySessions.slice(0, 15).map((session) => {
              const subject = session.subjectId ? subjectMap.get(session.subjectId) : undefined;
              const task = session.taskId ? taskMap.get(session.taskId) : undefined;
              let formattedDate = session.startedAt.slice(0, 10);
              try {
                formattedDate = formatDateTimeWithFormat(session.startedAt, settings.timeFormat);
              } catch {
                // Fallback to ISO date prefix
              }

              return (
                <div
                  key={session.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-zinc-50/70 dark:hover:bg-zinc-900/50 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-0.5 h-6 rounded-full shrink-0"
                      style={{ backgroundColor: subject?.color ?? '#71717A' }}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {subject ? subject.name : 'General Study'}
                        </span>
                        <Badge variant="neutral" size="xs">
                          {session.mode === 'pomodoro' ? 'Pomodoro' : 'Custom'}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-zinc-600 dark:text-zinc-300 truncate mt-0.5 tabular-nums">
                        {formattedDate}
                        {task ? ` · ${task.title}` : ''}
                        {session.notes ? ` · ${session.notes}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">
                      {formatDuration(session.durationMinutes)}
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteStudySession(session.id)}
                      aria-label="Delete study session"
                      className="p-1.5 rounded-md text-zinc-600 hover:text-[#D52B1E] hover:bg-[#D52B1E]/10 dark:hover:text-[#E5484D] dark:hover:bg-[#E5484D]/15 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Manual Log Modal */}
      <Modal
        isOpen={logModalOpen}
        onClose={() => setLogModalOpen(false)}
        title="Log Study Session"
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setLogModalOpen(false)}
              className="px-3.5 py-1.5 rounded-md text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="manual-session-form"
              className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 transition-colors cursor-pointer"
            >
              Save Session
            </button>
          </>
        }
      >
        <form id="manual-session-form" onSubmit={handleManualLogSubmit} className="space-y-3">
          <div>
            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
              Subject
            </label>
            <select
              value={manualSubjectId}
              onChange={(e) => {
                setManualSubjectId(e.target.value);
                setManualTaskId('');
              }}
              className={INPUT_CLASS}
            >
              <option value="">General Study</option>
              {semesterSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shortCode} — {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
              Task
            </label>
            <select
              value={manualTaskId}
              onChange={(e) => setManualTaskId(e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="">None</option>
              {openTasks
                .filter((t) => !manualSubjectId || t.subjectId === manualSubjectId)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Duration (min)
              </label>
              <input
                type="number"
                min={1}
                max={600}
                value={manualMinutes}
                onChange={(e) => setManualMinutes(e.target.value)}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Date
              </label>
              <input
                type="date"
                value={manualDate}
                onChange={(e) => setManualDate(e.target.value)}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
              Notes
            </label>
            <textarea
              rows={2}
              value={manualNotes}
              onChange={(e) => setManualNotes(e.target.value)}
              placeholder="Optional summary..."
              className={`${INPUT_CLASS} resize-none`}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
