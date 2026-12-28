import React, { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  Pencil,
  Plus,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { useAppStore } from '../store/useAppStore';
import { calculateSubjectAttendance } from '../lib/swiss';
import { formatTimeRange } from '../lib/timeFormat';
import type { AttendanceRecord, AttendanceStatus } from '../types/models';
import { Badge, ConfirmDialog, EmptyState, Modal } from '../components/common';

const STATUS_META: Record<
  AttendanceStatus,
  { label: string; short: string; badgeVariant: 'success' | 'warning' | 'danger' | 'neutral'; activeClass: string }
> = {
  present: {
    label: 'Present',
    short: 'P',
    badgeVariant: 'success',
    activeClass: 'bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-500 dark:border-emerald-500',
  },
  late: {
    label: 'Late',
    short: 'L',
    badgeVariant: 'warning',
    activeClass: 'bg-amber-500 text-white border-amber-500 dark:bg-amber-500 dark:border-amber-500',
  },
  absent: {
    label: 'Absent',
    short: 'A',
    badgeVariant: 'danger',
    activeClass: 'bg-[#D52B1E] text-white border-[#D52B1E] dark:bg-[#E5484D] dark:border-[#E5484D]',
  },
  excused: {
    label: 'Excused',
    short: 'E',
    badgeVariant: 'neutral',
    activeClass: 'bg-zinc-700 text-white border-zinc-700 dark:bg-zinc-300 dark:text-zinc-900 dark:border-zinc-300',
  },
};

const TARGET_OPTIONS = [75, 80, 85, 90, 100];

const INPUT_CLASS =
  'w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] px-3 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-zinc-400 dark:focus:ring-zinc-600';
const LABEL_CLASS = 'block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1';

export function AttendancePage() {
  const semesters = useAppStore((s) => s.semesters);
  const activeSemesterId = useAppStore((s) => s.activeSemesterId);
  const subjects = useAppStore((s) => s.subjects);
  const scheduleSlots = useAppStore((s) => s.scheduleSlots);
  const attendanceRecords = useAppStore((s) => s.attendanceRecords);
  const settings = useAppStore((s) => s.settings);

  const addAttendanceRecord = useAppStore((s) => s.addAttendanceRecord);
  const updateAttendanceRecord = useAppStore((s) => s.updateAttendanceRecord);
  const deleteAttendanceRecord = useAppStore((s) => s.deleteAttendanceRecord);
  const upsertSlotAttendance = useAppStore((s) => s.upsertSlotAttendance);
  const updateSubject = useAppStore((s) => s.updateSubject);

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

  const semesterRecords = useMemo(
    () => attendanceRecords.filter((r) => r.semesterId === activeSemester?.id),
    [attendanceRecords, activeSemester]
  );

  const overallSummary = useMemo(
    () => calculateSubjectAttendance(semesterRecords, 80),
    [semesterRecords]
  );

  const now = new Date();
  const todayIso = format(now, 'yyyy-MM-dd');
  const todayDay = now.getDay(); // 0=Sun, 1=Mon..6=Sat

  const todaysClasses = useMemo(() => {
    if (!activeSemester || todayDay === 0) return [];
    return scheduleSlots
      .filter((slot) => {
        if (slot.semesterId !== activeSemester.id) return false;
        if (slot.dayOfWeek !== todayDay) return false;
        if (!settings.enableWeekAB) return true;
        return slot.weekType === 'both' || slot.weekType === settings.currentWeekType;
      })
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [scheduleSlots, activeSemester, todayDay, settings.enableWeekAB, settings.currentWeekType]);

  // Filters
  const [filterSubject, setFilterSubject] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');

  const filteredHistory = useMemo(() => {
    return semesterRecords
      .filter((rec) => {
        if (filterSubject !== 'all' && rec.subjectId !== filterSubject) return false;
        if (filterStatus !== 'all' && rec.status !== filterStatus) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [semesterRecords, filterSubject, filterStatus]);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AttendanceRecord | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [subjectId, setSubjectId] = useState('');
  const [date, setDate] = useState(todayIso);
  const [status, setStatus] = useState<AttendanceStatus>('present');
  const [notes, setNotes] = useState('');

  const openAddModal = () => {
    setEditingRecord(null);
    setFormError(null);
    setSubjectId(semesterSubjects[0]?.id ?? '');
    setDate(todayIso);
    setStatus('present');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (rec: AttendanceRecord) => {
    setEditingRecord(rec);
    setFormError(null);
    setSubjectId(rec.subjectId);
    setDate(rec.date);
    setStatus(rec.status);
    setNotes(rec.notes ?? '');
    setModalOpen(true);
  };

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeSemester) return;
    if (!subjectId) {
      setFormError('Please select a subject.');
      return;
    }
    if (!date) {
      setFormError('Please select a date.');
      return;
    }

    if (editingRecord) {
      updateAttendanceRecord(editingRecord.id, {
        subjectId,
        date,
        status,
        notes: notes.trim() || undefined,
      });
    } else {
      addAttendanceRecord({
        semesterId: activeSemester.id,
        subjectId,
        date,
        status,
        notes: notes.trim() || undefined,
      });
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Attendance
          </h1>
          <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300">
            {activeSemester?.name ?? 'No active semester'} &middot; Excused absences do not lower your rate
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          disabled={semesterSubjects.length === 0}
          className="inline-flex items-center justify-center gap-1.5 h-8 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 px-3 text-xs font-medium transition-colors disabled:opacity-45 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          Log Attendance
        </button>
      </div>

      {/* KPI Strip */}
      <section className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-zinc-300 dark:divide-zinc-700">
          <div className="p-4 border-b border-r lg:border-b-0 border-zinc-300 dark:border-zinc-700">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              Overall Rate
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                {overallSummary.rate !== null ? `${overallSummary.rate.toFixed(1)}%` : '—'}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
              {overallSummary.attended}/{overallSummary.counted} counted classes
            </div>
          </div>

          <div className="p-4 border-b lg:border-b-0 lg:border-r border-zinc-300 dark:border-zinc-700">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              Present / Late
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-2xl font-semibold tracking-tight text-emerald-700 dark:text-emerald-400">
                {overallSummary.present}
              </span>
              <span className="text-xs text-amber-600 dark:text-amber-400">
                / {overallSummary.late} late
              </span>
            </div>
            <div className="mt-1 text-[11px] text-zinc-600 dark:text-zinc-300">
              Counted as attended
            </div>
          </div>

          <div className="p-4 border-r border-zinc-300 dark:border-zinc-700">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              Absent
            </div>
            <div className="mt-1.5 tabular-nums">
              <span
                className={`text-2xl font-semibold tracking-tight ${
                  overallSummary.absent > 0
                    ? 'text-[#D52B1E] dark:text-[#E5484D]'
                    : 'text-zinc-900 dark:text-zinc-100'
                }`}
              >
                {overallSummary.absent}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-zinc-600 dark:text-zinc-300">
              Unexcused absences
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              Excused
            </div>
            <div className="mt-1.5 tabular-nums">
              <span className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                {overallSummary.excused}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-zinc-600 dark:text-zinc-300">
              Excluded from rate
            </div>
          </div>
        </div>
      </section>

      {/* Today's Classes Quick Check-In */}
      {todaysClasses.length > 0 && activeSemester && (
        <section className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-300 dark:border-zinc-700">
            <div className="flex items-center gap-2">
              <CalendarCheck2 className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Today&apos;s Check-In
              </h2>
              <span className="text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
                {format(now, 'EEE, MMM d')}
              </span>
            </div>
          </div>

          <div className="divide-y divide-zinc-200 dark:divide-zinc-700/90">
            {todaysClasses.map((slot) => {
              const subject = subjectMap.get(slot.subjectId);
              const existing = semesterRecords.find(
                (r) =>
                  r.subjectId === slot.subjectId &&
                  r.scheduleSlotId === slot.id &&
                  r.date === todayIso
              );
              return (
                <div
                  key={slot.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex items-stretch gap-3 min-w-0">
                    <div
                      className="w-[2px] rounded-full shrink-0"
                      style={{ backgroundColor: subject?.color ?? '#71717a' }}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {subject?.name ?? 'Unknown Subject'}
                      </div>
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
                        {formatTimeRange(slot.startTime, slot.endTime, settings.timeFormat)}
                        {(slot.room || subject?.room) ? ` · ${slot.room || subject?.room}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {(['present', 'late', 'absent', 'excused'] as AttendanceStatus[]).map((st) => {
                      const meta = STATUS_META[st];
                      const active = existing?.status === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() =>
                            upsertSlotAttendance(
                              activeSemester.id,
                              slot.subjectId,
                              slot.id,
                              todayIso,
                              active ? null : st
                            )
                          }
                          aria-pressed={active}
                          className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? meta.activeClass
                              : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100'
                          }`}
                        >
                          {meta.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* By Subject Overview */}
      <section className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-300 dark:border-zinc-700">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            By Subject
          </h2>
          <span className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
            {semesterSubjects.length} {semesterSubjects.length === 1 ? 'subject' : 'subjects'}
          </span>
        </div>

        {semesterSubjects.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<UserCheck className="w-4 h-4" />}
              title="No subjects yet"
              description="Add subjects first to start tracking your attendance per course."
            />
          </div>
        ) : (
          <div className="divide-y divide-zinc-200 dark:divide-zinc-700/90">
            {semesterSubjects.map((subject) => {
              const target = subject.minAttendancePercent ?? 80;
              const records = semesterRecords.filter((r) => r.subjectId === subject.id);
              const stats = calculateSubjectAttendance(records, target);
              const barWidth = stats.rate !== null ? Math.min(100, stats.rate) : 0;
              const barColor =
                stats.status === 'below'
                  ? 'bg-[#D52B1E] dark:bg-[#E5484D]'
                  : stats.status === 'at_risk'
                    ? 'bg-amber-500'
                    : 'bg-zinc-900 dark:bg-zinc-100';

              return (
                <div key={subject.id} className="px-4 py-3.5 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: subject.color }}
                      />
                      <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {subject.name}
                      </span>
                      <span className="text-[11px] text-zinc-600 dark:text-zinc-300 shrink-0">
                        {subject.shortCode}
                      </span>
                      {stats.status === 'good' && (
                        <Badge variant="success" size="xs">
                          On Track
                        </Badge>
                      )}
                      {stats.status === 'at_risk' && (
                        <Badge variant="warning" size="xs">
                          At Risk
                        </Badge>
                      )}
                      {stats.status === 'below' && (
                        <Badge variant="danger" size="xs">
                          Below Target
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-300">
                        <span>Target</span>
                        <select
                          aria-label={`Target attendance for ${subject.name}`}
                          value={target}
                          onChange={(e) =>
                            updateSubject(subject.id, {
                              minAttendancePercent: Number(e.target.value),
                            })
                          }
                          className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] px-1.5 py-0.5 text-[11px] tabular-nums text-zinc-800 dark:text-zinc-200"
                        >
                          {TARGET_OPTIONS.map((pct) => (
                            <option key={pct} value={pct}>
                              {pct}%
                            </option>
                          ))}
                        </select>
                      </label>

                      <span className="w-14 text-right text-sm font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                        {stats.rate !== null ? `${stats.rate.toFixed(1)}%` : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="h-[3px] rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
                    <span>
                      P {stats.present} · L {stats.late} · A {stats.absent} · E {stats.excused}
                    </span>
                    <span>
                      {stats.status === 'none'
                        ? 'No records logged'
                        : stats.rate !== null && stats.rate >= target
                          ? stats.remainingAbsencesAllowed > 0
                            ? `Can miss ${stats.remainingAbsencesAllowed} more ${
                                stats.remainingAbsencesAllowed === 1 ? 'class' : 'classes'
                              }`
                            : 'No spare absences left'
                          : target >= 100
                            ? 'Target is 100% attendance'
                            : `Need ${stats.classesNeededToRecover} present in a row for ${target}%`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Attendance History */}
      <section className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3 border-b border-zinc-300 dark:border-zinc-700">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            History
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by subject"
              value={filterSubject}
              onChange={(e) => setFilterSubject(e.target.value)}
              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] px-2.5 py-1 text-xs text-zinc-700 dark:text-zinc-300"
            >
              <option value="all">All Subjects</option>
              {semesterSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shortCode} — {s.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by status"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] px-2.5 py-1 text-xs text-zinc-700 dark:text-zinc-300"
            >
              <option value="all">All Statuses</option>
              <option value="present">Present</option>
              <option value="late">Late</option>
              <option value="absent">Absent</option>
              <option value="excused">Excused</option>
            </select>
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No attendance records"
              description={
                semesterRecords.length === 0
                  ? 'Mark today’s classes above or click Log Attendance to add a past entry.'
                  : 'No records match your current filters.'
              }
            />
          </div>
        ) : (
          <div className="divide-y divide-zinc-200 dark:divide-zinc-700/90">
            {filteredHistory.map((rec) => {
              const subject = subjectMap.get(rec.subjectId);
              const meta = STATUS_META[rec.status];
              return (
                <div
                  key={rec.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-zinc-50/50 dark:hover:bg-zinc-800/20 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-20 text-xs text-zinc-600 dark:text-zinc-300 tabular-nums shrink-0">
                      {format(parseISO(rec.date), 'MMM d, yyyy')}
                    </span>
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: subject?.color ?? '#71717a' }}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {subject?.name ?? 'Unknown Subject'}
                        </div>
                        {rec.notes && (
                          <div className="text-[11px] text-zinc-600 dark:text-zinc-300 truncate">
                            {rec.notes}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant={meta.badgeVariant} size="xs">
                      {meta.label}
                    </Badge>
                    <button
                      type="button"
                      onClick={() => openEditModal(rec)}
                      aria-label="Edit attendance record"
                      className="p-1.5 rounded-md text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(rec)}
                      aria-label="Delete attendance record"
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

      {/* Add / Edit Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingRecord ? 'Edit Attendance' : 'Log Attendance'}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-3.5 py-1.5 rounded-md text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="attendance-form"
              className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 transition-colors cursor-pointer"
            >
              {editingRecord ? 'Save Changes' : 'Save'}
            </button>
          </>
        }
      >
        <form id="attendance-form" onSubmit={handleSave} className="space-y-3.5">
          {formError && (
            <div className="rounded-md bg-[#D52B1E]/10 border border-[#D52B1E]/25 text-[#D52B1E] dark:bg-[#E5484D]/15 dark:border-[#E5484D]/30 dark:text-[#E5484D] px-3 py-2 text-xs">
              {formError}
            </div>
          )}

          <div>
            <label className={LABEL_CLASS}>Subject</label>
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className={INPUT_CLASS}
            >
              {semesterSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shortCode} — {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLASS}>Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
                className={INPUT_CLASS}
              >
                <option value="present">Present</option>
                <option value="late">Late</option>
                <option value="absent">Absent</option>
                <option value="excused">Excused</option>
              </select>
            </div>
          </div>

          <div>
            <label className={LABEL_CLASS}>Notes (optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Medical certificate"
              className={INPUT_CLASS}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteAttendanceRecord(deleteTarget.id);
        }}
        title="Delete Attendance Record"
        message="This will remove the attendance record from your history and recalculate your attendance rate."
        confirmLabel="Delete"
        variant="danger"
      />
    </div>
  );
}
