import React, { useMemo, useState } from 'react';
import { BookmarkPlus, CheckCircle2 } from 'lucide-react';
import { format } from 'date-fns';
import { useAppStore } from '../store/useAppStore';
import {
  calculateExamGradeFromPoints,
  formatGrade,
  generateGradeScaleTable,
  getGradeLabel,
  type ExamCurveMode,
} from '../lib/swiss';
import type { SwissRoundingMode } from '../types/models';
import { Badge, Modal } from '../components/common';

const ROUNDING_OPTIONS: Array<{ value: SwissRoundingMode; label: string }> = [
  { value: 'half', label: '0.5' },
  { value: 'quarter', label: '0.25' },
  { value: 'tenth', label: '0.1' },
  { value: 'exact', label: '0.01' },
];

const INPUT_CLASS =
  'w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] px-3 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-400 dark:focus:ring-zinc-600 transition-colors';

function gradeTextClass(value: number) {
  if (value < 4.0) return 'text-[#D52B1E] dark:text-[#E5484D]';
  if (value >= 5.0) return 'text-zinc-900 dark:text-zinc-100';
  return 'text-zinc-700 dark:text-zinc-300';
}

export function CalculatorPage() {
  const activeSemesterId = useAppStore((s) => s.activeSemesterId);
  const subjects = useAppStore((s) => s.subjects);
  const settings = useAppStore((s) => s.settings);
  const addGrade = useAppStore((s) => s.addGrade);

  const semesterSubjects = useMemo(
    () => subjects.filter((s) => s.semesterId === activeSemesterId),
    [subjects, activeSemesterId]
  );

  const [pointsEarned, setPointsEarned] = useState<string>('42');
  const [maxPoints, setMaxPoints] = useState<string>('60');
  const [curveMode, setCurveMode] = useState<ExamCurveMode>('piecewise');
  const [passThreshold, setPassThreshold] = useState<string>('60');
  const [roundingMode, setRoundingMode] = useState<SwissRoundingMode>(settings.defaultRounding);
  const [tableStep, setTableStep] = useState<string>('2');

  // Save to Gradebook modal
  const [saveOpen, setSaveOpen] = useState(false);
  const [targetSubjectId, setTargetSubjectId] = useState('');
  const [gradeTitle, setGradeTitle] = useState('');
  const [gradeWeight, setGradeWeight] = useState('1');
  const [gradeDate, setGradeDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [saveAsWhatIf, setSaveAsWhatIf] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const earnedNum = Number.parseFloat(pointsEarned);
  const maxNum = Number.parseFloat(maxPoints);
  const thresholdNum = Number.parseFloat(passThreshold);
  const stepNum = Number.parseFloat(tableStep);

  const safeEarned = Number.isFinite(earnedNum) ? earnedNum : 0;
  const safeMax = Number.isFinite(maxNum) && maxNum > 0 ? maxNum : 60;
  const safeThreshold = Number.isFinite(thresholdNum)
    ? Math.min(99, Math.max(1, thresholdNum))
    : 60;

  const result = useMemo(
    () =>
      calculateExamGradeFromPoints(
        safeEarned,
        safeMax,
        curveMode,
        safeThreshold,
        roundingMode
      ),
    [safeEarned, safeMax, curveMode, safeThreshold, roundingMode]
  );

  const scaleRows = useMemo(
    () =>
      generateGradeScaleTable(
        safeMax,
        curveMode,
        safeThreshold,
        roundingMode,
        Number.isFinite(stepNum) && stepNum > 0 ? stepNum : undefined
      ),
    [safeMax, curveMode, safeThreshold, roundingMode, stepNum]
  );

  const closestRowIndex = useMemo(() => {
    if (scaleRows.length === 0) return -1;
    let bestIdx = 0;
    let bestDiff = Math.abs(scaleRows[0].points - safeEarned);
    for (let i = 1; i < scaleRows.length; i += 1) {
      const diff = Math.abs(scaleRows[i].points - safeEarned);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    return bestIdx;
  }, [scaleRows, safeEarned]);

  const handleOpenSave = () => {
    setTargetSubjectId(semesterSubjects[0]?.id ?? '');
    setGradeTitle(`Exam (${safeEarned}/${safeMax} pts)`);
    setGradeWeight('1');
    setGradeDate(format(new Date(), 'yyyy-MM-dd'));
    setSaveAsWhatIf(false);
    setSaveOpen(true);
  };

  const handleConfirmSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetSubjectId) return;
    const weight = Number.parseFloat(gradeWeight);
    addGrade({
      subjectId: targetSubjectId,
      title: gradeTitle.trim() || `Exam (${safeEarned}/${safeMax} pts)`,
      value: result.roundedGrade,
      weight: Number.isFinite(weight) && weight > 0 ? weight : 1,
      date: gradeDate || format(new Date(), 'yyyy-MM-dd'),
      pointsEarned: safeEarned,
      pointsMax: safeMax,
      isWhatIf: saveAsWhatIf,
      notes: `Calculated via ${curveMode} curve (${curveMode === 'piecewise' ? `${safeThreshold}% pass` : 'linear'}).`,
    });
    const subjectName =
      semesterSubjects.find((s) => s.id === targetSubjectId)?.name ?? 'Gradebook';
    setSavedToast(`Saved ${formatGrade(result.roundedGrade)} to ${subjectName}.`);
    setSaveOpen(false);
    window.setTimeout(() => setSavedToast(null), 4000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Calculator
          </h1>
          <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5">
            Exam points to Swiss 1.0–6.0 grade
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenSave}
          disabled={semesterSubjects.length === 0}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 transition-colors disabled:opacity-50 cursor-pointer self-start sm:self-auto"
        >
          <BookmarkPlus className="w-3.5 h-3.5" />
          Save Grade
        </button>
      </div>

      {savedToast && (
        <div className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] text-zinc-800 dark:text-zinc-200 px-3.5 py-2 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{savedToast}</span>
        </div>
      )}

      {/* Two-column Swiss Utility Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Controls */}
        <section className="lg:col-span-5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] divide-y divide-zinc-300 dark:divide-zinc-700">
          <div className="p-4 space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                  Points Earned
                </label>
                <input
                  type="number"
                  min={0}
                  max={safeMax}
                  step={0.5}
                  value={pointsEarned}
                  onChange={(e) => setPointsEarned(e.target.value)}
                  className={`${INPUT_CLASS} text-base font-medium tabular-nums`}
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                  Max Points
                </label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={maxPoints}
                  onChange={(e) => setMaxPoints(e.target.value)}
                  className={`${INPUT_CLASS} text-base font-medium tabular-nums`}
                />
              </div>
            </div>

            <div>
              <input
                type="range"
                min={0}
                max={safeMax}
                step={0.5}
                value={Math.min(safeMax, Math.max(0, safeEarned))}
                onChange={(e) => setPointsEarned(e.target.value)}
                className="w-full accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-zinc-600 tabular-nums mt-0.5">
                <span>0</span>
                <span>{safeMax / 2}</span>
                <span>{safeMax} pts</span>
              </div>
            </div>
          </div>

          <div className="p-4 space-y-3">
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1.5">
                Curve Mode
              </label>
              <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#111114]">
                <button
                  type="button"
                  onClick={() => setCurveMode('piecewise')}
                  className={`py-1.5 px-2 rounded-[5px] text-xs font-medium transition-colors cursor-pointer ${
                    curveMode === 'piecewise'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                      : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Piecewise
                </button>
                <button
                  type="button"
                  onClick={() => setCurveMode('linear')}
                  className={`py-1.5 px-2 rounded-[5px] text-xs font-medium transition-colors cursor-pointer ${
                    curveMode === 'linear'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                      : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Linear
                </button>
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-1.5 tabular-nums">
                {curveMode === 'linear'
                  ? 'Formula: 1 + 5 × (points / max)'
                  : `${safeThreshold}% (${((safeMax * safeThreshold) / 100).toFixed(1)} pts) maps to 4.0`}
              </p>
            </div>

            {curveMode === 'piecewise' && (
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                  Pass Threshold (%)
                </label>
                <input
                  type="number"
                  min={10}
                  max={95}
                  step={1}
                  value={passThreshold}
                  onChange={(e) => setPassThreshold(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>
            )}
          </div>

          <div className="p-4 space-y-3">
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1.5">
                Rounding
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {ROUNDING_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setRoundingMode(opt.value)}
                    className={`py-1.5 px-2 rounded-md text-xs font-medium border tabular-nums transition-colors cursor-pointer ${
                      roundingMode === opt.value
                        ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                        : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                Table Step (pts)
              </label>
              <input
                type="number"
                min={0.5}
                max={safeMax}
                step={0.5}
                value={tableStep}
                onChange={(e) => setTableStep(e.target.value)}
                className="w-20 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] px-2.5 py-1 text-xs tabular-nums text-right text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-zinc-400"
              />
            </div>
          </div>
        </section>

        {/* Right: Grade Readout + Dense Scale Table */}
        <div className="lg:col-span-7 space-y-5">
          {/* Grade Readout Panel */}
          <section className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] overflow-hidden">
            <div className="px-5 py-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                  Swiss Grade
                </span>
                <div className="mt-1.5 flex items-center gap-2.5">
                  <Badge variant={result.passed ? 'success' : 'danger'} dot size="sm">
                    {getGradeLabel(result.roundedGrade)}
                  </Badge>
                </div>
              </div>
              <div
                className={`text-6xl font-light tracking-tight tabular-nums leading-none ${gradeTextClass(
                  result.roundedGrade
                )}`}
              >
                {formatGrade(result.roundedGrade)}
              </div>
            </div>

            <div className="grid grid-cols-3 divide-x divide-zinc-300 dark:divide-zinc-700 border-t border-zinc-300 dark:border-zinc-700 bg-zinc-50/60 dark:bg-[#111114]">
              <div className="px-4 py-2.5">
                <div className="text-[11px] text-zinc-600 dark:text-zinc-300">Raw Grade</div>
                <div className="text-sm font-medium tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                  {formatGrade(result.rawGrade, 3)}
                </div>
              </div>
              <div className="px-4 py-2.5">
                <div className="text-[11px] text-zinc-600 dark:text-zinc-300">Score</div>
                <div className="text-sm font-medium tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                  {result.percentage.toFixed(1)}%
                </div>
              </div>
              <div className="px-4 py-2.5">
                <div className="text-[11px] text-zinc-600 dark:text-zinc-300">Result</div>
                <div
                  className={`text-sm font-medium mt-0.5 ${
                    result.passed
                      ? 'text-zinc-900 dark:text-zinc-100'
                      : 'text-[#D52B1E] dark:text-[#E5484D]'
                  }`}
                >
                  {result.passed ? 'Passed' : 'Failed'}
                </div>
              </div>
            </div>
          </section>

          {/* Dense Scale Table */}
          <section className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-zinc-300 dark:border-zinc-700 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                Grade Scale
              </h2>
              <span className="text-[11px] text-zinc-600">Click row to select points</span>
            </div>

            <div className="overflow-x-auto max-h-[380px]">
              <table className="w-full text-xs text-left">
                <thead className="sticky top-0 bg-zinc-50 dark:bg-[#111114] text-[11px] text-zinc-600 dark:text-zinc-300 border-b border-zinc-300 dark:border-zinc-700">
                  <tr>
                    <th className="py-2 pl-4 pr-3 font-medium">Points</th>
                    <th className="py-2 px-3 font-medium text-right">%</th>
                    <th className="py-2 px-3 font-medium text-right">Raw</th>
                    <th className="py-2 px-3 font-medium text-right">Rounded</th>
                    <th className="py-2 pl-3 pr-4 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/60 dark:divide-zinc-800/70">
                  {scaleRows.map((row, idx) => {
                    const isCurrent = idx === closestRowIndex;
                    return (
                      <tr
                        key={`${row.points}-${idx}`}
                        onClick={() => setPointsEarned(String(row.points))}
                        className={`cursor-pointer transition-colors ${
                          isCurrent
                            ? 'bg-zinc-100 dark:bg-zinc-800/80 font-medium'
                            : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/50'
                        }`}
                      >
                        <td
                          className={`py-2 pl-4 pr-3 tabular-nums text-zinc-900 dark:text-zinc-100 relative ${
                            isCurrent
                              ? row.passed
                                ? 'border-l-2 border-zinc-900 dark:border-zinc-100'
                                : 'border-l-2 border-[#D52B1E] dark:border-[#E5484D]'
                              : 'border-l-2 border-transparent'
                          }`}
                        >
                          {row.points} / {safeMax}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-zinc-600 dark:text-zinc-300">
                          {row.percentage.toFixed(1)}%
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-zinc-600 dark:text-zinc-300">
                          {formatGrade(row.rawGrade, 3)}
                        </td>
                        <td
                          className={`py-2 px-3 text-right tabular-nums font-semibold ${gradeTextClass(
                            row.roundedGrade
                          )}`}
                        >
                          {formatGrade(row.roundedGrade)}
                        </td>
                        <td className="py-2 pl-3 pr-4 text-right">
                          <span
                            className={
                              row.passed
                                ? 'text-zinc-600 dark:text-zinc-300'
                                : 'text-[#D52B1E] dark:text-[#E5484D]'
                            }
                          >
                            {row.passed ? 'Pass' : 'Fail'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      {/* Save to Gradebook Modal */}
      <Modal
        isOpen={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Save Calculated Grade"
        subtitle={`${formatGrade(result.roundedGrade)} (${safeEarned}/${safeMax} pts · ${result.percentage.toFixed(1)}%)`}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSaveOpen(false)}
              className="px-3.5 py-1.5 rounded-md text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="calc-save-form"
              className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 transition-colors cursor-pointer"
            >
              Save Grade
            </button>
          </>
        }
      >
        <form id="calc-save-form" onSubmit={handleConfirmSave} className="space-y-3">
          <div>
            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
              Subject
            </label>
            <select
              value={targetSubjectId}
              onChange={(e) => setTargetSubjectId(e.target.value)}
              className={INPUT_CLASS}
            >
              {semesterSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shortCode} — {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
              Title
            </label>
            <input
              type="text"
              value={gradeTitle}
              onChange={(e) => setGradeTitle(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Weight
              </label>
              <input
                type="number"
                min={0.1}
                step={0.1}
                value={gradeWeight}
                onChange={(e) => setGradeWeight(e.target.value)}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Date
              </label>
              <input
                type="date"
                value={gradeDate}
                onChange={(e) => setGradeDate(e.target.value)}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={saveAsWhatIf}
              onChange={(e) => setSaveAsWhatIf(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-zinc-300 text-amber-600"
            />
            Save as What-If (hypothetical)
          </label>
        </form>
      </Modal>
    </div>
  );
}
