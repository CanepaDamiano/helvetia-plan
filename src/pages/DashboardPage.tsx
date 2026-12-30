import { useMemo } from 'react';
import {
  ArrowRight,
  Award,
  CalendarClock,
  Plus,
} from 'lucide-react';
import {
  differenceInCalendarDays,
  endOfWeek,
  format,
  isWithinInterval,
  parseISO,
  startOfWeek,
} from 'date-fns';
import { useAppStore } from '../store/useAppStore';
import { calculateSemesterSummary, formatGrade, getGradeLabel } from '../lib/swiss';
import { formatTimeHHMM, formatTimeRange } from '../lib/timeFormat';
import type { AttendanceStatus, RouteId, ScheduleSlot } from '../types/models';
import { Badge, EmptyState } from '../components/common';

export interface DashboardPageProps {
  onNavigate: (route: RouteId) => void;
  onOpenQuickAdd: (tab?: 'task' | 'grade' | 'slot') => void;
}

function getGreeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function slotMatchesWeek(slot: ScheduleSlot, weekType: 'A' | 'B'): boolean {
  return slot.weekType === 'both' || slot.weekType === weekType;
}

function formatDueMeta(dueDateStr: string): { label: string; critical: boolean; soon: boolean } {
  const today = new Date();
  const days = differenceInCalendarDays(parseISO(dueDateStr), today);
  if (days < 0) return { label: `${Math.abs(days)}d overdue`, critical: true, soon: false };
  if (days === 0) return { label: 'Today', critical: true, soon: false };
  if (days === 1) return { label: 'Tomorrow', critical: false, soon: true };
  if (days <= 5) return { label: `In ${days}d`, critical: false, soon: true };
  return { label: `In ${days}d`, critical: false, soon: false };
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function DashboardPage({ onNavigate, onOpenQuickAdd }: DashboardPageProps) {
  const semesters = useAppStore((s) => s.semesters);
  const activeSemesterId = useAppStore((s) => s.activeSemesterId);
  const subjects = useAppStore((s) => s.subjects);
  const grades = useAppStore((s) => s.grades);
  const scheduleSlots = useAppStore((s) => s.scheduleSlots);
  const tasks = useAppStore((s) => s.tasks);
  const studySessions = useAppStore((s) => s.studySessions);
  const attendanceRecords = useAppStore((s) => s.attendanceRecords);
  const upsertSlotAttendance = useAppStore((s) => s.upsertSlotAttendance);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const activeSemester = useMemo(
    () => semesters.find((s) => s.id === activeSemesterId) ?? semesters[0],
    [semesters, activeSemesterId]
  );

  const semesterSubjects = useMemo(
    () => subjects.filter((s) => s.semesterId === activeSemester?.id),
    [subjects, activeSemester]
  );

  const subjectMap = useMemo(() => {
    const map = new Map<string, (typeof subjects)[number]>();
    for (const s of subjects) map.set(s.id, s);
    return map;
  }, [subjects]);

  const summary = useMemo(() => {
    if (!activeSemester) return null;
    return calculateSemesterSummary(activeSemester, subjects, grades, false);
  }, [activeSemester, subjects, grades]);

  const now = new Date();
  const todayIso = format(now, 'yyyy-MM-dd');
  const currentDayJs = now.getDay(); // 0=Sun, 1=Mon..6=Sat
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  const todaysClasses = useMemo(() => {
    if (!activeSemester || currentDayJs === 0) return [];
    return scheduleSlots
      .filter(
        (slot) =>
          slot.semesterId === activeSemester.id &&
          slot.dayOfWeek === currentDayJs &&
          (!settings.enableWeekAB || slotMatchesWeek(slot, settings.currentWeekType))
      )
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [scheduleSlots, activeSemester, currentDayJs, settings.enableWeekAB, settings.currentWeekType]);

  const nextClassId = useMemo(() => {
    const upcoming = todaysClasses.find((slot) => timeToMinutes(slot.endTime) > currentMinutes);
    return upcoming?.id ?? null;
  }, [todaysClasses, currentMinutes]);

  const activeHoliday = useMemo(() => {
    if (!activeSemester) return null;
    return (
      tasks.find(
        (t) =>
          t.semesterId === activeSemester.id &&
          t.type === 'holiday' &&
          todayIso >= t.dueDate &&
          todayIso <= (t.endDate && t.endDate > t.dueDate ? t.endDate : t.dueDate)
      ) ?? null
    );
  }, [tasks, activeSemester, todayIso]);

  const upcomingTasks = useMemo(() => {
    if (!activeSemester) return [];
    return tasks
      .filter((t) => t.semesterId === activeSemester.id && t.status !== 'done' && t.type !== 'holiday')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 6);
  }, [tasks, activeSemester]);

  const upcomingExams = useMemo(() => {
    if (!activeSemester) return [];
    return tasks
      .filter((t) => t.semesterId === activeSemester.id && t.type === 'exam' && t.status !== 'done')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 4);
  }, [tasks, activeSemester]);

  const weeklyStudy = useMemo(() => {
    const weekStart = startOfWeek(now, { weekStartsOn: 1 });
    const weekEnd = endOfWeek(now, { weekStartsOn: 1 });
    const thisWeekSessions = studySessions.filter((ss) => {
      const date = parseISO(ss.startedAt);
      return isWithinInterval(date, { start: weekStart, end: weekEnd });
    });
    const totalMinutes = thisWeekSessions.reduce((acc, ss) => acc + ss.durationMinutes, 0);
    const bySubject = new Map<string, number>();
    for (const ss of thisWeekSessions) {
      const key = ss.subjectId ?? 'general';
      bySubject.set(key, (bySubject.get(key) ?? 0) + ss.durationMinutes);
    }
    const breakdown = Array.from(bySubject.entries())
      .map(([subjectId, minutes]) => ({
        subjectId,
        subject: subjectMap.get(subjectId),
        minutes,
      }))
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 4);

    return {
      totalMinutes,
      sessionCount: thisWeekSessions.length,
      breakdown,
    };
  }, [studySessions, subjectMap]);

  const toggleWeekType = () => {
    updateSettings({ currentWeekType: settings.currentWeekType === 'A' ? 'B' : 'A' });
  };

  const promotionMeta = () => {
    if (!summary || summary.status === 'no_grades') {
      return { label: 'No grades', dotClass: 'bg-zinc-300 dark:bg-zinc-600', textClass: 'text-zinc-700 dark:text-zinc-300' };
    }
    if (summary.status === 'promoted') {
      return { label: 'Promoted', dotClass: 'bg-emerald-500', textClass: 'text-zinc-900 dark:text-zinc-100' };
    }
    if (summary.status === 'at_risk') {
      return { label: 'At risk', dotClass: 'bg-amber-500', textClass: 'text-amber-700 dark:text-amber-400' };
    }
    return { label: 'Failing', dotClass: 'bg-[#D52B1E] dark:bg-[#E5484D]', textClass: 'text-[#D52B1E] dark:text-[#E5484D]' };
  };

  const promo = promotionMeta();

  const compensationRatio =
    summary && summary.requiredSurplus > 0
      ? Math.min(100, Math.round((summary.surplusPoints / summary.requiredSurplus) * 100))
      : 100;

  const ectsRatio =
    summary && summary.ectsAttempted > 0
      ? Math.min(100, Math.round((summary.ectsEarned / summary.ectsAttempted) * 100))
      : 0;

  return (
    <div className="space-y-5">
      {/* Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              {getGreeting(now.getHours())}
            </h1>
            {settings.enableWeekAB && (
              <button
                type="button"
                onClick={toggleWeekType}
                title="Toggle Week A / Week B"
                className="inline-flex items-center rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors cursor-pointer"
              >
                Week {settings.currentWeekType}
              </button>
            )}
          </div>
          <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
            {format(now, 'EEEE, MMM d, yyyy')} &middot; {activeSemester?.name ?? 'No active semester'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenQuickAdd('task')}
            className="inline-flex items-center gap-1.5 h-8 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 px-3 text-xs font-medium transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Task
          </button>
          <button
            type="button"
            onClick={() => onOpenQuickAdd('grade')}
            className="inline-flex items-center gap-1.5 h-8 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] hover:bg-zinc-50 dark:hover:bg-zinc-800/60 text-zinc-700 dark:text-zinc-300 px-2.5 text-xs font-medium transition-colors cursor-pointer"
          >
            <Award className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-300" />
            Grade
          </button>
          <button
            type="button"
            onClick={() => onOpenQuickAdd('slot')}
            className="inline-flex items-center gap-1.5 h-8 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] hover:bg-zinc-50 dark:hover:bg-zinc-800/60 text-zinc-700 dark:text-zinc-300 px-2.5 text-xs font-medium transition-colors cursor-pointer"
          >
            <CalendarClock className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-300" />
            Class
          </button>
        </div>
      </div>

      {/* Horizontal Swiss KPI Strip */}
      <section className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-zinc-300 dark:divide-zinc-700">
          {/* Overall Average */}
          <div className="p-4 border-b border-r lg:border-b-0 border-zinc-300 dark:border-zinc-700">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              Overall Average
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-2xl font-semibold tracking-tight tabular-nums text-zinc-900 dark:text-zinc-100">
                {summary?.overallAverage !== null && summary?.overallAverage !== undefined
                  ? formatGrade(summary.overallAverage, 2)
                  : '—'}
              </span>
              <span className="text-xs text-zinc-600 dark:text-zinc-300 truncate">
                {summary?.overallAverage !== null && summary?.overallAverage !== undefined
                  ? getGradeLabel(summary.overallAverage)
                  : 'No grades'}
              </span>
            </div>
            <div className="mt-1.5 text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
              1.0–6.0 &middot; Pass {activeSemester ? formatGrade(activeSemester.promotionRules.passingGrade, 1) : '4.0'}
            </div>
          </div>

          {/* Promotion Status */}
          <div className="p-4 border-b lg:border-b-0 lg:border-r border-zinc-300 dark:border-zinc-700">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                Promotion
              </span>
              {activeSemester?.promotionRules.useDoubleCompensation && (
                <span className="text-[10px] font-medium text-zinc-600 dark:text-zinc-300 tabular-nums">
                  2&times; rule
                </span>
              )}
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full shrink-0 ${promo.dotClass}`} />
              <span className={`text-lg font-semibold tracking-tight leading-8 ${promo.textClass}`}>
                {promo.label}
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <div className="h-[3px] flex-1 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    summary?.compensationSatisfied
                      ? 'bg-zinc-900 dark:bg-zinc-100'
                      : 'bg-[#D52B1E] dark:bg-[#E5484D]'
                  }`}
                  style={{ width: `${compensationRatio}%` }}
                />
              </div>
              <span className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums shrink-0">
                +{summary ? formatGrade(summary.surplusPoints, 1) : '0.0'}/{summary ? formatGrade(summary.requiredSurplus, 1) : '0.0'}
              </span>
            </div>
          </div>

          {/* ECTS Progress */}
          <div className="p-4 border-r border-zinc-300 dark:border-zinc-700">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              ECTS Progress
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                {summary ? summary.ectsEarned : 0}
              </span>
              <span className="text-xs text-zinc-600 dark:text-zinc-300">
                / {summary ? summary.ectsAttempted : 0} ECTS
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <div className="h-[3px] flex-1 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                <div
                  className="h-full rounded-full bg-zinc-900 dark:bg-zinc-100 transition-all"
                  style={{ width: `${ectsRatio}%` }}
                />
              </div>
              <span className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums shrink-0">
                {semesterSubjects.length} subj
                {summary && summary.manualEcts > 0 ? ` · +${summary.manualEcts}` : ''}
              </span>
            </div>
          </div>

          {/* Weekly Focus */}
          <div className="p-4">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              Weekly Focus
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
              <span className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                {formatDuration(weeklyStudy.totalMinutes)}
              </span>
            </div>
            <div className="mt-1.5 text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
              {weeklyStudy.sessionCount}{' '}
              {weeklyStudy.sessionCount === 1 ? 'session' : 'sessions'} &middot;{' '}
              {summary?.insufficientCount ?? 0}/{activeSemester?.promotionRules.maxInsufficientGrades ?? 2} insuff.
            </div>
          </div>
        </div>

        {/* Hairline summary footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-t border-zinc-300 dark:border-zinc-700 bg-zinc-50/60 dark:bg-zinc-900/40">
          <span className="text-xs text-zinc-600 dark:text-zinc-300 truncate">
            {summary && summary.reasons.length > 0
              ? summary.reasons[0]
              : 'All tracked subjects are on track for promotion.'}
          </span>
          <button
            type="button"
            onClick={() => onNavigate('grades')}
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 shrink-0 cursor-pointer"
          >
            Grades
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </section>

      {/* Main Grid: Today's Classes & Weekly Focus Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Today's Classes */}
        <section className="lg:col-span-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] flex flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-300 dark:border-zinc-700">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Today&apos;s Classes
              </h2>
              <span className="text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
                {todaysClasses.length}
              </span>
              {settings.enableWeekAB && (
                <Badge variant="neutral" size="xs">
                  W{settings.currentWeekType}
                </Badge>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('timetable')}
              className="text-xs font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 inline-flex items-center gap-1 cursor-pointer"
            >
              Timetable
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {activeHoliday && (
            <div className="px-4 py-2.5 border-b border-emerald-500/20 bg-emerald-500/10 dark:bg-emerald-500/15 flex items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-200">
              <span className="font-medium truncate">Holiday: {activeHoliday.title}</span>
              {activeHoliday.endDate && activeHoliday.endDate > activeHoliday.dueDate && (
                <span className="text-[11px] tabular-nums shrink-0 opacity-85">
                  {format(parseISO(activeHoliday.dueDate), 'MMM d')}–
                  {parseISO(activeHoliday.dueDate).getMonth() === parseISO(activeHoliday.endDate).getMonth()
                    ? format(parseISO(activeHoliday.endDate), 'd')
                    : format(parseISO(activeHoliday.endDate), 'MMM d')}
                </span>
              )}
            </div>
          )}

          {todaysClasses.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<CalendarClock className="w-4 h-4" />}
                title={currentDayJs === 0 ? 'No classes on Sunday' : 'No classes today'}
                description={
                  settings.enableWeekAB && currentDayJs !== 0
                    ? `Nothing scheduled for Week ${settings.currentWeekType} (${format(now, 'EEEE')}).`
                    : `No lectures or labs on ${format(now, 'EEEE')}.`
                }
                action={
                  <button
                    type="button"
                    onClick={() => onOpenQuickAdd('slot')}
                    className="text-xs font-medium text-zinc-900 dark:text-zinc-100 underline underline-offset-4 cursor-pointer"
                  >
                    Add class
                  </button>
                }
              />
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 dark:divide-zinc-700/90">
              {todaysClasses.map((slot) => {
                const subject = subjectMap.get(slot.subjectId);
                const isNext = slot.id === nextClassId;
                const isPast = timeToMinutes(slot.endTime) <= currentMinutes;
                const currentAtt = activeSemester
                  ? attendanceRecords.find(
                      (a) =>
                        a.semesterId === activeSemester.id &&
                        a.subjectId === slot.subjectId &&
                        a.scheduleSlotId === slot.id &&
                        a.date === todayIso
                    )
                  : undefined;
                const attButtons: Array<{
                  status: AttendanceStatus;
                  short: string;
                  label: string;
                  activeClass: string;
                }> = [
                  {
                    status: 'present',
                    short: 'P',
                    label: 'Present',
                    activeClass:
                      'bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-500 dark:border-emerald-500',
                  },
                  {
                    status: 'late',
                    short: 'L',
                    label: 'Late',
                    activeClass:
                      'bg-amber-500 text-white border-amber-500 dark:bg-amber-500 dark:border-amber-500',
                  },
                  {
                    status: 'absent',
                    short: 'A',
                    label: 'Absent',
                    activeClass:
                      'bg-[#D52B1E] text-white border-[#D52B1E] dark:bg-[#E5484D] dark:border-[#E5484D]',
                  },
                  {
                    status: 'excused',
                    short: 'E',
                    label: 'Excused',
                    activeClass:
                      'bg-zinc-700 text-white border-zinc-700 dark:bg-zinc-300 dark:text-zinc-900 dark:border-zinc-300',
                  },
                ];
                return (
                  <div
                    key={slot.id}
                    className={`flex items-stretch gap-3.5 px-4 py-3 transition-colors ${
                      isNext
                        ? 'bg-zinc-50/80 dark:bg-zinc-800/35'
                        : isPast && !currentAtt
                          ? 'opacity-65'
                          : 'hover:bg-zinc-50/50 dark:hover:bg-zinc-800/20'
                    }`}
                  >
                    <div
                      className="w-[2px] rounded-full shrink-0"
                      style={{ backgroundColor: subject?.color ?? '#71717a' }}
                    />
                    <div className="w-[4.5rem] shrink-0 tabular-nums whitespace-nowrap flex flex-col justify-center">
                      <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                        {formatTimeHHMM(slot.startTime, settings.timeFormat)}
                      </span>
                      <span className="text-[11px] text-zinc-600 dark:text-zinc-300">
                        {formatTimeHHMM(slot.endTime, settings.timeFormat)}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1 flex flex-col justify-center">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {subject?.name ?? 'Unknown Subject'}
                        </span>
                        {isNext && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] px-1.5 py-0.5 text-[10px] font-medium text-zinc-700 dark:text-zinc-200">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#D52B1E] dark:bg-[#E5484D]" />
                            Next
                          </span>
                        )}
                        {settings.enableWeekAB && slot.weekType !== 'both' && (
                          <Badge variant="neutral" size="xs">
                            W{slot.weekType}
                          </Badge>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300 truncate">
                        {slot.room || subject?.room || 'Room TBD'}
                        {subject?.teacher ? ` · ${subject.teacher}` : ''}
                      </div>
                    </div>
                    {activeSemester && (
                      <div
                        className="flex items-center gap-1 shrink-0"
                        role="group"
                        aria-label={`Attendance for ${subject?.name ?? 'class'}`}
                      >
                        {attButtons.map((btn) => {
                          const isActive = currentAtt?.status === btn.status;
                          return (
                            <button
                              key={btn.status}
                              type="button"
                              title={isActive ? `Clear ${btn.label}` : `Mark ${btn.label}`}
                              aria-label={`${btn.label} for ${subject?.name ?? 'class'}`}
                              aria-pressed={isActive}
                              onClick={() =>
                                upsertSlotAttendance(
                                  activeSemester.id,
                                  slot.subjectId,
                                  slot.id,
                                  todayIso,
                                  isActive ? null : btn.status
                                )
                              }
                              className={`w-6 h-6 rounded-md border text-[10px] font-semibold transition-colors cursor-pointer ${
                                isActive
                                  ? btn.activeClass
                                  : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100'
                              }`}
                            >
                              {btn.short}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Weekly Focus Breakdown */}
        <section className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] flex flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-300 dark:border-zinc-700">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Study Breakdown
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('focus')}
              className="text-xs font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 inline-flex items-center gap-1 cursor-pointer"
            >
              Timer
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="p-4 flex-1 flex flex-col">
            {weeklyStudy.breakdown.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
                <p className="text-xs text-zinc-600 dark:text-zinc-300">
                  No focus sessions logged this week.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('focus')}
                  className="mt-2 text-xs font-medium text-zinc-900 dark:text-zinc-100 underline underline-offset-4 cursor-pointer"
                >
                  Start focus timer
                </button>
              </div>
            ) : (
              <div className="space-y-3.5">
                {weeklyStudy.breakdown.map((entry) => {
                  const pct =
                    weeklyStudy.totalMinutes > 0
                      ? Math.round((entry.minutes / weeklyStudy.totalMinutes) * 100)
                      : 0;
                  return (
                    <div key={entry.subjectId} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-1.5 w-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: entry.subject?.color ?? '#71717a' }}
                          />
                          <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                            {entry.subject?.name ?? 'General Study'}
                          </span>
                        </div>
                        <span className="tabular-nums text-zinc-600 dark:text-zinc-300 shrink-0">
                          {formatDuration(entry.minutes)}
                        </span>
                      </div>
                      <div className="h-[3px] rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: entry.subject?.color ?? '#71717a',
                          }}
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

      {/* Bottom Grid: Upcoming Deadlines & Exam Countdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Upcoming Deadlines */}
        <section className="lg:col-span-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-300 dark:border-zinc-700">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Upcoming Deadlines
              </h2>
              <span className="text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
                {upcomingTasks.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 inline-flex items-center gap-1 cursor-pointer"
            >
              Tasks
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {upcomingTasks.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="All caught up"
                description="No open tasks or deadlines in this semester."
              />
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 dark:divide-zinc-700/90">
              {upcomingTasks.map((task) => {
                const subject = task.subjectId ? subjectMap.get(task.subjectId) : undefined;
                const due = formatDueMeta(task.dueDate);
                return (
                  <div
                    key={task.id}
                    className="flex items-stretch justify-between gap-3 px-4 py-2.5 hover:bg-zinc-50/50 dark:hover:bg-zinc-800/20 transition-colors"
                  >
                    <div className="min-w-0 flex items-stretch gap-3">
                      <div
                        className="w-[2px] rounded-full shrink-0"
                        style={{ backgroundColor: subject?.color ?? '#a1a1aa' }}
                      />
                      <div className="min-w-0 py-0.5">
                        <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {task.title}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-300">
                          <span className="capitalize">{task.type}</span>
                          {subject && (
                            <>
                              <span>&middot;</span>
                              <span className="font-medium text-zinc-600 dark:text-zinc-300">
                                {subject.shortCode}
                              </span>
                            </>
                          )}
                          <span>&middot;</span>
                          <span className="tabular-nums">
                            {task.endDate && task.endDate > task.dueDate
                              ? `${format(parseISO(task.dueDate), 'MMM d')}–${
                                  parseISO(task.dueDate).getMonth() === parseISO(task.endDate).getMonth()
                                    ? format(parseISO(task.endDate), 'd')
                                    : format(parseISO(task.endDate), 'MMM d')
                                }`
                              : format(parseISO(task.dueDate), 'MMM d')}
                          </span>
                          {task.dueTime && (
                            <>
                              <span>&middot;</span>
                              <span className="tabular-nums">
                                {task.dueEndTime
                                  ? formatTimeRange(task.dueTime, task.dueEndTime, settings.timeFormat)
                                  : formatTimeHHMM(task.dueTime, settings.timeFormat)}
                              </span>
                            </>
                          )}
                          {task.room && (
                            <>
                              <span>&middot;</span>
                              <span className="truncate">{task.room}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center shrink-0">
                      <span
                        className={`text-[11px] font-medium tabular-nums ${
                          due.critical
                            ? 'text-[#D52B1E] dark:text-[#E5484D]'
                            : due.soon
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-zinc-600 dark:text-zinc-300'
                        }`}
                      >
                        {due.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Exam Countdowns */}
        <section className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-300 dark:border-zinc-700">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Upcoming Exams
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('subjects')}
              className="text-xs font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 inline-flex items-center gap-1 cursor-pointer"
            >
              Subjects
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {upcomingExams.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="No upcoming exams"
                description="Add an exam task to track countdowns."
              />
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 dark:divide-zinc-700/90">
              {upcomingExams.map((exam) => {
                const subject = exam.subjectId ? subjectMap.get(exam.subjectId) : undefined;
                const days = differenceInCalendarDays(parseISO(exam.dueDate), now);
                const urgent = days <= 3;
                return (
                  <div
                    key={exam.id}
                    className="flex items-stretch justify-between gap-3 px-4 py-3"
                  >
                    <div className="flex items-stretch gap-3 min-w-0">
                      <div
                        className="w-[2px] rounded-full shrink-0"
                        style={{ backgroundColor: urgent ? '#D52B1E' : subject?.color ?? '#a1a1aa' }}
                      />
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-600 dark:text-zinc-300">
                          {subject?.shortCode ?? 'EXAM'}
                        </div>
                        <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {exam.title}
                        </div>
                        <div className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums mt-0.5 truncate">
                          {format(parseISO(exam.dueDate), 'EEE, MMM d')}
                          {exam.dueTime
                            ? ` · ${
                                exam.dueEndTime
                                  ? formatTimeRange(exam.dueTime, exam.dueEndTime, settings.timeFormat)
                                  : formatTimeHHMM(exam.dueTime, settings.timeFormat)
                              }`
                            : ''}
                          {exam.room ? ` · ${exam.room}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 flex flex-col justify-center">
                      <div
                        className={`text-lg font-semibold tabular-nums leading-none ${
                          urgent
                            ? 'text-[#D52B1E] dark:text-[#E5484D]'
                            : 'text-zinc-900 dark:text-zinc-100'
                        }`}
                      >
                        {days < 0 ? `${Math.abs(days)}d` : `${days}d`}
                      </div>
                      <div className="text-[10px] text-zinc-600 dark:text-zinc-300 mt-1">
                        {days < 0 ? 'overdue' : 'left'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
