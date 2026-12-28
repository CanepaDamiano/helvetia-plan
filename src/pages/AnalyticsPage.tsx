import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, BarChart3, Clock, TrendingUp } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { useAppStore } from '../store/useAppStore';
import {
  calculateSemesterSummary,
  calculateSubjectAverage,
  formatGrade,
} from '../lib/swiss';
import { Badge, EmptyState } from '../components/common';

function useIsDarkMode(): boolean {
  const [isDark, setIsDark] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

function statusBarColor(value: number, passingGrade: number, isDark: boolean): string {
  if (value < passingGrade) return isDark ? '#E5484D' : '#D52B1E';
  if (value >= 5.0) return isDark ? '#E4E4E7' : '#18181B';
  return isDark ? '#71717A' : '#A1A1AA';
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{
    name?: string | number;
    value?: number | string;
    payload?: unknown;
  }>;
  label?: string;
  labelText?: string;
  formatter: (value: number, name: string) => [string, string];
}

function SwissTooltip({ active, payload, label, labelText, formatter }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] px-2.5 py-2 text-[11px]">
      {(labelText || label) && (
        <div className="font-medium text-zinc-900 dark:text-zinc-100 mb-1">
          {labelText ?? label}
        </div>
      )}
      <div className="space-y-0.5">
        {payload.map((entry, idx) => {
          const [valText, keyText] = formatter(Number(entry.value ?? 0), String(entry.name ?? ''));
          return (
            <div key={idx} className="flex items-center justify-between gap-3 tabular-nums">
              <span className="text-zinc-600 dark:text-zinc-300">{keyText}</span>
              <span className="font-medium text-zinc-900 dark:text-zinc-100">{valText}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AnalyticsPage() {
  const isDark = useIsDarkMode();
  const semesters = useAppStore((s) => s.semesters);
  const activeSemesterId = useAppStore((s) => s.activeSemesterId);
  const subjects = useAppStore((s) => s.subjects);
  const grades = useAppStore((s) => s.grades);
  const studySessions = useAppStore((s) => s.studySessions);

  const gridColor = isDark ? '#3F3F46' : '#D4D4D8';
  const axisTickColor = isDark ? '#D4D4D8' : '#3F3F46';
  const swissRed = isDark ? '#E5484D' : '#D52B1E';
  const primarySeries = isDark ? '#FAFAFA' : '#09090B';
  const secondarySeries = isDark ? '#A1A1AA' : '#52525B';

  const activeSemester = useMemo(
    () => semesters.find((s) => s.id === activeSemesterId) ?? semesters[0],
    [semesters, activeSemesterId]
  );

  const semesterSubjects = useMemo(
    () => (activeSemester ? subjects.filter((s) => s.semesterId === activeSemester.id) : []),
    [subjects, activeSemester]
  );

  const passingGrade = activeSemester?.promotionRules.passingGrade ?? 4.0;

  const progressionData = useMemo(() => {
    const subjectMap = new Map(semesterSubjects.map((s) => [s.id, s]));
    const semGrades = grades
      .filter((g) => subjectMap.has(g.subjectId) && !g.isWhatIf)
      .sort((a, b) => a.date.localeCompare(b.date));

    let runningSum = 0;
    let runningWeight = 0;

    return semGrades.map((g) => {
      runningSum += g.value * g.weight;
      runningWeight += g.weight;
      const subject = subjectMap.get(g.subjectId);
      let shortDate = g.date.slice(5, 10);
      try {
        shortDate = format(parseISO(g.date), 'MMM d');
      } catch {
        // Fallback to MM-DD
      }
      return {
        label: shortDate,
        title: g.title,
        subject: subject?.shortCode ?? 'SUB',
        grade: Number(g.value.toFixed(2)),
        runningAverage: Number((runningSum / runningWeight).toFixed(2)),
      };
    });
  }, [semesterSubjects, grades]);

  const subjectAverageData = useMemo(() => {
    if (!activeSemester) return [];
    return semesterSubjects
      .map((subject) => {
        const avg = calculateSubjectAverage(
          subject,
          grades,
          activeSemester.roundingMode,
          false,
          passingGrade
        );
        return {
          name: subject.shortCode,
          fullName: subject.name,
          average: avg.roundedAverage !== null ? Number(avg.roundedAverage.toFixed(2)) : null,
          color: subject.color,
        };
      })
      .filter(
        (item): item is { name: string; fullName: string; average: number; color: string } =>
          item.average !== null
      );
  }, [activeSemester, semesterSubjects, grades, passingGrade]);

  const studyHoursData = useMemo(() => {
    const subjectMap = new Map(subjects.map((s) => [s.id, s]));
    const totals = new Map<string, number>();

    for (const session of studySessions) {
      const key = session.subjectId ?? '__general__';
      totals.set(key, (totals.get(key) ?? 0) + session.durationMinutes);
    }

    return Array.from(totals.entries())
      .map(([id, minutes]) => {
        const subject = id === '__general__' ? undefined : subjectMap.get(id);
        return {
          name: subject ? subject.name : 'General Study',
          shortCode: subject ? subject.shortCode : 'GEN',
          hours: Number((minutes / 60).toFixed(2)),
          minutes,
          color: subject?.color ?? '#71717A',
        };
      })
      .sort((a, b) => b.minutes - a.minutes);
  }, [studySessions, subjects]);

  const totalStudyHours = useMemo(
    () => studyHoursData.reduce((sum, item) => sum + item.hours, 0),
    [studyHoursData]
  );

  const semesterComparisons = useMemo(
    () =>
      semesters.map((sem) => ({
        semester: sem,
        summary: calculateSemesterSummary(sem, subjects, grades, false),
      })),
    [semesters, subjects, grades]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Analytics
        </h1>
        <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5">
          {activeSemester ? `${activeSemester.name} · Official grades & study time` : 'All semesters'}
        </p>
      </div>

      {/* Top Chart Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Grade Progression */}
        <section className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              Grade Progression
            </h2>
            <div className="flex items-center gap-3 text-[11px] text-zinc-600 dark:text-zinc-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-zinc-900 dark:bg-zinc-100" /> Grade
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 border-t border-dashed border-zinc-400" /> Avg
              </span>
            </div>
          </div>

          {progressionData.length === 0 ? (
            <EmptyState
              icon={<TrendingUp className="w-5 h-5" />}
              title="No grade history yet"
              description="Record official grades to plot progression over time."
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={progressionData}
                  margin={{ top: 8, right: 12, left: -18, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: axisTickColor }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[1, 6]}
                    ticks={[1, 2, 3, 4, 5, 6]}
                    tick={{ fontSize: 11, fill: axisTickColor }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ReferenceLine
                    y={passingGrade}
                    stroke={swissRed}
                    strokeDasharray="4 4"
                    label={{
                      value: `Pass ${formatGrade(passingGrade, 1)}`,
                      position: 'insideTopRight',
                      fill: swissRed,
                      fontSize: 10,
                    }}
                  />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      const row = payload?.[0]?.payload as
                        | { subject: string; title: string }
                        | undefined;
                      return (
                        <SwissTooltip
                          active={active}
                          payload={payload as CustomTooltipProps['payload']}
                          labelText={row ? `${String(label)} · ${row.subject}: ${row.title}` : String(label ?? '')}
                          formatter={(value, name) => [
                            formatGrade(value),
                            name === 'grade' ? 'Grade' : 'Running Avg',
                          ]}
                        />
                      );
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="grade"
                    stroke={primarySeries}
                    strokeWidth={1.75}
                    dot={{ r: 3, fill: primarySeries, strokeWidth: 0 }}
                    activeDot={{ r: 4.5, fill: primarySeries, strokeWidth: 0 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="runningAverage"
                    stroke={secondarySeries}
                    strokeWidth={1.5}
                    strokeDasharray="3 3"
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Subject Averages */}
        <section className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              Subject Averages
            </h2>
            <div className="flex items-center gap-3 text-[11px] text-zinc-600 dark:text-zinc-300">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-zinc-900 dark:bg-zinc-200" /> ≥5.0
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-zinc-400 dark:bg-zinc-500" /> Pass
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-[#D52B1E] dark:bg-[#E5484D]" /> Fail
              </span>
            </div>
          </div>

          {subjectAverageData.length === 0 ? (
            <EmptyState
              icon={<BarChart3 className="w-5 h-5" />}
              title="No subject averages yet"
              description="Add grades to compare rounded averages across subjects."
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={subjectAverageData}
                  margin={{ top: 8, right: 12, left: -18, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: axisTickColor }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[1, 6]}
                    ticks={[1, 2, 3, 4, 5, 6]}
                    tick={{ fontSize: 11, fill: axisTickColor }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ReferenceLine y={passingGrade} stroke={swissRed} strokeDasharray="4 4" />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(24,24,27,0.04)' }}
                    content={({ active, payload }) => {
                      const row = payload?.[0]?.payload as { fullName: string } | undefined;
                      return (
                        <SwissTooltip
                          active={active}
                          payload={payload as CustomTooltipProps['payload']}
                          labelText={row?.fullName}
                          formatter={(value) => [formatGrade(value), 'Rounded Avg']}
                        />
                      );
                    }}
                  />
                  <Bar dataKey="average" radius={[4, 4, 0, 0]} maxBarSize={40}>
                    {subjectAverageData.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={statusBarColor(entry.average, passingGrade, isDark)}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Bottom Row: Study Hours + Semester Comparison Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Study Hours */}
        <section className="xl:col-span-5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              Study Hours
            </h2>
            <span className="text-[11px] font-medium tabular-nums text-zinc-600 dark:text-zinc-300">
              {totalStudyHours.toFixed(1)}h total
            </span>
          </div>

          {studyHoursData.length === 0 ? (
            <EmptyState
              icon={<Clock className="w-5 h-5" />}
              title="No study sessions recorded"
              description="Use Focus to track study time across subjects."
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={studyHoursData}
                      dataKey="hours"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={54}
                      outerRadius={76}
                      paddingAngle={2}
                      strokeWidth={0}
                    >
                      {studyHoursData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={({ active, payload }) => {
                        const row = payload?.[0]?.payload as { name: string } | undefined;
                        return (
                          <SwissTooltip
                            active={active}
                            payload={payload as CustomTooltipProps['payload']}
                            labelText={row?.name}
                            formatter={(value) => [`${value.toFixed(2)}h`, 'Logged']}
                          />
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="divide-y divide-zinc-200/70 dark:divide-zinc-700/90">
                {studyHoursData.map((item) => (
                  <div
                    key={item.name}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                        {item.name}
                      </span>
                    </div>
                    <span className="tabular-nums text-zinc-600 dark:text-zinc-300 shrink-0">
                      {item.hours.toFixed(1)}h
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Semester Comparison Table */}
        <section className="xl:col-span-7 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-300 dark:border-zinc-700 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              Semester Comparison
            </h2>
            <span className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
              {semesters.length} term{semesters.length === 1 ? '' : 's'}
            </span>
          </div>

          {semesterComparisons.length === 0 ? (
            <EmptyState
              icon={<Award className="w-5 h-5" />}
              title="No semesters found"
              description="Add a semester in Settings to compare terms."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-zinc-300 dark:border-zinc-700 text-[11px] text-zinc-600 dark:text-zinc-300 bg-zinc-50/70 dark:bg-[#111114]">
                  <tr>
                    <th className="py-2.5 pl-4 sm:pl-5 pr-3 font-medium">Semester</th>
                    <th className="py-2.5 px-3 font-medium text-right">Average</th>
                    <th className="py-2.5 px-3 font-medium text-right">ECTS</th>
                    <th className="py-2.5 px-3 font-medium text-right hidden sm:table-cell">
                      Insuff.
                    </th>
                    <th className="py-2.5 pl-3 pr-4 sm:pr-5 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-700/90">
                  {semesterComparisons.map(({ semester, summary }) => {
                    const isActive = semester.id === activeSemesterId;
                    const badgeVariant =
                      summary.status === 'promoted'
                        ? 'success'
                        : summary.status === 'at_risk'
                          ? 'warning'
                          : summary.status === 'failing'
                            ? 'danger'
                            : 'neutral';
                    const statusLabel =
                      summary.status === 'promoted'
                        ? 'Promoted'
                        : summary.status === 'at_risk'
                          ? 'At Risk'
                          : summary.status === 'failing'
                            ? 'Failing'
                            : 'No Grades';

                    return (
                      <tr
                        key={semester.id}
                        className={isActive ? 'bg-zinc-50/70 dark:bg-zinc-900/40' : ''}
                      >
                        <td className="py-3 pl-4 sm:pl-5 pr-3">
                          <div className="flex items-center gap-2">
                            {isActive && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-[#D52B1E] dark:bg-[#E5484D] shrink-0"
                                title="Active semester"
                              />
                            )}
                            <span className="font-medium text-zinc-900 dark:text-zinc-100">
                              {semester.name}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-0.5 tabular-nums">
                            {semester.startDate} – {semester.endDate}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                          {summary.overallAverage !== null
                            ? formatGrade(summary.overallAverage)
                            : '—'}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-zinc-600 dark:text-zinc-300">
                          {summary.ectsEarned} / {summary.ectsAttempted}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-zinc-600 dark:text-zinc-300 hidden sm:table-cell">
                          {summary.insufficientCount}
                        </td>
                        <td className="py-3 pl-3 pr-4 sm:pr-5 text-right">
                          <Badge variant={badgeVariant} dot size="xs">
                            {statusLabel}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
