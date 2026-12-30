import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Cloud,
  CloudOff,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Monitor,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useSyncStore } from '../store/useSyncStore';
import {
  requestNotificationPermission,
  sendTestNotification,
} from '../lib/notifications/notificationService';
import { formatClockDate, formatHourLabel } from '../lib/timeFormat';
import {
  createGoogleAuthUrl,
  disconnectGoogleCalendar,
  fetchCalendarFeeds,
  fetchGoogleCalendarStatus,
  triggerGoogleCalendarSync,
  updateGoogleCalendarPreferences,
  type GoogleCalendarPreferences,
  type GoogleCalendarStatus,
} from '../lib/sync/syncClient';
import {
  exportGradesCSV,
  exportToICS,
  serializeBackupJSON,
  validateAndParseBackupJSON,
} from '../lib/swiss';
import type { Semester, SwissRoundingMode } from '../types/models';
import { Badge, ConfirmDialog, Modal, TimeInput } from '../components/common';

const INPUT_CLASS =
  'w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] px-3 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-400 dark:focus:ring-zinc-600 transition-colors';

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors cursor-pointer ${
        checked
          ? 'border-zinc-900 bg-zinc-900 dark:border-zinc-100 dark:bg-zinc-100'
          : 'border-zinc-300 bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-800'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-white dark:bg-zinc-900 transition-transform mt-[2px] ${
          checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  );
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface SemesterFormState {
  name: string;
  startDate: string;
  endDate: string;
  roundingMode: SwissRoundingMode;
  passingGrade: string;
  useDoubleCompensation: boolean;
  maxInsufficientGrades: string;
  minOverallAverage: string;
  useEctsWeighting: boolean;
  manualEcts: string;
}

const DEFAULT_SEMESTER_FORM: SemesterFormState = {
  name: '',
  startDate: '2027-02-15',
  endDate: '2027-06-30',
  roundingMode: 'quarter',
  passingGrade: '4.0',
  useDoubleCompensation: true,
  maxInsufficientGrades: '2',
  minOverallAverage: '4.0',
  useEctsWeighting: true,
  manualEcts: '0',
};

const ROUNDING_LABELS: Record<SwissRoundingMode, string> = {
  half: 'Nearest 0.5 (Standard Swiss)',
  quarter: 'Nearest 0.25 (Quarter)',
  tenth: 'Nearest 0.1 (Tenth)',
  exact: 'Exact (0.01)',
};

export function SettingsPage() {
  const semesters = useAppStore((s) => s.semesters);
  const activeSemesterId = useAppStore((s) => s.activeSemesterId);
  const subjects = useAppStore((s) => s.subjects);
  const grades = useAppStore((s) => s.grades);
  const scheduleSlots = useAppStore((s) => s.scheduleSlots);
  const tasks = useAppStore((s) => s.tasks);
  const settings = useAppStore((s) => s.settings);

  const setActiveSemesterId = useAppStore((s) => s.setActiveSemesterId);
  const addSemester = useAppStore((s) => s.addSemester);
  const updateSemester = useAppStore((s) => s.updateSemester);
  const deleteSemester = useAppStore((s) => s.deleteSemester);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const exportState = useAppStore((s) => s.exportState);
  const importState = useAppStore((s) => s.importState);
  const clearAllData = useAppStore((s) => s.clearAllData);

  // Self-hosted sync state
  const syncConfig = useSyncStore((s) => s.config);
  const syncStatus = useSyncStore((s) => s.status);
  const syncErrorMessage = useSyncStore((s) => s.errorMessage);
  const syncConflict = useSyncStore((s) => s.conflict);
  const updateSyncConfig = useSyncStore((s) => s.updateSyncConfig);
  const testSyncConnection = useSyncStore((s) => s.testConnection);
  const syncNow = useSyncStore((s) => s.syncNow);
  const pullNow = useSyncStore((s) => s.pullNow);
  const pushNow = useSyncStore((s) => s.pushNow);
  const resolveConflict = useSyncStore((s) => s.resolveConflict);
  const [showSyncToken, setShowSyncToken] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [testingSync, setTestingSync] = useState(false);

  // Google Calendar live feed state
  const [calendarUrls, setCalendarUrls] = useState<{
    all: string;
    classes: string;
    tasks: string;
  } | null>(null);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [copiedFeed, setCopiedFeed] = useState<'all' | 'classes' | 'tasks' | 'redirect' | null>(null);

  // Real-time Google Calendar API (OAuth 2.0) state
  const [gcalStatus, setGcalStatus] = useState<GoogleCalendarStatus | null>(null);
  const [gcalBusy, setGcalBusy] = useState(false);
  const [gcalNotice, setGcalNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [disconnectGoogleOpen, setDisconnectGoogleOpen] = useState(false);

  // Notifications state
  const [notifNotice, setNotifNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [testingNotif, setTestingNotif] = useState(false);

  const updateNotifSettings = (patch: Partial<typeof settings.notifications>) => {
    updateSettings({
      notifications: {
        ...settings.notifications,
        ...patch,
      },
    });
  };

  const handleToggleNotifications = async (next: boolean) => {
    setNotifNotice(null);
    if (!next) {
      updateNotifSettings({ enabled: false });
      return;
    }
    const granted = await requestNotificationPermission();
    if (!granted) {
      setNotifNotice({
        type: 'error',
        text: 'Notification permission was denied. Enable it in your device settings.',
      });
      return;
    }
    updateNotifSettings({ enabled: true });
    setNotifNotice({ type: 'success', text: 'Notifications enabled.' });
  };

  const handleSendTestNotification = async () => {
    setTestingNotif(true);
    setNotifNotice(null);
    const res = await sendTestNotification();
    setTestingNotif(false);
    setNotifNotice({ type: res.ok ? 'success' : 'error', text: res.message });
  };

  const loadCalendarFeeds = useCallback(async () => {
    if (!syncConfig.enabled || !syncConfig.serverUrl.trim() || !syncConfig.token.trim()) {
      setCalendarUrls(null);
      setCalendarError(null);
      setGcalStatus(null);
      return;
    }
    setCalendarLoading(true);
    setCalendarError(null);
    const [feedsRes, gcalRes] = await Promise.all([
      fetchCalendarFeeds(syncConfig),
      fetchGoogleCalendarStatus(syncConfig),
    ]);
    setCalendarLoading(false);
    if (feedsRes.ok) {
      setCalendarUrls(feedsRes.urls);
    } else {
      setCalendarUrls(null);
      setCalendarError(feedsRes.error);
    }
    if (gcalRes.ok) {
      setGcalStatus(gcalRes.status);
    }
  }, [syncConfig.enabled, syncConfig.serverUrl, syncConfig.token]);

  useEffect(() => {
    void loadCalendarFeeds();
  }, [loadCalendarFeeds]);

  const handleCopyFeed = async (key: 'all' | 'classes' | 'tasks' | 'redirect', url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedFeed(key);
      window.setTimeout(() => setCopiedFeed((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      setCalendarError('Could not copy to clipboard. Please copy the URL manually.');
    }
  };

  const handleConnectGoogle = async () => {
    setGcalBusy(true);
    setGcalNotice(null);
    const res = await createGoogleAuthUrl(syncConfig);
    setGcalBusy(false);
    if (!res.ok) {
      setGcalNotice({ type: 'error', text: res.error });
      return;
    }
    window.open(res.authUrl, '_blank', 'noopener,noreferrer');
    setGcalNotice({
      type: 'success',
      text: 'Complete sign-in in your browser, then click Refresh Status.',
    });
  };

  const handleSyncGoogleNow = async () => {
    setGcalBusy(true);
    setGcalNotice(null);
    const res = await triggerGoogleCalendarSync(syncConfig);
    setGcalBusy(false);
    if (!res.ok) {
      setGcalNotice({ type: 'error', text: res.error });
      return;
    }
    setGcalStatus(res.status);
    if (res.status.lastError) {
      setGcalNotice({ type: 'error', text: res.status.lastError });
    } else {
      setGcalNotice({
        type: 'success',
        text: `Google Calendar updated (${res.status.syncedEventCount} events).`,
      });
    }
  };

  const handleDisconnectGoogle = async () => {
    setGcalBusy(true);
    setGcalNotice(null);
    const res = await disconnectGoogleCalendar(syncConfig);
    setGcalBusy(false);
    if (!res.ok) {
      setGcalNotice({ type: 'error', text: res.error });
      return;
    }
    await loadCalendarFeeds();
    setGcalNotice({
      type: 'success',
      text: res.calendarDeleted
        ? 'Google Calendar disconnected and HelvetiaPlan calendar deleted.'
        : 'Google Calendar disconnected. (Could not delete the remote calendar automatically; you can remove it in Google Calendar Web.)',
    });
  };

  const DEFAULT_GCAL_PREFS: GoogleCalendarPreferences = {
    includeClasses: true,
    includeExams: true,
    includeHomework: true,
    includeProjects: true,
    includeReadings: true,
    includeEvents: true,
    includeHolidays: true,
    includeCompleted: false,
  };

  const handleToggleGooglePref = async (key: keyof GoogleCalendarPreferences, value: boolean) => {
    const currentPrefs = gcalStatus?.preferences ?? DEFAULT_GCAL_PREFS;
    const optimisticPrefs = { ...currentPrefs, [key]: value };
    setGcalStatus((prev) => (prev ? { ...prev, preferences: optimisticPrefs } : prev));
    setGcalBusy(true);
    setGcalNotice(null);
    const res = await updateGoogleCalendarPreferences(syncConfig, { [key]: value });
    setGcalBusy(false);
    if (!res.ok) {
      setGcalStatus((prev) => (prev ? { ...prev, preferences: currentPrefs } : prev));
      setGcalNotice({ type: 'error', text: res.error });
      return;
    }
    setGcalStatus(res.status);
    if (res.status.connected) {
      setGcalNotice({
        type: 'success',
        text: `Calendar preferences saved (${res.status.syncedEventCount} events synced).`,
      });
    } else {
      setGcalNotice({ type: 'success', text: 'Calendar preferences saved.' });
    }
  };

  const handleTestSync = async () => {
    setTestingSync(true);
    setSyncNotice(null);
    const res = await testSyncConnection();
    setTestingSync(false);
    setSyncNotice({ type: res.ok ? 'success' : 'error', text: res.message });
  };

  const formattedLastSync = syncConfig.lastSyncedAt
    ? formatClockDate(new Date(syncConfig.lastSyncedAt), settings.timeFormat)
    : null;

  const activeSemester = useMemo(
    () => semesters.find((s) => s.id === activeSemesterId) ?? semesters[0],
    [semesters, activeSemesterId]
  );

  // Semester modal state
  const [semModalOpen, setSemModalOpen] = useState(false);
  const [editingSemester, setEditingSemester] = useState<Semester | null>(null);
  const [semForm, setSemForm] = useState<SemesterFormState>(DEFAULT_SEMESTER_FORM);
  const [semError, setSemError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Semester | null>(null);

  // Data portability state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const showFeedback = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 5000);
  };

  const openCreateSemester = () => {
    setEditingSemester(null);
    setSemForm({ ...DEFAULT_SEMESTER_FORM, roundingMode: settings.defaultRounding });
    setSemError(null);
    setSemModalOpen(true);
  };

  const openEditSemester = (sem: Semester) => {
    setEditingSemester(sem);
    setSemForm({
      name: sem.name,
      startDate: sem.startDate,
      endDate: sem.endDate,
      roundingMode: sem.roundingMode,
      passingGrade: String(sem.promotionRules.passingGrade),
      useDoubleCompensation: sem.promotionRules.useDoubleCompensation,
      maxInsufficientGrades: String(sem.promotionRules.maxInsufficientGrades),
      minOverallAverage: String(sem.promotionRules.minOverallAverage),
      useEctsWeighting: sem.promotionRules.useEctsWeighting,
      manualEcts: String(sem.manualEcts ?? 0),
    });
    setSemError(null);
    setSemModalOpen(true);
  };

  const handleSaveSemester = (e: React.FormEvent) => {
    e.preventDefault();
    const name = semForm.name.trim();
    if (!name) {
      setSemError('Semester name is required.');
      return;
    }
    const passingGrade = Number.parseFloat(semForm.passingGrade);
    const minOverallAverage = Number.parseFloat(semForm.minOverallAverage);
    const maxInsufficientGrades = Number.parseInt(semForm.maxInsufficientGrades, 10);
    const manualEctsRaw = semForm.manualEcts.trim();
    const manualEcts = manualEctsRaw === '' ? 0 : Number.parseFloat(manualEctsRaw);

    if (!Number.isFinite(passingGrade) || passingGrade < 1 || passingGrade > 6) {
      setSemError('Passing grade must be between 1.0 and 6.0.');
      return;
    }
    if (!Number.isFinite(minOverallAverage) || minOverallAverage < 1 || minOverallAverage > 6) {
      setSemError('Minimum overall average must be between 1.0 and 6.0.');
      return;
    }
    if (!Number.isFinite(maxInsufficientGrades) || maxInsufficientGrades < 0) {
      setSemError('Max insufficient grades must be 0 or greater.');
      return;
    }
    if (!Number.isFinite(manualEcts) || manualEcts < 0) {
      setSemError('Manual / exempted ECTS must be 0 or greater.');
      return;
    }

    const payload = {
      name,
      startDate: semForm.startDate,
      endDate: semForm.endDate,
      roundingMode: semForm.roundingMode,
      manualEcts,
      promotionRules: {
        passingGrade,
        useDoubleCompensation: semForm.useDoubleCompensation,
        maxInsufficientGrades,
        minOverallAverage,
        useEctsWeighting: semForm.useEctsWeighting,
      },
    };

    if (editingSemester) {
      updateSemester(editingSemester.id, payload);
      showFeedback('success', `Updated semester "${name}".`);
    } else {
      addSemester({ ...payload, isActive: false });
      showFeedback('success', `Created semester "${name}".`);
    }
    setSemModalOpen(false);
  };

  const handleExportJSON = () => {
    const state = exportState();
    const content = serializeBackupJSON(state);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(`helvetiaplan-backup-${stamp}.json`, content, 'application/json');
    showFeedback('success', 'JSON backup downloaded.');
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const result = validateAndParseBackupJSON(text);
      if (!result.ok) {
        showFeedback('error', result.error);
        return;
      }
      importState(result.data);
      showFeedback(
        'success',
        `Backup restored (${result.data.semesters.length} semesters, ${result.data.grades.length} grades).`
      );
    } catch {
      showFeedback('error', 'Failed to read the selected backup file.');
    }
  };

  const handleExportICS = () => {
    if (!activeSemester) return;
    const ics = exportToICS(activeSemester, subjects, scheduleSlots, tasks, {
      enableWeekAB: settings.enableWeekAB,
    });
    const safeName = activeSemester.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadTextFile(`helvetiaplan-${safeName}.ics`, ics, 'text/calendar;charset=utf-8');
    showFeedback('success', `Calendar (.ics) exported for ${activeSemester.name}.`);
  };

  const handleExportCSV = () => {
    if (!activeSemester) return;
    const csv = exportGradesCSV(activeSemester, subjects, grades);
    const safeName = activeSemester.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadTextFile(`helvetiaplan-grades-${safeName}.csv`, csv, 'text/csv;charset=utf-8');
    showFeedback('success', `Grade report (.csv) exported for ${activeSemester.name}.`);
  };

  return (
    <div className="space-y-7 max-w-3xl">
      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Settings
        </h1>
        <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5">
          Semesters, preferences &amp; data portability
        </p>
      </div>

      {feedback && (
        <div
          className={`rounded-md border px-3.5 py-2 text-xs flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] text-zinc-800 dark:text-zinc-200'
              : 'border-[#D52B1E]/30 bg-[#D52B1E]/5 text-[#D52B1E] dark:border-[#E5484D]/30 dark:bg-[#E5484D]/10 dark:text-[#E5484D]'
          }`}
        >
          <CheckCircle2
            className={`w-3.5 h-3.5 shrink-0 ${
              feedback.type === 'success'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-[#D52B1E] dark:text-[#E5484D]'
            }`}
          />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Group 1: Semesters */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
            Semesters
          </h2>
          <button
            type="button"
            onClick={openCreateSemester}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </div>

        <div className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] divide-y divide-zinc-300 dark:divide-zinc-700 overflow-hidden">
          {semesters.map((sem) => {
            const isActive = sem.id === activeSemesterId;
            return (
              <div
                key={sem.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {isActive && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-[#D52B1E] dark:bg-[#E5484D] shrink-0"
                        title="Active semester"
                      />
                    )}
                    <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {sem.name}
                    </span>
                    {isActive && (
                      <Badge variant="neutral" size="xs">
                        Active
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
                    {sem.startDate} – {sem.endDate} · {sem.roundingMode} · Pass ≥{' '}
                    {sem.promotionRules.passingGrade.toFixed(1)} · Max{' '}
                    {sem.promotionRules.maxInsufficientGrades} insuff. ·{' '}
                    {sem.promotionRules.useDoubleCompensation ? '2× comp.' : '1× comp.'} ·{' '}
                    {sem.promotionRules.useEctsWeighting ? 'ECTS' : 'Coeff.'}
                    {(sem.manualEcts ?? 0) > 0 ? ` · +${sem.manualEcts} manual ECTS` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => setActiveSemesterId(sem.id)}
                      className="px-2.5 py-1 rounded-md text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer mr-1"
                    >
                      Set Active
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEditSemester(sem)}
                    aria-label={`Edit ${sem.name}`}
                    className="p-1.5 rounded-md text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(sem)}
                    disabled={semesters.length <= 1}
                    aria-label={`Delete ${sem.name}`}
                    title={
                      semesters.length <= 1
                        ? 'At least one semester is required'
                        : `Delete ${sem.name}`
                    }
                    className="p-1.5 rounded-md text-zinc-600 hover:text-[#D52B1E] hover:bg-[#D52B1E]/10 dark:hover:text-[#E5484D] dark:hover:bg-[#E5484D]/15 transition-colors disabled:opacity-35 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Group 2: Preferences */}
      <section className="space-y-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300 px-1">
          Appearance &amp; Schedule
        </h2>

        <div className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] divide-y divide-zinc-300 dark:divide-zinc-700 overflow-hidden">
          {/* Theme */}
          <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Theme</div>
              <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                Interface color mode
              </div>
            </div>
            <div className="inline-flex rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#111114] p-0.5 self-start sm:self-auto">
              {[
                { value: 'light' as const, label: 'Light', icon: Sun },
                { value: 'dark' as const, label: 'Dark', icon: Moon },
                { value: 'system' as const, label: 'System', icon: Monitor },
              ].map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => updateSettings({ theme: value })}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[5px] text-xs font-medium transition-colors cursor-pointer ${
                    settings.theme === value
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                      : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Time Format */}
          <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Time Format
              </div>
              <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                Clock display (14:30 vs 2:30 PM)
              </div>
            </div>
            <div className="inline-flex rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#111114] p-0.5 self-start sm:self-auto">
              {[
                { value: '24h' as const, label: '24-hour' },
                { value: '12h' as const, label: '12-hour' },
              ].map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => updateSettings({ timeFormat: value })}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[5px] text-xs font-medium transition-colors cursor-pointer ${
                    settings.timeFormat === value
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                      : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Timetable Hours */}
          <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Timetable Hours
              </div>
              <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                Visible daily hour range ({formatHourLabel(settings.timetableStartHour, settings.timeFormat)}–{formatHourLabel(settings.timetableEndHour, settings.timeFormat)})
              </div>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <input
                type="number"
                min={5}
                max={12}
                aria-label="Timetable start hour"
                value={settings.timetableStartHour}
                onChange={(e) => {
                  const val = Math.min(12, Math.max(5, Number(e.target.value) || 7));
                  updateSettings({ timetableStartHour: val });
                }}
                className="w-16 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] px-2 py-1 text-xs text-center tabular-nums text-zinc-900 dark:text-zinc-100"
              />
              <span className="text-xs text-zinc-600">to</span>
              <input
                type="number"
                min={14}
                max={23}
                aria-label="Timetable end hour"
                value={settings.timetableEndHour}
                onChange={(e) => {
                  const val = Math.min(23, Math.max(14, Number(e.target.value) || 19));
                  updateSettings({ timetableEndHour: val });
                }}
                className="w-16 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] px-2 py-1 text-xs text-center tabular-nums text-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          {/* Pomodoro Defaults */}
          <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Pomodoro Defaults
              </div>
              <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                Focus and break minutes
              </div>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <input
                type="number"
                min={5}
                max={120}
                aria-label="Pomodoro work minutes"
                value={settings.pomodoroWorkMin}
                onChange={(e) => {
                  const val = Math.min(120, Math.max(5, Number(e.target.value) || 25));
                  updateSettings({ pomodoroWorkMin: val });
                }}
                className="w-16 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] px-2 py-1 text-xs text-center tabular-nums text-zinc-900 dark:text-zinc-100"
              />
              <span className="text-xs text-zinc-600">/</span>
              <input
                type="number"
                min={1}
                max={60}
                aria-label="Pomodoro break minutes"
                value={settings.pomodoroBreakMin}
                onChange={(e) => {
                  const val = Math.min(60, Math.max(1, Number(e.target.value) || 5));
                  updateSettings({ pomodoroBreakMin: val });
                }}
                className="w-16 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] px-2 py-1 text-xs text-center tabular-nums text-zinc-900 dark:text-zinc-100"
              />
              <span className="text-[11px] text-zinc-600">min</span>
            </div>
          </div>

          {/* Alternating Week A/B Schedule Toggle */}
          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Alternating Week A/B Schedule
              </div>
              <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                Off by default for standard weekly timetables.
              </div>
            </div>
            <ToggleSwitch
              checked={settings.enableWeekAB}
              onChange={(next) => updateSettings({ enableWeekAB: next })}
              label="Alternating Week A/B Schedule"
            />
          </div>

          {/* Current Week A/B Selector (hidden when enableWeekAB is false) */}
          {settings.enableWeekAB && (
            <div className="px-4 py-3 flex items-center justify-between gap-4 bg-zinc-50/50 dark:bg-[#111114]/80">
              <div>
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  Current Week Cycle
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                  Active rotation week
                </div>
              </div>
              <div className="inline-flex rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] p-0.5">
                {(['A', 'B'] as const).map((wk) => (
                  <button
                    key={wk}
                    type="button"
                    onClick={() => updateSettings({ currentWeekType: wk })}
                    className={`px-3 py-1 rounded-[5px] text-xs font-medium transition-colors cursor-pointer ${
                      settings.currentWeekType === wk
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    Week {wk}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Saturday Column Toggle */}
          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Show Saturday in Timetable
              </div>
              <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                Display Saturday alongside Monday–Friday
              </div>
            </div>
            <ToggleSwitch
              checked={settings.showWeekendSaturday}
              onChange={(next) => updateSettings({ showWeekendSaturday: next })}
              label="Show Saturday in Timetable"
            />
          </div>
        </div>
      </section>

      {/* Group 3: Notifications & Reminders */}
      <section className="space-y-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300 px-1">
          Notifications &amp; Reminders
        </h2>

        <div className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] divide-y divide-zinc-300 dark:divide-zinc-700 overflow-hidden">
          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Enable Notifications
              </div>
              <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                Native reminders on Debian desktop and Android (works offline &amp; when closed)
              </div>
            </div>
            <ToggleSwitch
              checked={settings.notifications.enabled}
              onChange={(next) => void handleToggleNotifications(next)}
              label="Enable Notifications"
            />
          </div>

          {settings.notifications.enabled && (
            <>
              <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Class Reminders
                  </div>
                  <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                    Alert before each scheduled class
                  </div>
                </div>
                <div className="flex items-center gap-3 self-start sm:self-auto">
                  <select
                    aria-label="Class reminder lead time"
                    value={settings.notifications.classMinutesBefore}
                    onChange={(e) =>
                      updateNotifSettings({ classMinutesBefore: Number(e.target.value) })
                    }
                    className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] px-2 py-1 text-xs tabular-nums text-zinc-800 dark:text-zinc-200"
                  >
                    {[5, 10, 15, 30, 60].map((min) => (
                      <option key={min} value={min}>
                        {min} min before
                      </option>
                    ))}
                  </select>
                  <ToggleSwitch
                    checked={settings.notifications.classReminders}
                    onChange={(next) => updateNotifSettings({ classReminders: next })}
                    label="Class Reminders"
                  />
                </div>
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Exam Reminders
                  </div>
                  <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                    Morning alerts for upcoming exams
                  </div>
                </div>
                <ToggleSwitch
                  checked={settings.notifications.examReminders}
                  onChange={(next) => updateNotifSettings({ examReminders: next })}
                  label="Exam Reminders"
                />
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Homework &amp; Task Reminders
                  </div>
                  <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                    Alerts for homework, projects, and readings
                  </div>
                </div>
                <ToggleSwitch
                  checked={settings.notifications.taskReminders}
                  onChange={(next) => updateNotifSettings({ taskReminders: next })}
                  label="Homework & Task Reminders"
                />
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Day-Before Reminder
                  </div>
                  <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                    Also notify the day before an exam or deadline
                  </div>
                </div>
                <ToggleSwitch
                  checked={settings.notifications.remindDayBefore}
                  onChange={(next) => updateNotifSettings({ remindDayBefore: next })}
                  label="Day-Before Reminder"
                />
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Daily Reminder Time
                  </div>
                  <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                    Time of day for task and exam alerts
                  </div>
                </div>
                <TimeInput
                  size="sm"
                  ariaLabel="Daily reminder time"
                  value={settings.notifications.dailyReminderTime}
                  onChange={(val) => updateNotifSettings({ dailyReminderTime: val })}
                />
              </div>
            </>
          )}

          <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-zinc-50/50 dark:bg-[#111114]/80">
            <button
              type="button"
              onClick={() => void handleSendTestNotification()}
              disabled={testingNotif}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-45 cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              {testingNotif ? 'Sending...' : 'Send Test Notification'}
            </button>
            {notifNotice && (
              <span
                className={`text-xs ${
                  notifNotice.type === 'success'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-[#D52B1E] dark:text-[#E5484D]'
                }`}
              >
                {notifNotice.text}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Group 4: Cloud Sync (Self-Hosted) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
            Cloud Sync (Self-Hosted)
          </h2>
          {syncConfig.enabled && (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
              {syncStatus === 'syncing' ? (
                <>
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  Syncing...
                </>
              ) : syncStatus === 'synced' ? (
                <>
                  <Cloud className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  Synced · Rev #{syncConfig.lastRevision}
                  {formattedLastSync ? ` · ${formattedLastSync}` : ''}
                </>
              ) : syncStatus === 'offline' ? (
                <>
                  <CloudOff className="w-3 h-3" />
                  Offline
                </>
              ) : syncStatus === 'conflict' ? (
                <>
                  <AlertTriangle className="w-3 h-3 text-[#D52B1E] dark:text-[#E5484D]" />
                  Conflict detected
                </>
              ) : syncStatus === 'error' ? (
                <>
                  <AlertTriangle className="w-3 h-3 text-[#D52B1E] dark:text-[#E5484D]" />
                  Error
                </>
              ) : (
                <>
                  <Cloud className="w-3 h-3" />
                  Ready · Rev #{syncConfig.lastRevision}
                </>
              )}
            </span>
          )}
        </div>

        <div className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] divide-y divide-zinc-300 dark:divide-zinc-700 overflow-hidden">
          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Enable Cloud Sync
              </div>
              <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                Sync with your own self-hosted server (<code className="font-mono">helvetia-plan-sync/</code>)
              </div>
            </div>
            <ToggleSwitch
              checked={syncConfig.enabled}
              onChange={(next) => updateSyncConfig({ enabled: next })}
              label="Enable Cloud Sync"
            />
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Auto-Sync Changes
              </div>
              <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                Automatically push edits and pull on launch or window focus
              </div>
            </div>
            <ToggleSwitch
              checked={syncConfig.autoSync}
              onChange={(next) => updateSyncConfig({ autoSync: next })}
              label="Auto-Sync Changes"
            />
          </div>

          <div className="px-4 py-3 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                  Server URL
                </label>
                <input
                  type="url"
                  placeholder="https://sync.example.com"
                  value={syncConfig.serverUrl}
                  onChange={(e) => updateSyncConfig({ serverUrl: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                  Sync Token
                </label>
                <div className="relative">
                  <input
                    type={showSyncToken ? 'text' : 'password'}
                    placeholder="Bearer secret from .env"
                    value={syncConfig.token}
                    onChange={(e) => updateSyncConfig({ token: e.target.value })}
                    className={`${INPUT_CLASS} pr-9`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowSyncToken((v) => !v)}
                    aria-label={showSyncToken ? 'Hide token' : 'Show token'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-600 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    {showSyncToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTestSync}
                  disabled={testingSync || syncStatus === 'syncing'}
                  className="px-3 py-1.5 rounded-md text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-45 cursor-pointer"
                >
                  {testingSync ? 'Testing...' : 'Test Connection'}
                </button>
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  disabled={!syncConfig.enabled || syncStatus === 'syncing'}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 transition-colors disabled:opacity-45 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                  Sync Now
                </button>
                <button
                  type="button"
                  onClick={() => void pullNow()}
                  disabled={syncStatus === 'syncing'}
                  className="px-2.5 py-1.5 rounded-md text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-45 cursor-pointer"
                >
                  Pull
                </button>
                <button
                  type="button"
                  onClick={() => void pushNow(false)}
                  disabled={syncStatus === 'syncing'}
                  className="px-2.5 py-1.5 rounded-md text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-45 cursor-pointer"
                >
                  Push
                </button>
              </div>
              <span className="text-[11px] text-zinc-600 font-mono truncate">
                {syncConfig.deviceId}
              </span>
            </div>

            {syncNotice && (
              <div
                className={`rounded-md border px-3 py-2 text-xs ${
                  syncNotice.type === 'success'
                    ? 'border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#111114] text-zinc-700 dark:text-zinc-300'
                    : 'border-[#D52B1E]/30 bg-[#D52B1E]/5 text-[#D52B1E] dark:border-[#E5484D]/30 dark:bg-[#E5484D]/10 dark:text-[#E5484D]'
                }`}
              >
                {syncNotice.text}
              </div>
            )}

            {syncErrorMessage && syncStatus !== 'conflict' && !syncNotice && (
              <div className="rounded-md border border-[#D52B1E]/30 bg-[#D52B1E]/5 text-[#D52B1E] dark:border-[#E5484D]/30 dark:bg-[#E5484D]/10 dark:text-[#E5484D] px-3 py-2 text-xs">
                {syncErrorMessage}
              </div>
            )}

            {syncStatus === 'conflict' && syncConflict && (
              <div className="rounded-md border border-[#D52B1E]/35 bg-[#D52B1E]/[0.04] dark:border-[#E5484D]/35 dark:bg-[#E5484D]/[0.08] p-3 space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#D52B1E] dark:text-[#E5484D] shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Sync Conflict Detected
                    </div>
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-300">
                      Server revision #{syncConflict.serverRevision}
                      {syncConflict.serverDeviceId ? ` (from ${syncConflict.serverDeviceId})` : ''} differs
                      from your local changes. Choose which version to keep.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void resolveConflict('use_server')}
                    className="px-3 py-1.5 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 transition-colors cursor-pointer"
                  >
                    Use Server Data
                  </button>
                  <button
                    type="button"
                    onClick={() => void resolveConflict('use_local')}
                    className="px-3 py-1.5 rounded-md text-xs font-medium border border-[#D52B1E]/40 text-[#D52B1E] dark:border-[#E5484D]/40 dark:text-[#E5484D] hover:bg-[#D52B1E]/10 dark:hover:bg-[#E5484D]/15 transition-colors cursor-pointer"
                  >
                    Overwrite Server with Local Data
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Group 4: Google Calendar Integration */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
            Google Calendar Integration
          </h2>
          {syncConfig.enabled && syncConfig.serverUrl && syncConfig.token && (
            <button
              type="button"
              onClick={() => void loadCalendarFeeds()}
              disabled={calendarLoading}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 transition-colors disabled:opacity-45 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${calendarLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
        </div>

        <div className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] divide-y divide-zinc-300 dark:divide-zinc-700 overflow-hidden">
          {!syncConfig.enabled || !syncConfig.serverUrl.trim() || !syncConfig.token.trim() ? (
            <div className="px-4 py-4 text-xs text-zinc-600 dark:text-zinc-300">
              Enable and configure <strong className="font-medium text-zinc-700 dark:text-zinc-300">Cloud Sync</strong> above to enable real-time Google Calendar API sync and subscribable <code className="font-mono">.ics</code> feeds.
            </div>
          ) : (
            <>
              {/* Real-Time Google Calendar API (OAuth 2.0) */}
              <div className="px-4 py-3.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      Real-Time Google Calendar Sync (API)
                    </div>
                    <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                      {gcalStatus?.connected
                        ? `Connected · ${gcalStatus.calendarName} calendar · ${gcalStatus.syncedEventCount} events${
                            gcalStatus.lastSyncedAt
                              ? ` · ${formatClockDate(new Date(gcalStatus.lastSyncedAt), settings.timeFormat)}`
                              : ''
                          }`
                        : gcalStatus?.configured
                          ? 'Updates Google Calendar instantly on every sync.'
                          : 'Add GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in your server .env to enable instant push sync.'}
                    </div>
                  </div>
                  {gcalStatus?.connected && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Connected
                    </span>
                  )}
                </div>

                {gcalStatus?.connected ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSyncGoogleNow()}
                      disabled={gcalBusy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 transition-colors disabled:opacity-45 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${gcalBusy ? 'animate-spin' : ''}`} />
                      Sync Now
                    </button>
                    <button
                      type="button"
                      onClick={() => setDisconnectGoogleOpen(true)}
                      disabled={gcalBusy}
                      className="px-3 py-1.5 rounded-md text-xs font-medium border border-[#D52B1E]/35 text-[#D52B1E] dark:border-[#E5484D]/35 dark:text-[#E5484D] hover:bg-[#D52B1E]/10 dark:hover:bg-[#E5484D]/15 transition-colors disabled:opacity-45 cursor-pointer"
                    >
                      Disconnect
                    </button>
                  </div>
                ) : gcalStatus?.configured ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleConnectGoogle()}
                      disabled={gcalBusy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 transition-colors disabled:opacity-45 cursor-pointer"
                    >
                      Connect Google Calendar
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void loadCalendarFeeds()}
                      disabled={calendarLoading}
                      className="px-3 py-1.5 rounded-md text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-45 cursor-pointer"
                    >
                      Refresh Status
                    </button>
                  </div>
                ) : (
                  <div className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#111114] p-3 space-y-2">
                    <div className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                      OAuth Redirect URI for Google Cloud Console
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={
                          gcalStatus?.redirectUri ||
                          `${syncConfig.serverUrl.replace(/\/+$/, '')}/api/google/callback`
                        }
                        onFocus={(e) => e.currentTarget.select()}
                        className="flex-1 min-w-0 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] px-2.5 py-1.5 text-[11px] font-mono text-zinc-600 dark:text-zinc-300"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyFeed(
                            'redirect',
                            gcalStatus?.redirectUri ||
                              `${syncConfig.serverUrl.replace(/\/+$/, '')}/api/google/callback`
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
                      >
                        {copiedFeed === 'redirect' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {(gcalStatus?.connected || gcalStatus?.configured) && (
                  <div className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-[#111114]/80 p-3 space-y-2">
                    <div className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                      Items to include in Google Calendar
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(
                        [
                          { key: 'includeClasses', label: 'Classes (Timetable)' },
                          { key: 'includeExams', label: 'Exams' },
                          { key: 'includeHomework', label: 'Homework' },
                          { key: 'includeProjects', label: 'Projects' },
                          { key: 'includeReadings', label: 'Readings' },
                          { key: 'includeEvents', label: 'Events' },
                          { key: 'includeHolidays', label: 'Holidays / Vacations' },
                          { key: 'includeCompleted', label: 'Completed tasks' },
                        ] as Array<{ key: keyof GoogleCalendarPreferences; label: string }>
                      ).map((item) => {
                        const checked = (gcalStatus?.preferences ?? DEFAULT_GCAL_PREFS)[item.key];
                        return (
                          <label
                            key={item.key}
                            className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer select-none"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={gcalBusy}
                              onChange={(e) => void handleToggleGooglePref(item.key, e.target.checked)}
                              className="h-3.5 w-3.5 rounded border-zinc-300 dark:border-zinc-600 accent-zinc-900 dark:accent-zinc-100 disabled:opacity-50"
                            />
                            <span>{item.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {gcalStatus?.lastError && !gcalNotice && (
                  <div className="rounded-md border border-[#D52B1E]/30 bg-[#D52B1E]/5 text-[#D52B1E] dark:border-[#E5484D]/30 dark:bg-[#E5484D]/10 dark:text-[#E5484D] px-3 py-2 text-xs">
                    {gcalStatus.lastError}
                  </div>
                )}

                {gcalNotice && (
                  <div
                    className={`rounded-md border px-3 py-2 text-xs ${
                      gcalNotice.type === 'success'
                        ? 'border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#111114] text-zinc-700 dark:text-zinc-300'
                        : 'border-[#D52B1E]/30 bg-[#D52B1E]/5 text-[#D52B1E] dark:border-[#E5484D]/30 dark:bg-[#E5484D]/10 dark:text-[#E5484D]'
                    }`}
                  >
                    {gcalNotice.text}
                  </div>
                )}
              </div>

              {/* Collapsible Read-Only .ics Feeds */}
              <details className="group">
                <summary className="px-4 py-3 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer list-none flex items-center justify-between select-none">
                  <span>Subscribable .ics Feeds (Apple Calendar / Thunderbird / Read-Only)</span>
                  <ChevronRight className="w-3.5 h-3.5 transition-transform group-open:rotate-90" />
                </summary>
                <div className="divide-y divide-zinc-300 dark:divide-zinc-700 border-t border-zinc-300 dark:border-zinc-700">
                  {calendarError ? (
                    <div className="px-4 py-3 text-xs text-[#D52B1E] dark:text-[#E5484D]">
                      {calendarError}
                    </div>
                  ) : calendarLoading && !calendarUrls ? (
                    <div className="px-4 py-3 text-xs text-zinc-600 dark:text-zinc-300 flex items-center gap-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      Loading feed URLs...
                    </div>
                  ) : calendarUrls ? (
                    <>
                      {(
                        [
                          {
                            key: 'all' as const,
                            title: 'All Events',
                            subtitle: 'Classes, tasks & exams',
                            url: calendarUrls.all,
                          },
                          {
                            key: 'classes' as const,
                            title: 'Classes Only',
                            subtitle: 'Weekly timetable',
                            url: calendarUrls.classes,
                          },
                          {
                            key: 'tasks' as const,
                            title: 'Tasks & Exams Only',
                            subtitle: 'Deadlines & exams',
                            url: calendarUrls.tasks,
                          },
                        ]
                      ).map((feed) => {
                        const isCopied = copiedFeed === feed.key;
                        return (
                          <div key={feed.key} className="px-4 py-3 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                                  {feed.title}
                                </div>
                                <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                                  {feed.subtitle}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleCopyFeed(feed.key, feed.url)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
                              >
                                {isCopied ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    Copy
                                  </>
                                )}
                              </button>
                            </div>
                            <input
                              type="text"
                              readOnly
                              value={feed.url}
                              aria-label={`${feed.title} feed URL`}
                              onFocus={(e) => e.currentTarget.select()}
                              className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#111114] px-2.5 py-1.5 text-[11px] font-mono text-zinc-600 dark:text-zinc-300 focus:outline-none focus:ring-1 focus:ring-zinc-400 dark:focus:ring-zinc-600"
                            />
                          </div>
                        );
                      })}
                    </>
                  ) : null}
                </div>
              </details>
            </>
          )}
        </div>
      </section>

      {/* Group 5: Data Portability */}
      <section className="space-y-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300 px-1">
          Data Portability
        </h2>

        <div className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] divide-y divide-zinc-300 dark:divide-zinc-700 overflow-hidden">
          <button
            type="button"
            onClick={handleExportJSON}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-900/50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Download className="w-4 h-4 text-zinc-600 dark:text-zinc-300 shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  Export JSON Backup
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                  Download full local app state (.json)
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-zinc-600 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-900/50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Upload className="w-4 h-4 text-zinc-600 dark:text-zinc-300 shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  Import JSON Backup
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                  Restore a previously exported backup
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-zinc-600 shrink-0" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={handleExportICS}
            disabled={!activeSemester}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-900/50 transition-colors disabled:opacity-45 cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Calendar className="w-4 h-4 text-zinc-600 dark:text-zinc-300 shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  Export Calendar (.ics)
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                  Timetable &amp; deadlines for external calendar apps
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-zinc-600 shrink-0" />
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            disabled={!activeSemester}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-900/50 transition-colors disabled:opacity-45 cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <FileSpreadsheet className="w-4 h-4 text-zinc-600 dark:text-zinc-300 shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  Export Grades (.csv)
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                  Spreadsheet report for the active semester
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-zinc-600 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setResetConfirmOpen(true)}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#D52B1E]/[0.04] dark:hover:bg-[#E5484D]/[0.08] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <RotateCcw className="w-4 h-4 text-[#D52B1E] dark:text-[#E5484D] shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#D52B1E] dark:text-[#E5484D]">
                  Clear All Data
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                  Remove all subjects, grades, schedule slots, tasks, and study sessions
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#D52B1E]/60 dark:text-[#E5484D]/60 shrink-0" />
          </button>
        </div>
      </section>

      {/* Group 6: About */}
      <section className="space-y-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300 px-1">
          About
        </h2>
        <div className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#16161A] px-4 py-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                HelvetiaPlan
              </span>
              <span className="rounded-md border border-zinc-300 dark:border-zinc-600 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700 dark:text-zinc-200 tabular-nums">
                v{__APP_VERSION__}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-600 dark:text-zinc-300 shrink-0">
              <span className="inline-flex items-center gap-1">
                <Monitor className="w-3.5 h-3.5" /> Debian Linux (.deb / Electron)
              </span>
              <span className="inline-flex items-center gap-1">
                <Smartphone className="w-3.5 h-3.5" /> Android (APK / Capacitor &amp; PWA)
              </span>
            </div>
          </div>

          <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
            Personal academic planner built for the Swiss 1.0–6.0 grading scale, featuring
            configurable rounding rules, double compensation &amp; ECTS tracking, weekly
            timetables, a calendar-first task &amp; exam tracker, attendance tracking, a Pomodoro
            focus timer, grade analytics, and an exam points-to-grade calculator.
          </p>

          <div className="pt-2 border-t border-zinc-300 dark:border-zinc-700 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-600 dark:text-zinc-300">
            <span>Self-hosted Cloud Sync</span>
            <span>&middot;</span>
            <span>Real-time Google Calendar API</span>
            <span>&middot;</span>
            <span>Native Desktop &amp; Android Notifications</span>
          </div>
        </div>
      </section>

      {/* Semester Create / Edit Modal */}
      <Modal
        isOpen={semModalOpen}
        onClose={() => setSemModalOpen(false)}
        title={editingSemester ? 'Edit Semester' : 'New Semester'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSemModalOpen(false)}
              className="px-3.5 py-1.5 rounded-md text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="semester-form"
              className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 transition-colors cursor-pointer"
            >
              {editingSemester ? 'Save Changes' : 'Create Semester'}
            </button>
          </>
        }
      >
        <form id="semester-form" onSubmit={handleSaveSemester} className="space-y-3.5">
          {semError && (
            <div className="rounded-md bg-[#D52B1E]/10 border border-[#D52B1E]/25 text-[#D52B1E] dark:bg-[#E5484D]/15 dark:border-[#E5484D]/30 dark:text-[#E5484D] px-3 py-2 text-xs">
              {semError}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
              Semester Name *
            </label>
            <input
              type="text"
              placeholder="e.g. Spring Semester 2027"
              value={semForm.name}
              onChange={(e) => setSemForm((prev) => ({ ...prev, name: e.target.value }))}
              className={INPUT_CLASS}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Start Date
              </label>
              <input
                type="date"
                value={semForm.startDate}
                onChange={(e) => setSemForm((prev) => ({ ...prev, startDate: e.target.value }))}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                End Date
              </label>
              <input
                type="date"
                value={semForm.endDate}
                onChange={(e) => setSemForm((prev) => ({ ...prev, endDate: e.target.value }))}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
              Swiss Rounding Mode
            </label>
            <select
              value={semForm.roundingMode}
              onChange={(e) =>
                setSemForm((prev) => ({
                  ...prev,
                  roundingMode: e.target.value as SwissRoundingMode,
                }))
              }
              className={INPUT_CLASS}
            >
              {(Object.keys(ROUNDING_LABELS) as SwissRoundingMode[]).map((mode) => (
                <option key={mode} value={mode}>
                  {ROUNDING_LABELS[mode]}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Passing Grade
              </label>
              <input
                type="number"
                min={1}
                max={6}
                step={0.1}
                value={semForm.passingGrade}
                onChange={(e) => setSemForm((prev) => ({ ...prev, passingGrade: e.target.value }))}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Min Avg
              </label>
              <input
                type="number"
                min={1}
                max={6}
                step={0.1}
                value={semForm.minOverallAverage}
                onChange={(e) =>
                  setSemForm((prev) => ({ ...prev, minOverallAverage: e.target.value }))
                }
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
                Max Insuff.
              </label>
              <input
                type="number"
                min={0}
                max={20}
                step={1}
                value={semForm.maxInsufficientGrades}
                onChange={(e) =>
                  setSemForm((prev) => ({ ...prev, maxInsufficientGrades: e.target.value }))
                }
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300 mb-1">
              Manual / Exempted ECTS
            </label>
            <input
              type="number"
              min={0}
              max={180}
              step={0.5}
              value={semForm.manualEcts}
              onChange={(e) => setSemForm((prev) => ({ ...prev, manualEcts: e.target.value }))}
              className={`${INPUT_CLASS} tabular-nums`}
            />
            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              Credits earned without a grade, e.g. course exemptions. Added to total ECTS without affecting your average.
            </p>
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={semForm.useDoubleCompensation}
                onChange={(e) =>
                  setSemForm((prev) => ({ ...prev, useDoubleCompensation: e.target.checked }))
                }
                className="h-3.5 w-3.5 rounded border-zinc-300 text-zinc-900 dark:text-zinc-100"
              />
              Enable Swiss double compensation (surplus ≥ 2× deficit)
            </label>
            <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={semForm.useEctsWeighting}
                onChange={(e) =>
                  setSemForm((prev) => ({ ...prev, useEctsWeighting: e.target.checked }))
                }
                className="h-3.5 w-3.5 rounded border-zinc-300 text-zinc-900 dark:text-zinc-100"
              />
              Weight overall average by ECTS credits (otherwise by coefficient)
            </label>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            deleteSemester(deleteTarget.id);
            showFeedback('success', `Deleted semester "${deleteTarget.name}".`);
          }
        }}
        title="Delete Semester"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.name}" along with all its subjects, grades, schedule slots, and tasks? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        variant="danger"
      />

      <ConfirmDialog
        isOpen={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={() => {
          clearAllData();
          showFeedback('success', 'All local data cleared.');
        }}
        title="Clear All Data"
        message="This will permanently remove all semesters, subjects, grades, timetable slots, tasks, and study sessions on this device and start fresh with an empty semester."
        confirmLabel="Clear All Data"
        variant="danger"
      />

      <ConfirmDialog
        isOpen={disconnectGoogleOpen}
        onClose={() => setDisconnectGoogleOpen(false)}
        onConfirm={() => {
          void handleDisconnectGoogle();
        }}
        title="Disconnect Google Calendar"
        message="This will disconnect your Google account and automatically delete the dedicated HelvetiaPlan calendar (and its synced events) from Google Calendar. Your data inside HelvetiaPlan will remain safe."
        confirmLabel="Disconnect & Delete Calendar"
        variant="danger"
      />
    </div>
  );
}
