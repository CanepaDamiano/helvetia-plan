import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { formatHourLabel, formatTimeHHMM, formatTimeRange } from '../lib/timeFormat';
import type { ScheduleSlot, WeekType } from '../types/models';
import { Badge, ConfirmDialog, EmptyState, Modal } from '../components/common';

type WeekFilter = 'current' | 'all' | 'A' | 'B';

const DAY_LABELS: Array<{ value: 1 | 2 | 3 | 4 | 5 | 6; full: string; short: string }> = [
  { value: 1, full: 'Monday', short: 'Mon' },
  { value: 2, full: 'Tuesday', short: 'Tue' },
  { value: 3, full: 'Wednesday', short: 'Wed' },
  { value: 4, full: 'Thursday', short: 'Thu' },
  { value: 5, full: 'Friday', short: 'Fri' },
  { value: 6, full: 'Saturday', short: 'Sat' },
];

const HOUR_HEIGHT = 60; // px per hour

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function weekTypesCompatible(a: WeekType, b: WeekType): boolean {
  return a === 'both' || b === 'both' || a === b;
}

function findConflictingSlotIds(slots: ScheduleSlot[], enableWeekAB: boolean): Set<string> {
  const conflicts = new Set<string>();
  for (let i = 0; i < slots.length; i += 1) {
    for (let j = i + 1; j < slots.length; j += 1) {
      const a = slots[i];
      const b = slots[j];
      if (a.dayOfWeek !== b.dayOfWeek) continue;
      if (enableWeekAB && !weekTypesCompatible(a.weekType, b.weekType)) continue;
      const startA = timeToMinutes(a.startTime);
      const endA = timeToMinutes(a.endTime);
      const startB = timeToMinutes(b.startTime);
      const endB = timeToMinutes(b.endTime);
      if (startA < endB && startB < endA) {
        conflicts.add(a.id);
        conflicts.add(b.id);
      }
    }
  }
  return conflicts;
}

