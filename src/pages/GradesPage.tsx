import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  FlaskConical,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { format } from 'date-fns';
import { useAppStore } from '../store/useAppStore';
import {
  calculateNeededGrade,
  calculateSemesterSummary,
  formatGrade,
  getGradeLabel,
} from '../lib/swiss';
import type { GradeEntry, Subject, SwissRoundingMode } from '../types/models';
import { Badge, ConfirmDialog, EmptyState, Modal } from '../components/common';

function gradeValueColorClass(value: number, passingGrade = 4.0): string {
  if (value < passingGrade) return 'text-[#D52B1E] dark:text-[#E5484D]';
  if (value >= 5.0) return 'text-zinc-900 dark:text-zinc-100';
  return 'text-zinc-700 dark:text-zinc-300';
}

const ROUNDING_LABEL: Record<SwissRoundingMode, string> = {
  half: '0.5',
  quarter: '0.25',
  tenth: '0.1',
  exact: '0.01',
};

const INPUT_CLASS =
  'w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] px-3 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-400 dark:focus:ring-zinc-600 transition-colors';

interface GradeFormState {
  subjectId: string;
  categoryId: string;
  title: string;
  value: string;
  weight: string;
  date: string;
  pointsEarned: string;
  pointsMax: string;
  notes: string;
  isWhatIf: boolean;
}

const createDefaultForm = (subjectId: string, isWhatIf = false): GradeFormState => ({
  subjectId,
  categoryId: '',
  title: '',
  value: '5.0',
  weight: '1',
  date: format(new Date(), 'yyyy-MM-dd'),
  pointsEarned: '',
  pointsMax: '',
  notes: '',
  isWhatIf,
});

