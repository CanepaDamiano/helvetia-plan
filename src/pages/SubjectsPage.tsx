import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { generateId, useAppStore } from '../store/useAppStore';
import { calculateSubjectAverage, formatGrade } from '../lib/swiss';
import type { GradeCategory, Subject, SwissRoundingMode } from '../types/models';
import { Badge, ConfirmDialog, EmptyState, Modal } from '../components/common';

const COLOR_PRESETS = [
  '#D52B1E', // Swiss Red
  '#2563EB', // Cobalt
  '#0D9488', // Teal
  '#7C3AED', // Violet
  '#D97706', // Amber
  '#059669', // Emerald
  '#DB2777', // Magenta
  '#52525B', // Zinc
];

const ROUNDING_LABEL: Record<SwissRoundingMode, string> = {
  half: '0.5',
  quarter: '0.25',
  tenth: '0.1',
  exact: '0.01',
};

export function SubjectsPage() {
  const semesters = useAppStore((s) => s.semesters);
  const activeSemesterId = useAppStore((s) => s.activeSemesterId);
  const subjects = useAppStore((s) => s.subjects);
  const grades = useAppStore((s) => s.grades);
  const addSubject = useAppStore((s) => s.addSubject);
  const updateSubject = useAppStore((s) => s.updateSubject);
  const deleteSubject = useAppStore((s) => s.deleteSubject);

  const activeSemester = useMemo(
    () => semesters.find((s) => s.id === activeSemesterId) ?? semesters[0],
    [semesters, activeSemesterId]
  );

  const semesterSubjects = useMemo(
    () => subjects.filter((s) => s.semesterId === activeSemester?.id),
    [subjects, activeSemester]
  );

  const totalEcts = useMemo(
    () => semesterSubjects.reduce((sum, s) => sum + s.ects, 0),
    [semesterSubjects]
  );
  const manualEcts =
    activeSemester?.manualEcts && activeSemester.manualEcts > 0 ? activeSemester.manualEcts : 0;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Subject | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [color, setColor] = useState(COLOR_PRESETS[0]);
  const [teacher, setTeacher] = useState('');
  const [room, setRoom] = useState('');
  const [ects, setEcts] = useState('4');
  const [coefficient, setCoefficient] = useState('1');
  const [roundingOverride, setRoundingOverride] = useState<'' | SwissRoundingMode>('');
  const [targetGrade, setTargetGrade] = useState('4.5');
  const [notes, setNotes] = useState('');
  const [categories, setCategories] = useState<GradeCategory[]>([]);

  const totalCategoryWeight = useMemo(
    () => categories.reduce((sum, cat) => sum + (Number.isFinite(cat.weight) ? cat.weight : 0), 0),
    [categories]
  );

  const openAddModal = () => {
    setEditingSubject(null);
    setFormError(null);
    setName('');
    setShortCode('');
    setColor(COLOR_PRESETS[semesterSubjects.length % COLOR_PRESETS.length]);
    setTeacher('');
    setRoom('');
    setEcts('4');
    setCoefficient('1');
    setRoundingOverride('');
    setTargetGrade('4.5');
    setNotes('');
    setCategories([
      { id: generateId('cat'), name: 'Exams', weight: 70 },
      { id: generateId('cat'), name: 'Assignments & Labs', weight: 30 },
    ]);
    setModalOpen(true);
  };

  const openEditModal = (subject: Subject) => {
    setEditingSubject(subject);
    setFormError(null);
    setName(subject.name);
    setShortCode(subject.shortCode);
    setColor(subject.color);
    setTeacher(subject.teacher);
    setRoom(subject.room);
    setEcts(String(subject.ects));
    setCoefficient(String(subject.coefficient));
    setRoundingOverride(subject.roundingOverride ?? '');
    setTargetGrade(subject.targetGrade !== undefined ? String(subject.targetGrade) : '');
    setNotes(subject.notes);
    setCategories(subject.categories.map((c) => ({ ...c })));
    setModalOpen(true);
  };

  const addCategory = () => {
    setCategories((prev) => [...prev, { id: generateId('cat'), name: '', weight: 0 }]);
  };

  const updateCategory = (id: string, patch: Partial<GradeCategory>) => {
    setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const removeCategory = (id: string) => {
    setCategories((prev) => prev.filter((c) => c.id !== id));
  };

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    if (!name.trim()) {
      setFormError('Please enter a subject name.');
      return;
    }
    const cleanCode = shortCode.trim().toUpperCase() || name.trim().slice(0, 4).toUpperCase();
    const parsedEcts = Math.max(0, Number(ects) || 0);
    const parsedCoeff = Math.max(0.1, Number(coefficient) || 1);
    const parsedTarget =
      targetGrade.trim() !== '' ? Math.min(6, Math.max(1, Number(targetGrade))) : undefined;
    const cleanCategories = categories
      .filter((c) => c.name.trim().length > 0)
      .map((c) => ({ ...c, name: c.name.trim(), weight: Math.max(0, Number(c.weight) || 0) }));

    const payload = {
      semesterId: activeSemesterId,
      name: name.trim(),
      shortCode: cleanCode,
      color,
      teacher: teacher.trim(),
      room: room.trim(),
      ects: parsedEcts,
      coefficient: parsedCoeff,
      roundingOverride: roundingOverride || undefined,
      targetGrade: Number.isFinite(parsedTarget) ? parsedTarget : undefined,
      notes: notes.trim(),
      categories: cleanCategories,
    };

    if (editingSubject) {
      updateSubject(editingSubject.id, payload);
    } else {
      addSubject(payload);
    }
    setModalOpen(false);
  };

  const inputClass =
    'w-full rounded-md border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-[#09090B] px-3 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-400 dark:focus:ring-zinc-600 focus:border-zinc-400 dark:focus:border-zinc-600';
  const labelClass = 'block text-xs font-medium text-zinc-600 dark:text-zinc-300 mb-1';

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Subjects
          </h1>
          <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
            {semesterSubjects.length} {semesterSubjects.length === 1 ? 'subject' : 'subjects'} &middot;{' '}
            {totalEcts + manualEcts} ECTS
            {manualEcts > 0 ? ` (${manualEcts} manual)` : ''} &middot;{' '}
            {activeSemester?.name ?? 'No active semester'}
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 h-8 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 px-3 text-xs font-medium transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Subject
        </button>
      </div>

      {/* Subject Grid */}
      {semesterSubjects.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="w-4 h-4" />}
          title="No subjects yet"
          description={`Add subjects for ${activeSemester?.name ?? 'this semester'} to track classes, tasks, and grades.`}
          action={
            <button
              type="button"
              onClick={openAddModal}
              className="h-8 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 px-3 text-xs font-medium cursor-pointer"
            >
              Add Subject
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {semesterSubjects.map((subject) => {
            const avg = calculateSubjectAverage(
              subject,
              grades,
              activeSemester?.roundingMode ?? 'quarter',
              false,
              activeSemester?.promotionRules.passingGrade ?? 4.0
            );
            const target = subject.targetGrade ?? 4.5;
            const current = avg.roundedAverage;
            const progressPct =
              current !== null ? Math.min(100, Math.max(0, Math.round(((current - 1) / 5) * 100))) : 0;
            const targetPct = Math.min(100, Math.max(0, Math.round(((target - 1) / 5) * 100)));

            const statusDot =
              avg.status === 'pass'
                ? 'bg-emerald-500'
                : avg.status === 'borderline'
                  ? 'bg-amber-500'
                  : avg.status === 'fail'
                    ? 'bg-[#D52B1E] dark:bg-[#E5484D]'
                    : 'bg-zinc-300 dark:bg-zinc-600';

            const statusLabel =
              avg.status === 'none'
                ? 'No grades'
                : avg.status === 'pass'
                  ? 'Passing'
                  : avg.status === 'borderline'
                    ? 'Borderline'
                    : 'Insufficient';

            const metaParts = [subject.teacher, subject.room].filter(Boolean);

            return (
              <div
                key={subject.id}
                className="group relative rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] overflow-hidden flex flex-col"
              >
                {/* Sharp 2px top color bar */}
                <div className="h-[2px] w-full" style={{ backgroundColor: subject.color }} />

                <div className="p-4 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
                        <span className="font-semibold tracking-wide text-zinc-700 dark:text-zinc-300">
                          {subject.shortCode}
                        </span>
                        <span>&middot;</span>
                        <span>
                          {subject.ects} ECTS &middot; &times;{subject.coefficient}
                        </span>
                      </div>
                      <h2 className="mt-1 text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {subject.name}
                      </h2>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => openEditModal(subject)}
                        aria-label={`Edit ${subject.name}`}
                        className="p-1.5 rounded-md text-zinc-600 hover:text-zinc-800 hover:bg-zinc-100 dark:hover:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(subject)}
                        aria-label={`Delete ${subject.name}`}
                        className="p-1.5 rounded-md text-zinc-600 hover:text-[#D52B1E] hover:bg-[#D52B1E]/10 dark:hover:text-[#E5484D] dark:hover:bg-[#E5484D]/15 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {metaParts.length > 0 && (
                    <div className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-300 truncate">
                      {metaParts.join(' · ')}
                    </div>
                  )}

                  {/* Swiss Average & Target */}
                  <div className="mt-4 pt-3.5 border-t border-zinc-100 dark:border-zinc-700/90 space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-2">
                        <span
                          className={`text-2xl font-semibold tracking-tight tabular-nums ${
                            avg.status === 'fail'
                              ? 'text-[#D52B1E] dark:text-[#E5484D]'
                              : 'text-zinc-900 dark:text-zinc-100'
                          }`}
                        >
                          {current !== null ? formatGrade(current, 2) : '—'}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                          <span className={`h-1.5 w-1.5 rounded-full ${statusDot}`} />
                          {statusLabel}
                        </span>
                      </div>

                      {subject.targetGrade !== undefined && (
                        <span className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums shrink-0">
                          Target {formatGrade(subject.targetGrade, 2)}
                        </span>
                      )}
                    </div>

                    <div className="relative h-[3px] w-full rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-visible">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${progressPct}%`,
                          backgroundColor: avg.status === 'fail' ? '#D52B1E' : subject.color,
                        }}
                      />
                      <div
                        title={`Target: ${formatGrade(target, 2)}`}
                        className="absolute -top-[3px] w-[1.5px] h-[9px] bg-zinc-500 dark:bg-zinc-300"
                        style={{ left: `${targetPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Quiet categories & rounding metadata */}
                  {(subject.categories.length > 0 || subject.roundingOverride) && (
                    <div className="mt-3 text-[11px] text-zinc-600 dark:text-zinc-300 truncate tabular-nums">
                      {subject.categories.map((c) => `${c.name} ${c.weight}%`).join(' · ')}
                      {subject.categories.length > 0 && subject.roundingOverride ? ' · ' : ''}
                      {subject.roundingOverride
                        ? `Round ${ROUNDING_LABEL[subject.roundingOverride]}`
                        : ''}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Subject Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingSubject ? 'Edit Subject' : 'Add Subject'}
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
              form="subject-form"
              className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 cursor-pointer"
            >
              {editingSubject ? 'Save' : 'Create Subject'}
            </button>
          </>
        }
      >
        {formError && (
          <div className="mb-3 rounded-md border border-[#D52B1E]/30 bg-[#D52B1E]/5 px-3 py-2 text-xs text-[#D52B1E] dark:text-[#E5484D]">
            {formError}
          </div>
        )}

        <form id="subject-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className={labelClass}>Subject Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Linear Algebra"
                className={inputClass}
                autoFocus
              />
            </div>
            <div>
              <label className={labelClass}>Short Code</label>
              <input
                type="text"
                maxLength={8}
                value={shortCode}
                onChange={(e) => setShortCode(e.target.value.toUpperCase())}
                placeholder="MATH"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Accent Color</label>
            <div className="flex flex-wrap gap-2">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setColor(preset)}
                  aria-label={`Select color ${preset}`}
                  className={`h-6 w-6 rounded-md transition-transform cursor-pointer ${
                    color === preset
                      ? 'ring-2 ring-offset-2 ring-zinc-900 dark:ring-zinc-100 dark:ring-offset-[#131316]'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: preset }}
                />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Teacher / Professor</label>
              <input
                type="text"
                value={teacher}
                onChange={(e) => setTeacher(e.target.value)}
                placeholder="e.g., Prof. Keller"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Default Room</label>
              <input
                type="text"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder="e.g., HG E-3"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className={labelClass}>ECTS Credits</label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={ects}
                onChange={(e) => setEcts(e.target.value)}
                className={`${inputClass} tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Coefficient</label>
              <input
                type="number"
                min={0.1}
                step={0.1}
                value={coefficient}
                onChange={(e) => setCoefficient(e.target.value)}
                className={`${inputClass} tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Target Grade</label>
              <input
                type="number"
                min={1}
                max={6}
                step={0.25}
                value={targetGrade}
                onChange={(e) => setTargetGrade(e.target.value)}
                placeholder="5.0"
                className={`${inputClass} tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Rounding Override</label>
              <select
                value={roundingOverride}
                onChange={(e) => setRoundingOverride(e.target.value as '' | SwissRoundingMode)}
                className={inputClass}
              >
                <option value="">Semester default</option>
                <option value="half">0.5 (half)</option>
                <option value="quarter">0.25 (quarter)</option>
                <option value="tenth">0.1 (tenth)</option>
                <option value="exact">Exact (0.01)</option>
              </select>
            </div>
          </div>

          {/* Weighted Grade Categories */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                Grade Categories
              </label>
              <div className="flex items-center gap-2">
                <Badge
                  variant={
                    categories.length === 0 || Math.abs(totalCategoryWeight - 100) < 0.01
                      ? 'success'
                      : 'warning'
                  }
                  size="xs"
                >
                  Total {totalCategoryWeight}%
                </Badge>
                <button
                  type="button"
                  onClick={addCategory}
                  className="text-xs font-medium text-zinc-900 dark:text-zinc-100 underline underline-offset-4 cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>

            {categories.length === 0 ? (
              <div className="text-xs text-zinc-600 dark:text-zinc-300 rounded-md border border-dashed border-zinc-300 dark:border-zinc-700 px-3 py-2">
                No categories — grades are weighted individually.
              </div>
            ) : (
              <div className="space-y-2">
                {categories.map((cat) => (
                  <div key={cat.id} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={cat.name}
                      onChange={(e) => updateCategory(cat.id, { name: e.target.value })}
                      placeholder="Category (e.g., Midterm)"
                      className={inputClass}
                    />
                    <div className="relative w-20 shrink-0">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={cat.weight}
                        onChange={(e) =>
                          updateCategory(cat.id, { weight: Number(e.target.value) || 0 })
                        }
                        className={`${inputClass} pr-6 tabular-nums`}
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-600">
                        %
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeCategory(cat.id)}
                      aria-label="Remove category"
                      className="p-1.5 text-zinc-600 hover:text-[#D52B1E] dark:hover:text-[#E5484D] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className={labelClass}>Course Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Syllabus links, office hours, exam rules..."
              className={inputClass}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteSubject(deleteTarget.id);
        }}
        title="Delete subject?"
        message={`Deleting "${deleteTarget?.name ?? ''}" will also delete all grades and schedule slots linked to it.`}
        confirmLabel="Delete Subject"
      />
    </div>
  );
}
