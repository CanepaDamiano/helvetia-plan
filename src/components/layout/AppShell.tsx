import React, { useId, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Calculator,
  Calendar,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudAlert,
  CloudOff,
  LayoutDashboard,
  Moon,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  Timer,
  UserCheck,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useSyncStore } from '../../store/useSyncStore';
import type { RouteId } from '../../types/models';

export interface AppShellProps {
  activeRoute: RouteId;
  onNavigate: (route: RouteId) => void;
  onOpenQuickAdd: (initialTab?: 'task' | 'grade' | 'slot') => void;
  children: React.ReactNode;
}

interface NavItem {
  id: RouteId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'timetable', label: 'Timetable', shortLabel: 'Schedule', icon: Calendar },
  { id: 'tasks', label: 'Tasks & Exams', shortLabel: 'Tasks', icon: CheckSquare },
  { id: 'subjects', label: 'Subjects', shortLabel: 'Subjects', icon: BookOpen },
  { id: 'grades', label: 'Grades', shortLabel: 'Grades', icon: Award },
  { id: 'attendance', label: 'Attendance', shortLabel: 'Attend', icon: UserCheck },
  { id: 'focus', label: 'Focus Timer', shortLabel: 'Focus', icon: Timer },
  { id: 'analytics', label: 'Analytics', shortLabel: 'Analytics', icon: BarChart3 },
  { id: 'calculator', label: 'Grade Calculator', shortLabel: 'Calculator', icon: Calculator },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

const MOBILE_PRIMARY_IDS: RouteId[] = ['dashboard', 'timetable', 'tasks', 'grades'];

function HelvetiaLogo({ className = 'w-6 h-6' }: { className?: string }) {
  const clipId = useId();
  return (
    <svg
      viewBox="0 0 32 32"
      className={`shrink-0 ${className}`}
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="6" y="7.5" width="20" height="18.5" rx="2.5" />
        </clipPath>
      </defs>
      {/* Dark charcoal squircle */}
      <rect x="0.5" y="0.5" width="31" height="31" rx="7" fill="#18181B" />
      <rect
        x="0.5"
        y="0.5"
        width="31"
        height="31"
        rx="7"
        stroke="rgba(255,255,255,0.12)"
        strokeWidth="1"
      />
      {/* Calendar / planner sheet */}
      <g clipPath={`url(#${clipId})`}>
        <rect x="6" y="7.5" width="20" height="18.5" fill="#FAFAFA" />
        {/* Swiss red top header band */}
        <rect x="6" y="7.5" width="20" height="5.5" fill="#D52B1E" />
        {/* 2x2 timetable grid */}
        <rect x="8.5" y="15.25" width="6.5" height="4" rx="1" fill="#D52B1E" />
        <rect x="17" y="15.25" width="6.5" height="4" rx="1" fill="#E4E4E7" />
        <rect x="8.5" y="20.5" width="6.5" height="3.5" rx="1" fill="#E4E4E7" />
        <rect x="17" y="20.5" width="6.5" height="3.5" rx="1" fill="#E4E4E7" />
      </g>
      {/* Two binding notches */}
      <rect x="10.25" y="5.5" width="2.2" height="4" rx="1.1" fill="#FAFAFA" />
      <rect x="10.25" y="5.5" width="2.2" height="4" rx="1.1" stroke="#18181B" strokeWidth="0.6" />
      <rect x="19.55" y="5.5" width="2.2" height="4" rx="1.1" fill="#FAFAFA" />
      <rect x="19.55" y="5.5" width="2.2" height="4" rx="1.1" stroke="#18181B" strokeWidth="0.6" />
    </svg>
  );
}