export function TimetablePage() {
  const activeSemesterId = useAppStore((s) => s.activeSemesterId);
  const subjects = useAppStore((s) => s.subjects);
  const scheduleSlots = useAppStore((s) => s.scheduleSlots);
  const settings = useAppStore((s) => s.settings);
  const addScheduleSlot = useAppStore((s) => s.addScheduleSlot);
  const updateScheduleSlot = useAppStore((s) => s.updateScheduleSlot);
  const deleteScheduleSlot = useAppStore((s) => s.deleteScheduleSlot);

  const [weekFilter, setWeekFilter] = useState<WeekFilter>('current');
  const todayJs = new Date().getDay();
  const [mobileDay, setMobileDay] = useState<1 | 2 | 3 | 4 | 5 | 6>(
    todayJs >= 1 && todayJs <= 6 ? (todayJs as 1 | 2 | 3 | 4 | 5 | 6) : 1
  );

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<ScheduleSlot | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ScheduleSlot | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [subjectId, setSubjectId] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [startTime, setStartTime] = useState('08:30');
  const [endTime, setEndTime] = useState('10:00');
  const [room, setRoom] = useState('');
  const [weekType, setWeekType] = useState<WeekType>('both');

  const semesterSubjects = useMemo(
    () => subjects.filter((s) => s.semesterId === activeSemesterId),
    [subjects, activeSemesterId]
  );

  const subjectMap = useMemo(() => {
    const map = new Map<string, (typeof subjects)[number]>();
    for (const s of subjects) map.set(s.id, s);
    return map;
  }, [subjects]);

  const visibleDays = settings.showWeekendSaturday ? DAY_LABELS : DAY_LABELS.slice(0, 5);
  const effectiveMobileDay =
    !settings.showWeekendSaturday && mobileDay === 6 ? 1 : mobileDay;

  const startHour = Math.min(Math.max(settings.timetableStartHour, 6), 12);
  const endHour = Math.max(Math.min(settings.timetableEndHour, 23), startHour + 4);
  const hours = useMemo(() => {
    const list: number[] = [];
    for (let h = startHour; h <= endHour; h += 1) list.push(h);
    return list;
  }, [startHour, endHour]);

  const filteredSlots = useMemo(() => {
    const activeWeek = weekFilter === 'current' ? settings.currentWeekType : weekFilter;
    return scheduleSlots.filter((slot) => {
      if (slot.semesterId !== activeSemesterId) return false;
      if (!settings.showWeekendSaturday && slot.dayOfWeek === 6) return false;
      if (!settings.enableWeekAB || activeWeek === 'all') return true;
      return slot.weekType === 'both' || slot.weekType === activeWeek;
    });
  }, [
    scheduleSlots,
    activeSemesterId,
    weekFilter,
    settings.enableWeekAB,
    settings.currentWeekType,
    settings.showWeekendSaturday,
  ]);

  const conflictIds = useMemo(
    () => findConflictingSlotIds(filteredSlots, settings.enableWeekAB),
    [filteredSlots, settings.enableWeekAB]
  );

  const openAddModal = (presetDay?: 1 | 2 | 3 | 4 | 5 | 6, presetHour?: number) => {
    setEditingSlot(null);
    setFormError(null);
    const firstSubject = semesterSubjects[0];
    setSubjectId(firstSubject?.id ?? '');
    setDayOfWeek(presetDay ?? effectiveMobileDay);
    const sHour = presetHour ?? 8;
    setStartTime(`${String(sHour).padStart(2, '0')}:00`);
    setEndTime(`${String(Math.min(sHour + 1, 23)).padStart(2, '0')}:30`);
    setRoom(firstSubject?.room ?? '');
    setWeekType('both');
    setModalOpen(true);
  };

  const openEditModal = (slot: ScheduleSlot) => {
    setEditingSlot(slot);
    setFormError(null);
    setSubjectId(slot.subjectId);
    setDayOfWeek(slot.dayOfWeek);
    setStartTime(slot.startTime);
    setEndTime(slot.endTime);
    setRoom(slot.room ?? '');
    setWeekType(slot.weekType);
    setModalOpen(true);
  };

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    if (!subjectId) {
      setFormError('Please select a subject.');
      return;
    }
    if (startTime >= endTime) {
      setFormError('End time must be after start time.');
      return;
    }

    const payload = {
      semesterId: activeSemesterId,
      subjectId,
      dayOfWeek,
      startTime,
      endTime,
      room: room.trim() || undefined,
      weekType: settings.enableWeekAB ? weekType : 'both',
    };

    if (editingSlot) {
      updateScheduleSlot(editingSlot.id, payload);
    } else {
      addScheduleSlot(payload);
    }
    setModalOpen(false);
  };

  const totalHeight = (endHour - startHour) * HOUR_HEIGHT;

  const inputClass =
    'w-full rounded-md border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-[#09090B] px-3 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-400 dark:focus:ring-zinc-600 focus:border-zinc-400 dark:focus:border-zinc-600';
  const labelClass = 'block text-xs font-medium text-zinc-600 dark:text-zinc-300 mb-1';

  const filterButtons: Array<{ id: WeekFilter; label: string }> = [
    { id: 'current', label: `Current (W${settings.currentWeekType})` },
    { id: 'all', label: 'All' },
    { id: 'A', label: 'Week A' },
    { id: 'B', label: 'Week B' },
  ];

  const mobileSlots = useMemo(
    () =>
      filteredSlots
        .filter((s) => s.dayOfWeek === effectiveMobileDay)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [filteredSlots, effectiveMobileDay]
  );

  const daySpanLabel = settings.showWeekendSaturday ? 'Mon–Sat' : 'Mon–Fri';

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Timetable
          </h1>
          <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
            {daySpanLabel} &middot; {formatHourLabel(startHour, settings.timeFormat)}–{formatHourLabel(endHour, settings.timeFormat)} &middot;{' '}
            {filteredSlots.length} {filteredSlots.length === 1 ? 'class' : 'classes'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {conflictIds.size > 0 && (
            <Badge variant="danger" size="sm">
              <AlertTriangle className="w-3 h-3" />
              {conflictIds.size} overlap{conflictIds.size === 1 ? '' : 's'}
            </Badge>
          )}
          {settings.enableWeekAB && (
            <div className="inline-flex items-center gap-0.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-100/80 dark:bg-zinc-900 p-0.5">
              {filterButtons.map((btn) => {
                const active = weekFilter === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => setWeekFilter(btn.id)}
                    className={`rounded-[5px] px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#1A1A1F] text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-600'
                        : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-200 border border-transparent'
                    }`}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>
          )}
          <button
            type="button"
            onClick={() => openAddModal()}
            className="inline-flex items-center gap-1.5 h-8 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 px-3 text-xs font-medium transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Class
          </button>
        </div>
      </div>

      {/* Mobile Day Switcher + Agenda View */}
      <div className="md:hidden space-y-3">
        <div
          className="grid gap-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] p-1"
          style={{ gridTemplateColumns: `repeat(${visibleDays.length}, minmax(0, 1fr))` }}
        >
          {visibleDays.map((day) => {
            const active = effectiveMobileDay === day.value;
            const isToday = todayJs === day.value;
            const count = filteredSlots.filter((s) => s.dayOfWeek === day.value).length;
            return (
              <button
                key={day.value}
                type="button"
                onClick={() => setMobileDay(day.value)}
                className={`flex flex-col items-center rounded-md py-1.5 px-1 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
                }`}
              >
                <span className="inline-flex items-center gap-1">
                  {day.short}
                  {isToday && (
                    <span
                      className={`h-1 w-1 rounded-full ${
                        active ? 'bg-[#E5484D]' : 'bg-[#D52B1E] dark:bg-[#E5484D]'
                      }`}
                    />
                  )}
                </span>
                <span
                  className={`text-[10px] mt-0.5 tabular-nums ${
                    active ? 'text-white/70 dark:text-zinc-600' : 'text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {mobileSlots.length === 0 ? (
          <EmptyState
            icon={<Calendar className="w-4 h-4" />}
            title={`No classes on ${visibleDays.find((d) => d.value === effectiveMobileDay)?.full}`}
            description="Add a lecture or lab to this day."
            action={
              <button
                type="button"
                onClick={() => openAddModal(effectiveMobileDay)}
                className="text-xs font-medium text-zinc-900 dark:text-zinc-100 underline underline-offset-4 cursor-pointer"
              >
                Add class
              </button>
            }
          />
        ) : (
          <div className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] divide-y divide-zinc-200 dark:divide-zinc-700/90 overflow-hidden">
            {mobileSlots.map((slot) => {
              const subject = subjectMap.get(slot.subjectId);
              const isConflict = conflictIds.has(slot.id);
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => openEditModal(slot)}
                  className="w-full text-left flex items-stretch gap-3 px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/30 transition-colors cursor-pointer"
                >
                  <div
                    className="w-[2px] rounded-full shrink-0"
                    style={{ backgroundColor: isConflict ? '#D52B1E' : subject?.color ?? '#71717a' }}
                  />
                  <div className="w-[4.5rem] shrink-0 tabular-nums whitespace-nowrap">
                    <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      {formatTimeHHMM(slot.startTime, settings.timeFormat)}
                    </div>
                    <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                      {formatTimeHHMM(slot.endTime, settings.timeFormat)}
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {subject?.name ?? 'Unknown Subject'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isConflict && (
                          <AlertTriangle className="w-3.5 h-3.5 text-[#D52B1E] dark:text-[#E5484D]" />
                        )}
                        {settings.enableWeekAB && slot.weekType !== 'both' && (
                          <Badge variant="neutral" size="xs">
                            W{slot.weekType}
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300 truncate">
                      {subject?.shortCode ?? 'CLS'}
                      {slot.room || subject?.room ? ` · ${slot.room || subject?.room}` : ''}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Desktop Architectural Weekly Grid */}
      <div className="hidden md:block rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[760px]">
            {/* Day Header Row */}
            <div
              className="grid border-b border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-[#111114]"
              style={{
                gridTemplateColumns: `56px repeat(${visibleDays.length}, minmax(0, 1fr))`,
              }}
            >
              <div className="py-2.5 text-[10px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300 border-r border-zinc-300 dark:border-zinc-700 flex items-center justify-center">
                Hr
              </div>
              {visibleDays.map((day) => {
                const isToday = todayJs === day.value;
                return (
                  <div
                    key={day.value}
                    className={`py-2.5 px-3 flex items-center justify-center gap-1.5 border-r last:border-r-0 border-zinc-300 dark:border-zinc-700 ${
                      isToday ? 'bg-white dark:bg-[#16161A]' : ''
                    }`}
                  >
                    {isToday && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#D52B1E] dark:bg-[#E5484D]" />
                    )}
                    <span
                      className={`text-xs tracking-tight ${
                        isToday
                          ? 'font-semibold text-zinc-950 dark:text-zinc-50'
                          : 'font-medium text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {day.full}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Grid Body */}
            <div
              className="grid relative"
              style={{
                gridTemplateColumns: `56px repeat(${visibleDays.length}, minmax(0, 1fr))`,
              }}
            >
              {/* Time Labels Column */}
              <div
                className="relative border-r border-zinc-300 dark:border-zinc-700 bg-zinc-50/40 dark:bg-[#111114]/80"
                style={{ height: totalHeight }}
              >
                {hours.slice(0, -1).map((hour) => (
                  <div
                    key={hour}
                    className="absolute inset-x-0 pr-2 text-right text-[10px] font-medium tabular-nums whitespace-nowrap text-zinc-600 dark:text-zinc-300"
                    style={{ top: (hour - startHour) * HOUR_HEIGHT + 4 }}
                  >
                    {formatHourLabel(hour, settings.timeFormat)}
                  </div>
                ))}
              </div>

              {/* Day Columns */}
              {visibleDays.map((day) => {
                const daySlots = filteredSlots.filter((s) => s.dayOfWeek === day.value);
                return (
                  <div
                    key={day.value}
                    className="relative border-r last:border-r-0 border-zinc-300 dark:border-zinc-700"
                    style={{ height: totalHeight }}
                  >
                    {/* Clickable Hairline Hour Rows */}
                    {hours.slice(0, -1).map((hour) => (
                      <div
                        key={hour}
                        onClick={() => openAddModal(day.value, hour)}
                        title={`Add class on ${day.full} at ${formatHourLabel(hour, settings.timeFormat)}`}
                        className="absolute inset-x-0 border-b border-zinc-100 dark:border-zinc-800/70 hover:bg-zinc-50/80 dark:hover:bg-zinc-800/25 transition-colors cursor-pointer"
                        style={{
                          top: (hour - startHour) * HOUR_HEIGHT,
                          height: HOUR_HEIGHT,
                        }}
                      />
                    ))}

                    {/* Restrained Class Blocks */}
                    {daySlots.map((slot) => {
                      const subject = subjectMap.get(slot.subjectId);
                      const sMin = timeToMinutes(slot.startTime);
                      const eMin = timeToMinutes(slot.endTime);
                      const top = ((sMin - startHour * 60) / 60) * HOUR_HEIGHT;
                      const height = Math.max(30, ((eMin - sMin) / 60) * HOUR_HEIGHT);
                      const isConflict = conflictIds.has(slot.id);
                      const accentColor = isConflict ? '#D52B1E' : subject?.color ?? '#52525b';

                      if (top + height < 0 || top > totalHeight) return null;

                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(slot);
                          }}
                          style={{
                            top: Math.max(1, top + 1),
                            height: Math.max(28, height - 2),
                            borderLeftColor: accentColor,
                            backgroundColor: isConflict ? '#D52B1E14' : `${accentColor}12`,
                          }}
                          className={`absolute inset-x-1 text-left rounded-[4px] border-l-2 px-2 py-1 overflow-hidden cursor-pointer transition-colors hover:z-20 flex flex-col justify-start ${
                            isConflict
                              ? 'border border-[#D52B1E]/50 z-10'
                              : 'border border-zinc-200/60 dark:border-zinc-700 hover:border-zinc-400/80 dark:hover:border-zinc-600'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1 w-full">
                            <div className="min-w-0">
                              <div className="text-[11px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 truncate leading-tight">
                                {subject?.shortCode ?? 'CLS'}
                              </div>
                              <div className="text-[11px] text-zinc-600 dark:text-zinc-300 truncate leading-tight mt-0.5">
                                {subject?.name}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {isConflict && (
                                <AlertTriangle
                                  className="w-3 h-3 text-[#D52B1E] dark:text-[#E5484D]"
                                  aria-label="Schedule overlap detected"
                                />
                              )}
                              {settings.enableWeekAB && slot.weekType !== 'both' && (
                                <span className="rounded-[3px] px-1 py-px text-[9px] font-medium bg-white/80 dark:bg-zinc-900/80 text-zinc-600 dark:text-zinc-300 border border-zinc-200/60 dark:border-zinc-700/60">
                                  W{slot.weekType}
                                </span>
                              )}
                            </div>
                          </div>

                          {height >= 54 && (
                            <div className="mt-auto pt-1 flex items-center justify-between gap-1 text-[10px] text-zinc-600 dark:text-zinc-300 w-full">
                              <span className="tabular-nums truncate">
                                {formatTimeRange(slot.startTime, slot.endTime, settings.timeFormat)}
                              </span>
                              <span className="truncate">{slot.room || subject?.room || ''}</span>
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Add / Edit Slot Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingSlot ? 'Edit Class' : 'Add Class'}
        size="md"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <div>
              {editingSlot && (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteTarget(editingSlot);
                    setModalOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#D52B1E] dark:text-[#E5484D] hover:bg-[#D52B1E]/10 dark:hover:bg-[#E5484D]/15 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="slot-form"
                className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 cursor-pointer"
              >
                {editingSlot ? 'Save' : 'Add Class'}
              </button>
            </div>
          </div>
        }
      >
        {formError && (
          <div className="mb-3 rounded-md border border-[#D52B1E]/30 bg-[#D52B1E]/5 px-3 py-2 text-xs text-[#D52B1E] dark:text-[#E5484D]">
            {formError}
          </div>
        )}
        <form id="slot-form" onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className={labelClass}>Subject</label>
            <select
              value={subjectId}
              onChange={(e) => {
                const id = e.target.value;
                setSubjectId(id);
                const found = semesterSubjects.find((s) => s.id === id);
                if (found && !room) setRoom(found.room);
              }}
              className={inputClass}
            >
              {semesterSubjects.length === 0 && <option value="">No subjects available</option>}
              {semesterSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shortCode} — {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className={settings.enableWeekAB ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
            <div>
              <label className={labelClass}>Day</label>
              <select
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6)}
                className={inputClass}
              >
                {DAY_LABELS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.full}
                  </option>
                ))}
              </select>
            </div>
            {settings.enableWeekAB && (
              <div>
                <label className={labelClass}>Week Pattern</label>
                <select
                  value={weekType}
                  onChange={(e) => setWeekType(e.target.value as WeekType)}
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
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className={`${inputClass} tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>End Time</label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className={`${inputClass} tabular-nums`}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Room (optional)</label>
            <input
              type="text"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              placeholder="e.g., ETH HG E-3"
              className={inputClass}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteScheduleSlot(deleteTarget.id);
        }}
        title="Delete class slot?"
        message="This will remove the scheduled class from your timetable. Your subject and grades will not be affected."
        confirmLabel="Delete"
      />
    </div>
  );
}