export function GradesPage() {
  const semesters = useAppStore((s) => s.semesters);
  const activeSemesterId = useAppStore((s) => s.activeSemesterId);
  const subjects = useAppStore((s) => s.subjects);
  const grades = useAppStore((s) => s.grades);
  const addGrade = useAppStore((s) => s.addGrade);
  const updateGrade = useAppStore((s) => s.updateGrade);
  const deleteGrade = useAppStore((s) => s.deleteGrade);
  const updateSemester = useAppStore((s) => s.updateSemester);

  const activeSemester = useMemo(
    () => semesters.find((s) => s.id === activeSemesterId) ?? semesters[0],
    [semesters, activeSemesterId]
  );

  const semesterSubjects = useMemo(
    () => (activeSemester ? subjects.filter((s) => s.semesterId === activeSemester.id) : []),
    [subjects, activeSemester]
  );

  const [includeWhatIf, setIncludeWhatIf] = useState(true);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGrade, setEditingGrade] = useState<GradeEntry | null>(null);
  const [form, setForm] = useState<GradeFormState>(() =>
    createDefaultForm(semesterSubjects[0]?.id ?? '')
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GradeEntry | null>(null);
  const [editingManualEcts, setEditingManualEcts] = useState(false);
  const [manualEctsInput, setManualEctsInput] = useState('0');

  // "What Do I Need?" inline solver state
  const [solverSubjectId, setSolverSubjectId] = useState<string>('');
  const [solverTarget, setSolverTarget] = useState<string>('4.0');
  const [solverWeight, setSolverWeight] = useState<string>('1');
  const [solverCategoryId, setSolverCategoryId] = useState<string>('');

  const effectiveSolverSubjectId = useMemo(() => {
    if (solverSubjectId && semesterSubjects.some((s) => s.id === solverSubjectId)) {
      return solverSubjectId;
    }
    return semesterSubjects[0]?.id ?? '';
  }, [solverSubjectId, semesterSubjects]);

  const solverSubject = useMemo(
    () => semesterSubjects.find((s) => s.id === effectiveSolverSubjectId),
    [semesterSubjects, effectiveSolverSubjectId]
  );

  const summary = useMemo(() => {
    if (!activeSemester) return null;
    return calculateSemesterSummary(activeSemester, subjects, grades, includeWhatIf);
  }, [activeSemester, subjects, grades, includeWhatIf]);

  const totalWhatIfInSemester = useMemo(() => {
    const ids = new Set(semesterSubjects.map((s) => s.id));
    return grades.filter((g) => ids.has(g.subjectId) && g.isWhatIf).length;
  }, [semesterSubjects, grades]);

  const solverResult = useMemo(() => {
    if (!activeSemester || !solverSubject) return null;
    const target = Number.parseFloat(solverTarget);
    const weight = Number.parseFloat(solverWeight);
    if (!Number.isFinite(target) || !Number.isFinite(weight)) return null;
    return calculateNeededGrade(
      solverSubject,
      grades,
      target,
      weight,
      activeSemester.roundingMode,
      solverCategoryId || undefined
    );
  }, [activeSemester, solverSubject, grades, solverTarget, solverWeight, solverCategoryId]);

  const selectedFormSubject = useMemo(
    () => semesterSubjects.find((s) => s.id === form.subjectId),
    [semesterSubjects, form.subjectId]
  );

  const toggleExpanded = (subjectId: string) => {
    setExpandedIds((prev) => ({ ...prev, [subjectId]: !(prev[subjectId] ?? true) }));
  };

  const openAddModal = (subjectId?: string, defaultWhatIf = false) => {
    const targetSubjectId = subjectId ?? semesterSubjects[0]?.id ?? '';
    setEditingGrade(null);
    setForm(createDefaultForm(targetSubjectId, defaultWhatIf));
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (grade: GradeEntry) => {
    setEditingGrade(grade);
    setForm({
      subjectId: grade.subjectId,
      categoryId: grade.categoryId ?? '',
      title: grade.title,
      value: String(grade.value),
      weight: String(grade.weight),
      date: grade.date.slice(0, 10),
      pointsEarned: grade.pointsEarned !== undefined ? String(grade.pointsEarned) : '',
      pointsMax: grade.pointsMax !== undefined ? String(grade.pointsMax) : '',
      notes: grade.notes ?? '',
      isWhatIf: Boolean(grade.isWhatIf),
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveGrade = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.subjectId) {
      setFormError('Please select a subject.');
      return;
    }
    const title = form.title.trim();
    if (!title) {
      setFormError('Please enter a grade title.');
      return;
    }
    const value = Number.parseFloat(form.value);
    if (!Number.isFinite(value) || value < 1 || value > 6) {
      setFormError('Grade must be between 1.0 and 6.0 on the Swiss scale.');
      return;
    }
    const weight = Number.parseFloat(form.weight);
    if (!Number.isFinite(weight) || weight <= 0) {
      setFormError('Weight must be greater than 0.');
      return;
    }

    const earnedNum = form.pointsEarned.trim() ? Number.parseFloat(form.pointsEarned) : undefined;
    const maxNum = form.pointsMax.trim() ? Number.parseFloat(form.pointsMax) : undefined;

    if (earnedNum !== undefined && (!Number.isFinite(earnedNum) || earnedNum < 0)) {
      setFormError('Points earned must be a non-negative number.');
      return;
    }
    if (maxNum !== undefined && (!Number.isFinite(maxNum) || maxNum <= 0)) {
      setFormError('Max points must be greater than 0.');
      return;
    }

    const payload: Omit<GradeEntry, 'id'> = {
      subjectId: form.subjectId,
      categoryId: form.categoryId || undefined,
      title,
      value: Math.round(value * 100) / 100,
      weight,
      date: form.date || format(new Date(), 'yyyy-MM-dd'),
      pointsEarned: earnedNum,
      pointsMax: maxNum,
      notes: form.notes.trim() || undefined,
      isWhatIf: form.isWhatIf,
    };

    if (editingGrade) {
      updateGrade(editingGrade.id, payload);
    } else {
      addGrade(payload);
    }
    setModalOpen(false);
  };

  const handleSolverSubjectChange = (newSubjectId: string) => {
    setSolverSubjectId(newSubjectId);
    setSolverCategoryId('');
    const subj = semesterSubjects.find((s) => s.id === newSubjectId);
    if (subj?.targetGrade) {
      setSolverTarget(String(subj.targetGrade));
    } else if (activeSemester) {
      setSolverTarget(String(activeSemester.promotionRules.passingGrade));
    }
  };

  if (!activeSemester || !summary) {
    return (
      <EmptyState
        title="No active semester"
        description="Create a semester in Settings to start tracking your Swiss 1.0–6.0 grades."
      />
    );
  }

  const rules = activeSemester.promotionRules;
  const maxBarValue = Math.max(summary.requiredSurplus, summary.surplusPoints, 1);
  const surplusPct = Math.min(100, (summary.surplusPoints / maxBarValue) * 100);
  const requiredPct = Math.min(100, (summary.requiredSurplus / maxBarValue) * 100);

  const statusBadge =
    summary.status === 'promoted' ? (
      <Badge variant="success" dot size="sm">
        Promoted
      </Badge>
    ) : summary.status === 'at_risk' ? (
      <Badge variant="warning" dot size="sm">
        At Risk
      </Badge>
    ) : summary.status === 'failing' ? (
      <Badge variant="danger" dot size="sm">
        Failing
      </Badge>
    ) : (
      <Badge variant="neutral" size="sm">
        No Grades
      </Badge>
    );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Grades
          </h1>
          <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5 tabular-nums">
            {activeSemester.name} · Scale 1.0–6.0 · Rounding {ROUNDING_LABEL[activeSemester.roundingMode]}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIncludeWhatIf((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-dashed transition-colors cursor-pointer ${
              includeWhatIf
                ? 'border-amber-400/80 bg-amber-50/70 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300'
                : 'border-zinc-300 bg-white text-zinc-600 hover:text-zinc-900 dark:border-zinc-700 dark:bg-[#16161A] dark:text-zinc-300 dark:hover:text-zinc-200'
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span>What-If: {includeWhatIf ? 'On' : 'Off'}</span>
            {totalWhatIfInSemester > 0 && (
              <span className="tabular-nums text-[11px] opacity-80">({totalWhatIfInSemester})</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => openAddModal()}
            disabled={semesterSubjects.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Grade
          </button>
        </div>
      </div>

      {/* Top Swiss Summary Ledger Panel */}
      <section className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-zinc-300 dark:divide-zinc-700">
          {/* Overall Average */}
          <div className="p-4 lg:col-span-2 flex flex-col justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              Average
            </span>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span
                className={`text-2xl font-semibold tabular-nums tracking-tight leading-none ${
                  summary.overallAverage !== null
                    ? gradeValueColorClass(summary.overallAverage, rules.passingGrade)
                    : 'text-zinc-600'
                }`}
              >
                {summary.overallAverage !== null ? formatGrade(summary.overallAverage) : '—'}
              </span>
              <span className="text-[11px] text-zinc-600 tabular-nums">/ 6.00</span>
            </div>
            <span className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-1">
              {summary.overallAverage !== null ? getGradeLabel(summary.overallAverage) : 'No grades'}
            </span>
          </div>

          {/* Promotion Status */}
          <div className="p-4 lg:col-span-2 flex flex-col justify-between border-l border-zinc-300 dark:border-zinc-700 lg:border-l-0">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              Promotion
            </span>
            <div className="mt-2">{statusBadge}</div>
            <span className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-1 tabular-nums">
              Pass ≥ {formatGrade(rules.passingGrade)}
            </span>
          </div>

          {/* Compensation Progress Bar */}
          <div className="col-span-2 lg:col-span-5 p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                {rules.useDoubleCompensation ? 'Surplus vs. 2× Deficit' : 'Surplus vs. Deficit'}
              </span>
              <span
                className={`text-xs font-medium tabular-nums ${
                  summary.compensationSatisfied
                    ? 'text-zinc-900 dark:text-zinc-100'
                    : 'text-[#D52B1E] dark:text-[#E5484D]'
                }`}
              >
                +{formatGrade(summary.surplusPoints)} / {formatGrade(summary.requiredSurplus)} req.
              </span>
            </div>

            <div className="relative h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-visible my-3">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  summary.compensationSatisfied
                    ? 'bg-zinc-900 dark:bg-zinc-200'
                    : 'bg-[#D52B1E] dark:bg-[#E5484D]'
                }`}
                style={{ width: `${surplusPct}%` }}
              />
              {summary.requiredSurplus > 0 && (
                <div
                  className="absolute -top-1 -bottom-1 w-px bg-zinc-900 dark:bg-zinc-100"
                  style={{ left: `${requiredPct}%` }}
                  title={`Required surplus: ${formatGrade(summary.requiredSurplus)}`}
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
              <span>Deficit: {formatGrade(summary.deficitPoints)}</span>
              <span>
                Insufficient: {summary.insufficientCount} / {rules.maxInsufficientGrades}
              </span>
              <span>{rules.useEctsWeighting ? 'ECTS weighted' : 'Coeff. weighted'}</span>
            </div>
          </div>

          {/* ECTS */}
          <div className="col-span-2 lg:col-span-3 p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                Credits (ECTS)
              </span>
              {activeSemester && !editingManualEcts && (
                <button
                  type="button"
                  onClick={() => {
                    setManualEctsInput(String(summary.manualEcts));
                    setEditingManualEcts(true);
                  }}
                  title="Add or edit manual/exempted ECTS credits"
                  className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                >
                  {summary.manualEcts > 0 ? (
                    <>
                      <Pencil className="w-2.5 h-2.5" />
                      Edit
                    </>
                  ) : (
                    <>
                      <Plus className="w-2.5 h-2.5" />
                      Manual
                    </>
                  )}
                </button>
              )}
            </div>

            {editingManualEcts && activeSemester ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = manualEctsInput.trim() === '' ? 0 : Number.parseFloat(manualEctsInput);
                  if (Number.isFinite(parsed) && parsed >= 0) {
                    updateSemester(activeSemester.id, { manualEcts: parsed });
                  }
                  setEditingManualEcts(false);
                }}
                className="mt-2 flex items-center gap-1.5"
              >
                <input
                  type="number"
                  min={0}
                  max={180}
                  step={0.5}
                  autoFocus
                  aria-label="Manual or exempted ECTS credits"
                  value={manualEctsInput}
                  onChange={(e) => setManualEctsInput(e.target.value)}
                  className="w-20 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] px-2 py-1 text-xs tabular-nums text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-zinc-400 dark:focus:ring-zinc-600"
                />
                <button
                  type="submit"
                  aria-label="Save manual ECTS"
                  className="p-1 rounded-md bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white cursor-pointer"
                >
                  <Check className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  aria-label="Cancel manual ECTS edit"
                  onClick={() => setEditingManualEcts(false)}
                  className="p-1 rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </form>
            ) : (
              <div className="mt-2 flex items-baseline gap-1.5 tabular-nums">
                <span className="text-2xl font-semibold tracking-tight leading-none text-zinc-900 dark:text-zinc-100">
                  {summary.ectsEarned}
                </span>
                <span className="text-xs text-zinc-600">/ {summary.ectsAttempted} attempted</span>
              </div>
            )}
            <span
              className={`text-[11px] mt-1 tabular-nums ${
                summary.insufficientCount > rules.maxInsufficientGrades
                  ? 'text-[#D52B1E] dark:text-[#E5484D]'
                  : 'text-zinc-600 dark:text-zinc-300'
              }`}
            >
              {summary.subjectResults.length} subject{summary.subjectResults.length === 1 ? '' : 's'}
              {summary.manualEcts > 0 ? ` · +${summary.manualEcts} manual` : ''}
            </span>
          </div>
        </div>

        {/* Hairline reasons strip */}
        {summary.reasons.length > 0 && (
          <div className="border-t border-zinc-300 dark:border-zinc-700 px-4 py-2.5 bg-zinc-50/70 dark:bg-[#111114] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
            {summary.reasons.map((reason, idx) => (
              <span
                key={idx}
                className={
                  summary.status === 'failing'
                    ? 'text-[#D52B1E] dark:text-[#E5484D]'
                    : summary.status === 'at_risk'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-zinc-600 dark:text-zinc-300'
                }
              >
                {reason}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Inline "What Do I Need?" Solver */}
      <section className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] p-4">
        <div className="flex flex-col lg:flex-row lg:items-end gap-3">
          <div className="lg:w-44 shrink-0 self-start lg:self-center">
            <h2 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              What Do I Need?
            </h2>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-0.5">
              Target grade solver
            </p>
          </div>

          {semesterSubjects.length === 0 ? (
            <p className="text-xs text-zinc-600 dark:text-zinc-300">
              Add subjects first to use the solver.
            </p>
          ) : (
            <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
              <div className={solverSubject && solverSubject.categories.length > 0 ? 'lg:col-span-3' : 'lg:col-span-4'}>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                  Subject
                </label>
                <select
                  value={effectiveSolverSubjectId}
                  onChange={(e) => handleSolverSubjectChange(e.target.value)}
                  className={INPUT_CLASS}
                >
                  {semesterSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shortCode} — {s.name}
                    </option>
                  ))}
                </select>
              </div>

              {solverSubject && solverSubject.categories.length > 0 && (
                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                    Category
                  </label>
                  <select
                    value={solverCategoryId}
                    onChange={(e) => setSolverCategoryId(e.target.value)}
                    className={INPUT_CLASS}
                  >
                    <option value="">Overall</option>
                    {solverSubject.categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name} ({cat.weight}%)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                  Target Avg
                </label>
                <input
                  type="number"
                  min={1}
                  max={6}
                  step={0.05}
                  value={solverTarget}
                  onChange={(e) => setSolverTarget(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                  Weight
                </label>
                <input
                  type="number"
                  min={0.1}
                  step={0.1}
                  value={solverWeight}
                  onChange={(e) => setSolverWeight(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>

              <div
                className={`${
                  solverSubject && solverSubject.categories.length > 0
                    ? 'lg:col-span-3'
                    : 'lg:col-span-4'
                } rounded-md border px-3 py-1.5 flex items-center gap-2.5 min-h-[34px] ${
                  solverResult?.achievable
                    ? 'border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900'
                    : 'border-[#D52B1E]/30 bg-[#D52B1E]/5 dark:border-[#E5484D]/30 dark:bg-[#E5484D]/10'
                }`}
              >
                {solverResult ? (
                  <>
                    <span
                      className={`text-base font-semibold tabular-nums shrink-0 ${
                        solverResult.achievable
                          ? 'text-zinc-900 dark:text-zinc-100'
                          : 'text-[#D52B1E] dark:text-[#E5484D]'
                      }`}
                    >
                      {formatGrade(solverResult.neededGrade)}
                    </span>
                    <span className="text-[11px] leading-tight text-zinc-600 dark:text-zinc-300">
                      {solverResult.message}
                    </span>
                  </>
                ) : (
                  <span className="text-[11px] text-zinc-600 dark:text-zinc-300">
                    Enter valid target &amp; weight.
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Expandable Subject Gradebook Ledger */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
            Subject Gradebook
          </h2>
          {semesterSubjects.length > 0 && (
            <span className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
              {semesterSubjects.length} subject{semesterSubjects.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        {summary.subjectResults.length === 0 ? (
          <EmptyState
            title="No subjects in this semester"
            description="Create subjects in the Subjects page to start recording grades."
          />
        ) : (
          <div className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] divide-y divide-zinc-300 dark:divide-zinc-700 overflow-hidden">
            {summary.subjectResults.map(({ subject, average, deficit, surplus, isInsufficient }) => {
              const isExpanded = expandedIds[subject.id] ?? true;
              const subjectGrades = grades
                .filter((g) => g.subjectId === subject.id)
                .sort((a, b) => b.date.localeCompare(a.date));
              const effectiveRounding = subject.roundingOverride ?? activeSemester.roundingMode;

              return (
                <div key={subject.id}>
                  {/* Subject Row Header */}
                  <button
                    type="button"
                    onClick={() => toggleExpanded(subject.id)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-zinc-600 shrink-0">
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </span>
                      <span
                        className="w-0.5 h-7 rounded-full shrink-0"
                        style={{ backgroundColor: subject.color }}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-medium tabular-nums text-zinc-600 dark:text-zinc-300">
                            {subject.shortCode}
                          </span>
                          <h3 className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                            {subject.name}
                          </h3>
                          {isInsufficient && (
                            <Badge variant="danger" size="xs">
                              −{formatGrade(deficit)}
                            </Badge>
                          )}
                          {!isInsufficient && surplus > 0 && (
                            <Badge variant="neutral" size="xs">
                              +{formatGrade(surplus)}
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-0.5 tabular-nums">
                          {subject.ects} ECTS · Coeff. {subject.coefficient} · {average.gradeCount}{' '}
                          grade{average.gradeCount === 1 ? '' : 's'}
                          {average.whatIfCount > 0 ? ` (${average.whatIfCount} what-if)` : ''} ·
                          Rounding {ROUNDING_LABEL[effectiveRounding]}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <div
                        className={`text-base font-semibold leading-none ${
                          average.roundedAverage !== null
                            ? gradeValueColorClass(average.roundedAverage, rules.passingGrade)
                            : 'text-zinc-600'
                        }`}
                      >
                        {average.roundedAverage !== null
                          ? formatGrade(average.roundedAverage)
                          : '—'}
                      </div>
                      <div className="text-[11px] text-zinc-600 mt-1">
                        {average.rawAverage !== null
                          ? `raw ${formatGrade(average.rawAverage, 3)}`
                          : 'no grades'}
                      </div>
                    </div>
                  </button>

                  {/* Expanded Gradebook Content */}
                  {isExpanded && (
                    <div className="border-t border-zinc-300 dark:border-zinc-700/90 bg-zinc-50/40 dark:bg-[#111114]/80">
                      {/* Category Breakdown Strip */}
                      {average.categoryBreakdown.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200/70 dark:divide-zinc-700/90 border-b border-zinc-300 dark:border-zinc-700/90">
                          {average.categoryBreakdown.map((cat) => (
                            <div
                              key={cat.categoryId}
                              className="px-4 py-2 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-medium text-zinc-700 dark:text-zinc-300 truncate block">
                                  {cat.name}
                                </span>
                                <span className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
                                  {cat.weight}% · {cat.gradeCount}{' '}
                                  {cat.gradeCount === 1 ? 'entry' : 'entries'}
                                </span>
                              </div>
                              <span
                                className={`font-semibold tabular-nums ${
                                  cat.average !== null
                                    ? gradeValueColorClass(cat.average, rules.passingGrade)
                                    : 'text-zinc-600'
                                }`}
                              >
                                {cat.average !== null ? formatGrade(cat.average) : '—'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Grades Ledger Table */}
                      {subjectGrades.length === 0 ? (
                        <div className="px-4 py-3 text-xs text-zinc-600 dark:text-zinc-300">
                          No grades recorded for {subject.name} yet.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs text-left">
                            <thead className="border-b border-zinc-300 dark:border-zinc-700/90 text-[11px] text-zinc-600 dark:text-zinc-300">
                              <tr>
                                <th className="py-2 pl-4 pr-3 font-medium w-20">Grade</th>
                                <th className="py-2 px-3 font-medium">Assessment</th>
                                <th className="py-2 px-3 font-medium w-28 hidden sm:table-cell">
                                  Date
                                </th>
                                <th className="py-2 px-3 font-medium w-20 text-right">Weight</th>
                                <th className="py-2 px-3 font-medium w-24 text-right hidden md:table-cell">
                                  Points
                                </th>
                                <th className="py-2 pl-3 pr-4 font-medium w-20 text-right">
                                  Actions
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-200/60 dark:divide-zinc-800/60">
                              {subjectGrades.map((grade) => {
                                const categoryName = grade.categoryId
                                  ? subject.categories.find((c) => c.id === grade.categoryId)?.name
                                  : undefined;
                                const isExcludedWhatIf = Boolean(grade.isWhatIf) && !includeWhatIf;

                                return (
                                  <tr
                                    key={grade.id}
                                    className={`transition-colors hover:bg-zinc-100/60 dark:hover:bg-zinc-800/40 ${
                                      isExcludedWhatIf ? 'opacity-45' : ''
                                    }`}
                                  >
                                    <td className="py-2.5 pl-4 pr-3 tabular-nums">
                                      <span
                                        className={`inline-flex items-center justify-center min-w-[2.75rem] px-1.5 py-0.5 rounded-md font-semibold ${
                                          grade.isWhatIf
                                            ? 'border border-dashed border-amber-400/80 text-amber-800 dark:border-amber-500/50 dark:text-amber-300'
                                            : grade.value < rules.passingGrade
                                              ? 'bg-[#D52B1E]/10 text-[#D52B1E] dark:bg-[#E5484D]/15 dark:text-[#E5484D]'
                                              : 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                                        }`}
                                      >
                                        {formatGrade(grade.value)}
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-3">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-medium text-zinc-900 dark:text-zinc-100">
                                          {grade.title}
                                        </span>
                                        {grade.isWhatIf && (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md border border-dashed border-amber-400/70 text-[10px] font-medium text-amber-700 dark:border-amber-500/40 dark:text-amber-300">
                                            What-If
                                          </span>
                                        )}
                                        {categoryName && (
                                          <Badge variant="neutral" size="xs">
                                            {categoryName}
                                          </Badge>
                                        )}
                                      </div>
                                      {grade.notes && (
                                        <div className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-0.5 truncate max-w-md">
                                          {grade.notes}
                                        </div>
                                      )}
                                      <div className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-0.5 sm:hidden tabular-nums">
                                        {grade.date}
                                        {grade.pointsEarned !== undefined &&
                                          grade.pointsMax !== undefined &&
                                          ` · ${grade.pointsEarned}/${grade.pointsMax} pts`}
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-3 text-zinc-600 dark:text-zinc-300 tabular-nums hidden sm:table-cell">
                                      {grade.date}
                                    </td>
                                    <td className="py-2.5 px-3 text-right text-zinc-700 dark:text-zinc-300 tabular-nums">
                                      {grade.weight}×
                                    </td>
                                    <td className="py-2.5 px-3 text-right text-zinc-600 dark:text-zinc-300 tabular-nums hidden md:table-cell">
                                      {grade.pointsEarned !== undefined &&
                                      grade.pointsMax !== undefined
                                        ? `${grade.pointsEarned}/${grade.pointsMax}`
                                        : '—'}
                                    </td>
                                    <td className="py-2.5 pl-3 pr-4 text-right">
                                      <div className="inline-flex items-center gap-0.5">
                                        <button
                                          type="button"
                                          onClick={() => openEditModal(grade)}
                                          aria-label={`Edit ${grade.title}`}
                                          className="p-1.5 rounded-md text-zinc-600 hover:text-zinc-900 hover:bg-zinc-200/70 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                                        >
                                          <Pencil className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setDeleteTarget(grade)}
                                          aria-label={`Delete ${grade.title}`}
                                          className="p-1.5 rounded-md text-zinc-600 hover:text-[#D52B1E] hover:bg-[#D52B1E]/10 dark:hover:text-[#E5484D] dark:hover:bg-[#E5484D]/15 transition-colors cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Footer Quick Actions */}
                      <div className="px-4 py-2 border-t border-zinc-300 dark:border-zinc-700/90 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openAddModal(subject.id, false)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                        >
                          <Plus className="w-3 h-3" /> Add Grade
                        </button>
                        <button
                          type="button"
                          onClick={() => openAddModal(subject.id, true)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border border-dashed border-amber-400/80 text-amber-700 dark:border-amber-500/40 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-500/10 transition-colors cursor-pointer"
                        >
                          <FlaskConical className="w-3 h-3" /> Simulate What-If
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Add / Edit Grade Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingGrade ? 'Edit Grade' : 'Add Grade'}
        size="md"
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
              form="grade-form"
              className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 transition-colors cursor-pointer"
            >
              {editingGrade ? 'Save Changes' : 'Save Grade'}
            </button>
          </>
        }
      >
        <form id="grade-form" onSubmit={handleSaveGrade} className="space-y-3.5">
          {formError && (
            <div className="rounded-md bg-[#D52B1E]/10 border border-[#D52B1E]/25 text-[#D52B1E] dark:bg-[#E5484D]/15 dark:border-[#E5484D]/30 dark:text-[#E5484D] px-3 py-2 text-xs">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Subject *
              </label>
              <select
                value={form.subjectId}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, subjectId: e.target.value, categoryId: '' }))
                }
                className={INPUT_CLASS}
              >
                {semesterSubjects.map((s: Subject) => (
                  <option key={s.id} value={s.id}>
                    {s.shortCode} — {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Category
              </label>
              <select
                value={form.categoryId}
                onChange={(e) => setForm((prev) => ({ ...prev, categoryId: e.target.value }))}
                disabled={!selectedFormSubject || selectedFormSubject.categories.length === 0}
                className={`${INPUT_CLASS} disabled:opacity-50`}
              >
                <option value="">Uncategorized</option>
                {selectedFormSubject?.categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({cat.weight}%)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
              Title *
            </label>
            <input
              type="text"
              placeholder="e.g. Midterm Exam, Lab Report 2"
              value={form.title}
              onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
              className={INPUT_CLASS}
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Grade (1–6) *
              </label>
              <input
                type="number"
                min={1}
                max={6}
                step={0.01}
                value={form.value}
                onChange={(e) => setForm((prev) => ({ ...prev, value: e.target.value }))}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Weight *
              </label>
              <input
                type="number"
                min={0.1}
                step={0.1}
                value={form.weight}
                onChange={(e) => setForm((prev) => ({ ...prev, weight: e.target.value }))}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Date
              </label>
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm((prev) => ({ ...prev, date: e.target.value }))}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Points Earned
              </label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={form.pointsEarned}
                onChange={(e) => setForm((prev) => ({ ...prev, pointsEarned: e.target.value }))}
                placeholder="Optional"
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Max Points
              </label>
              <input
                type="number"
                min={1}
                step={0.5}
                value={form.pointsMax}
                onChange={(e) => setForm((prev) => ({ ...prev, pointsMax: e.target.value }))}
                placeholder="Optional"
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
              value={form.notes}
              onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
              placeholder="Optional feedback or topics..."
              className={`${INPUT_CLASS} resize-none`}
            />
          </div>

          <label className="flex items-center gap-2.5 rounded-md border border-dashed border-amber-400/70 dark:border-amber-500/40 bg-amber-50/40 dark:bg-amber-500/10 px-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.isWhatIf}
              onChange={(e) => setForm((prev) => ({ ...prev, isWhatIf: e.target.checked }))}
              className="h-3.5 w-3.5 rounded border-zinc-300 text-amber-600 focus:ring-amber-500"
            />
            <div>
              <div className="text-xs font-medium text-amber-900 dark:text-amber-200">
                Mark as What-If (hypothetical)
              </div>
              <div className="text-[11px] text-amber-700/80 dark:text-amber-300/80">
                Can be toggled on or off in live semester averages.
              </div>
            </div>
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteGrade(deleteTarget.id);
        }}
        title="Delete Grade"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.title}" (${formatGrade(deleteTarget.value)})?`
            : ''
        }
        confirmLabel="Delete"
        variant="danger"
      />
    </div>
  );
}