export function AppShell({
  activeRoute,
  onNavigate,
  onOpenQuickAdd,
  children,
}: AppShellProps) {
  const semesters = useAppStore((s) => s.semesters);
  const activeSemesterId = useAppStore((s) => s.activeSemesterId);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const syncConfig = useSyncStore((s) => s.config);
  const syncStatus = useSyncStore((s) => s.status);
  const syncNow = useSyncStore((s) => s.syncNow);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const activeSemester = useMemo(
    () => semesters.find((s) => s.id === activeSemesterId) ?? semesters[0],
    [semesters, activeSemesterId]
  );

  const activeNav = NAV_ITEMS.find((item) => item.id === activeRoute) ?? NAV_ITEMS[0];
  const mobilePrimaryItems = NAV_ITEMS.filter((item) => MOBILE_PRIMARY_IDS.includes(item.id));
  const mobileMoreItems = NAV_ITEMS.filter((item) => !MOBILE_PRIMARY_IDS.includes(item.id));
  const isMoreActive = mobileMoreItems.some((item) => item.id === activeRoute);

  const isDarkActive = () => {
    if (settings.theme === 'dark') return true;
    if (settings.theme === 'light') return false;
    return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  };

  const toggleTheme = () => {
    updateSettings({ theme: isDarkActive() ? 'light' : 'dark' });
  };

  const toggleWeekType = () => {
    updateSettings({ currentWeekType: settings.currentWeekType === 'A' ? 'B' : 'A' });
  };

  const handleNavigate = (route: RouteId) => {
    onNavigate(route);
    setMoreOpen(false);
  };

  const handleSyncClick = () => {
    if (syncStatus === 'conflict' || syncStatus === 'error') {
      handleNavigate('settings');
      return;
    }
    void syncNow();
  };

  const syncMeta = (() => {
    switch (syncStatus) {
      case 'syncing':
        return { label: 'Syncing...', icon: RefreshCw, spin: true, color: 'text-zinc-600 dark:text-zinc-300' };
      case 'synced':
        return { label: 'Synced', icon: Cloud, spin: false, color: 'text-emerald-600 dark:text-emerald-400' };
      case 'offline':
        return { label: 'Offline', icon: CloudOff, spin: false, color: 'text-zinc-600 dark:text-zinc-300' };
      case 'conflict':
        return { label: 'Sync conflict', icon: CloudAlert, spin: false, color: 'text-[#D52B1E] dark:text-[#E5484D]' };
      case 'error':
        return { label: 'Sync error', icon: CloudAlert, spin: false, color: 'text-[#D52B1E] dark:text-[#E5484D]' };
      default:
        return { label: 'Sync now', icon: Cloud, spin: false, color: 'text-zinc-600 dark:text-zinc-300' };
    }
  })();
  const SyncIcon = syncMeta.icon;

  const darkNow = isDarkActive();

  return (
    <div className="min-h-dvh flex bg-[#F1F2F4] dark:bg-[#09090B] text-zinc-900 dark:text-zinc-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex flex-col sticky top-0 h-dvh border-r border-zinc-300 dark:border-zinc-700 bg-zinc-50/80 dark:bg-[#111114] transition-all duration-150 shrink-0 z-30 ${
          sidebarCollapsed ? 'w-[64px]' : 'w-56'
        }`}
      >
        {/* Brand Header */}
        <div
          className={`flex items-center h-13 border-b border-zinc-300 dark:border-zinc-700 shrink-0 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3.5'
          }`}
        >
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="flex items-center gap-2 min-w-0 cursor-pointer rounded-md"
          >
            <HelvetiaLogo className="w-6 h-6" />
            {!sidebarCollapsed && (
              <span className="text-[13px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
                HelvetiaPlan
              </span>
            )}
          </button>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="p-1 rounded-md text-zinc-600 hover:text-zinc-700 hover:bg-zinc-200/60 dark:hover:text-zinc-200 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Understated Semester Row */}
        {!sidebarCollapsed ? (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-zinc-300 dark:border-zinc-700 shrink-0">
            <span
              className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300 truncate"
              title={activeSemester?.name ?? 'No semester'}
            >
              {activeSemester?.name ?? 'No semester'}
            </span>
            {settings.enableWeekAB && (
              <button
                type="button"
                onClick={toggleWeekType}
                title="Switch active Week A/B"
                className="shrink-0 inline-flex items-center gap-1 rounded-md border border-zinc-200/90 dark:border-zinc-600 bg-white dark:bg-zinc-900 px-1.5 py-[1px] text-[10px] font-medium text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-600 transition-colors cursor-pointer"
              >
                <span className="w-1 h-1 rounded-full bg-[#D52B1E] dark:bg-[#E5484D]" />
                <span>W{settings.currentWeekType}</span>
              </button>
            )}
          </div>
        ) : (
          settings.enableWeekAB && (
            <div className="flex justify-center py-2 border-b border-zinc-300 dark:border-zinc-700 shrink-0">
              <button
                type="button"
                onClick={toggleWeekType}
                title={`Week ${settings.currentWeekType} (click to switch)`}
                className="inline-flex items-center justify-center rounded-md border border-zinc-200/90 dark:border-zinc-600 bg-white dark:bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-600 transition-colors cursor-pointer"
              >
                W{settings.currentWeekType}
              </button>
            </div>
          )
        )}

        {/* Quick Add */}
        <div className={`px-2.5 pt-2.5 pb-1 shrink-0 ${sidebarCollapsed ? 'flex justify-center' : ''}`}>
          <button
            type="button"
            onClick={() => onOpenQuickAdd('task')}
            title="Quick Add"
            aria-label="Quick Add"
            className={`flex items-center justify-center gap-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 text-xs font-medium h-8 transition-colors cursor-pointer ${
              sidebarCollapsed ? 'w-8 p-0' : 'w-full px-2.5'
            }`}
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            {!sidebarCollapsed && <span>Quick Add</span>}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-0.5" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                className={`relative w-full flex items-center gap-2.5 rounded-md py-1.5 px-2.5 text-[13px] transition-colors cursor-pointer ${
                  sidebarCollapsed ? 'justify-center px-0' : ''
                } ${
                  active
                    ? 'bg-zinc-200/70 dark:bg-zinc-800/80 text-zinc-950 dark:text-zinc-50 font-medium'
                    : 'text-zinc-600 dark:text-zinc-300 font-normal hover:bg-zinc-200/45 dark:hover:bg-zinc-800/50 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {active && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-[#D52B1E] dark:bg-[#E5484D]"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-zinc-950 dark:text-zinc-50' : 'text-zinc-600 dark:text-zinc-300'
                  }`}
                />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer */}
        <div className="p-2.5 border-t border-zinc-300 dark:border-zinc-700 space-y-0.5 shrink-0">
          {syncConfig.enabled && (
            <button
              type="button"
              onClick={handleSyncClick}
              title={
                syncStatus === 'conflict' || syncStatus === 'error'
                  ? `${syncMeta.label} — open Settings`
                  : `${syncMeta.label} (click to sync now)`
              }
              className={`w-full flex items-center gap-2.5 rounded-md py-1.5 px-2.5 text-[13px] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/45 dark:hover:bg-zinc-800/50 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer ${
                sidebarCollapsed ? 'justify-center px-0' : ''
              }`}
            >
              <SyncIcon
                className={`w-4 h-4 shrink-0 ${syncMeta.color} ${syncMeta.spin ? 'animate-spin' : ''}`}
              />
              {!sidebarCollapsed && <span className="truncate">{syncMeta.label}</span>}
            </button>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            title={darkNow ? 'Switch to light mode' : 'Switch to dark mode'}
            className={`w-full flex items-center gap-2.5 rounded-md py-1.5 px-2.5 text-[13px] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/45 dark:hover:bg-zinc-800/50 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer ${
              sidebarCollapsed ? 'justify-center px-0' : ''
            }`}
          >
            {darkNow ? (
              <Sun className="w-4 h-4 shrink-0 text-zinc-600 dark:text-zinc-300" />
            ) : (
              <Moon className="w-4 h-4 shrink-0 text-zinc-600 dark:text-zinc-300" />
            )}
            {!sidebarCollapsed && <span>{darkNow ? 'Light Mode' : 'Dark Mode'}</span>}
          </button>

          {sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="w-full flex items-center justify-center rounded-md py-1.5 text-zinc-600 hover:bg-zinc-200/45 dark:hover:bg-zinc-800/50 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Top Header */}
        <header className="md:hidden sticky top-0 z-30 flex items-center justify-between gap-2 px-4 pt-safe h-[calc(3.25rem+env(safe-area-inset-top))] border-b border-zinc-300 dark:border-zinc-700 bg-[#F1F2F4]/95 dark:bg-[#111114]/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0">
            <HelvetiaLogo className="w-6 h-6" />
            <div className="min-w-0">
              <div className="text-[13px] font-semibold leading-tight tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
                {activeNav.label}
              </div>
              <div className="text-[10px] text-zinc-600 dark:text-zinc-300 truncate">
                {activeSemester?.name ?? 'HelvetiaPlan'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {syncConfig.enabled && (
              <button
                type="button"
                onClick={handleSyncClick}
                aria-label={syncMeta.label}
                title={syncMeta.label}
                className="p-1.5 rounded-md hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <SyncIcon
                  className={`w-4 h-4 ${syncMeta.color} ${syncMeta.spin ? 'animate-spin' : ''}`}
                />
              </button>
            )}
            {settings.enableWeekAB && (
              <button
                type="button"
                onClick={toggleWeekType}
                aria-label={`Switch week type, currently Week ${settings.currentWeekType}`}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-200/90 dark:border-zinc-600 bg-white dark:bg-zinc-900 px-1.5 py-1 text-[10px] font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                <span className="w-1 h-1 rounded-full bg-[#D52B1E] dark:bg-[#E5484D]" />
                <span>W{settings.currentWeekType}</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-1.5 rounded-md text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              {darkNow ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onOpenQuickAdd('task')}
              aria-label="Quick Add"
              className="p-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-zinc-300 dark:border-zinc-700 bg-[#F1F2F4]/95 dark:bg-[#111114]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5 h-14">
          {mobilePrimaryItems.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'text-zinc-950 dark:text-zinc-50'
                    : 'text-zinc-600 dark:text-zinc-300'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span>{item.shortLabel}</span>
                {active && (
                  <span
                    className="absolute bottom-1 w-1 h-1 rounded-full bg-[#D52B1E] dark:bg-[#E5484D]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
              isMoreActive || moreOpen
                ? 'text-zinc-950 dark:text-zinc-50'
                : 'text-zinc-600 dark:text-zinc-300'
            }`}
          >
            <MoreHorizontal className="w-[18px] h-[18px]" />
            <span>More</span>
            {(isMoreActive || moreOpen) && (
              <span
                className="absolute bottom-1 w-1 h-1 rounded-full bg-[#D52B1E] dark:bg-[#E5484D]"
                aria-hidden="true"
              />
            )}
          </button>
        </div>
      </nav>

      {/* Mobile "More" Drawer Sheet */}
      {moreOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="More pages"
        >
          <div
            className="fixed inset-0 bg-zinc-950/40 dark:bg-black/60 backdrop-blur-[1px]"
            onClick={() => setMoreOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 rounded-t-lg bg-white dark:bg-[#16161A] border-t border-zinc-300 dark:border-zinc-700 shadow-lg pb-[env(safe-area-inset-bottom)]">
            <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-300 dark:border-zinc-700">
              <span className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                More
              </span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="p-1 rounded-md text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 p-3">
              {mobileMoreItems.map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`relative flex items-center gap-2.5 rounded-md border px-3 py-2.5 text-left text-[13px] transition-colors cursor-pointer ${
                      active
                        ? 'border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800/80 text-zinc-950 dark:text-zinc-50 font-medium'
                        : 'border-zinc-300 dark:border-zinc-700 bg-zinc-50/50 dark:bg-[#111114] text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    {active && (
                      <span
                        className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-[#D52B1E] dark:bg-[#E5484D]"
                        aria-hidden="true"
                      />
                    )}
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
