import { useEffect, useState } from 'react';
import { useAppStore } from './store/useAppStore';
import { initAutoSync } from './store/useSyncStore';
import { initNotifications } from './lib/notifications/notificationService';
import type { RouteId } from './types/models';
import { AppShell } from './components/layout/AppShell';
import { QuickAddModal } from './components/common';
import { DashboardPage } from './pages/DashboardPage';
import { TimetablePage } from './pages/TimetablePage';
import { TasksPage } from './pages/TasksPage';
import { SubjectsPage } from './pages/SubjectsPage';
import { GradesPage } from './pages/GradesPage';
import { AttendancePage } from './pages/AttendancePage';
import { FocusTimerPage } from './pages/FocusTimerPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { CalculatorPage } from './pages/CalculatorPage';
import { SettingsPage } from './pages/SettingsPage';

type QuickAddTab = 'task' | 'grade' | 'slot';

export function App() {
  const theme = useAppStore((s) => s.settings.theme);

  const [activeRoute, setActiveRoute] = useState<RouteId>('dashboard');
  const [quickAdd, setQuickAdd] = useState<{ open: boolean; tab?: QuickAddTab }>({
    open: false,
    tab: 'task',
  });

  // Sync light/dark/system theme onto <html>
  useEffect(() => {
    const root = document.documentElement;
    const media =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    const applyTheme = () => {
      const shouldBeDark = theme === 'dark' || (theme === 'system' && Boolean(media?.matches));
      root.classList.toggle('dark', shouldBeDark);
    };

    applyTheme();

    if (theme === 'system' && media) {
      media.addEventListener('change', applyTheme);
      return () => media.removeEventListener('change', applyTheme);
    }
    return undefined;
  }, [theme]);

  // Initialize optional self-hosted cloud auto-sync
  useEffect(() => {
    return initAutoSync();
  }, []);

  // Initialize native notifications & reminders (Android LocalNotifications + Electron/Web)
  useEffect(() => {
    return initNotifications();
  }, []);

  const handleOpenQuickAdd = (tab?: QuickAddTab) => {
    setQuickAdd({ open: true, tab: tab ?? 'task' });
  };

  const handleCloseQuickAdd = () => {
    setQuickAdd((prev) => ({ ...prev, open: false }));
  };

  const renderPage = () => {
    switch (activeRoute) {
      case 'dashboard':
        return (
          <DashboardPage
            onNavigate={setActiveRoute}
            onOpenQuickAdd={handleOpenQuickAdd}
          />
        );
      case 'timetable':
        return <TimetablePage />;
      case 'tasks':
        return <TasksPage />;
      case 'subjects':
        return <SubjectsPage />;
      case 'grades':
        return <GradesPage />;
      case 'attendance':
        return <AttendancePage />;
      case 'focus':
        return <FocusTimerPage />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'calculator':
        return <CalculatorPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return (
          <DashboardPage
            onNavigate={setActiveRoute}
            onOpenQuickAdd={handleOpenQuickAdd}
          />
        );
    }
  };

  return (
    <>
      <AppShell
        activeRoute={activeRoute}
        onNavigate={setActiveRoute}
        onOpenQuickAdd={handleOpenQuickAdd}
      >
        {renderPage()}
      </AppShell>

      <QuickAddModal
        isOpen={quickAdd.open}
        onClose={handleCloseQuickAdd}
        initialTab={quickAdd.tab}
      />
    </>
  );
}

export default App;
