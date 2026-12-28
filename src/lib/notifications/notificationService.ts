import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { AppDataState } from '../../types/models';
import { useAppStore } from '../../store/useAppStore';
import { buildUpcomingNotifications } from './notificationPlanner';

const CHANNEL_ID = 'helvetia-reminders';
const FIRED_STORAGE_KEY = 'helvetia-plan-fired-notifications-v1';

let channelReady = false;
let rescheduleTimer: ReturnType<typeof setTimeout> | null = null;
let desktopTickTimer: ReturnType<typeof setInterval> | null = null;

function isNativeAndroidOrIOS(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function loadFiredKeys(): Set<string> {
  if (typeof window === 'undefined' || !window.localStorage) return new Set();
  try {
    const raw = window.localStorage.getItem(FIRED_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    return Array.isArray(arr) ? new Set(arr.filter((v): v is string => typeof v === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveFiredKeys(keys: Set<string>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    // Keep only the most recent 200 keys to prevent unbounded growth
    const trimmed = Array.from(keys).slice(-200);
    window.localStorage.setItem(FIRED_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage errors
  }
}

async function ensureAndroidChannel(): Promise<void> {
  if (!isNativeAndroidOrIOS() || channelReady) return;
  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: 'HelvetiaPlan Reminders',
      description: 'Class, exam, and homework reminders',
      importance: 4, // HIGH
      visibility: 1, // PUBLIC
      sound: 'default',
    });
    channelReady = true;
  } catch {
    // Channel may already exist or not supported on platform
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (isNativeAndroidOrIOS()) {
    try {
      const current = await LocalNotifications.checkPermissions();
      if (current.display === 'granted') return true;
      const requested = await LocalNotifications.requestPermissions();
      return requested.display === 'granted';
    } catch {
      return false;
    }
  }

  if (typeof window !== 'undefined' && window.helvetiaPlatform?.isElectron) {
    return true;
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    try {
      const result = await Notification.requestPermission();
      return result === 'granted';
    } catch {
      return false;
    }
  }

  return false;
}

async function deliverDesktopNotification(title: string, body: string): Promise<boolean> {
  if (typeof window !== 'undefined' && typeof window.helvetiaPlatform?.notify === 'function') {
    try {
      return await window.helvetiaPlatform.notify(title, body);
    } catch {
      return false;
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body });
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export async function sendTestNotification(): Promise<{ ok: boolean; message: string }> {
  const granted = await requestNotificationPermission();
  if (!granted) {
    return {
      ok: false,
      message: 'Notification permission was denied. Enable it in your system settings.',
    };
  }

  if (isNativeAndroidOrIOS()) {
    try {
      await ensureAndroidChannel();
      await LocalNotifications.schedule({
        notifications: [
          {
            id: 999999,
            title: 'HelvetiaPlan Test Reminder',
            body: 'Notifications are working on your device.',
            channelId: CHANNEL_ID,
            smallIcon: 'ic_stat_helvetia',
            iconColor: '#D52B1E',
            schedule: { at: new Date(Date.now() + 1000), allowWhileIdle: true },
          },
        ],
      });
      return { ok: true, message: 'Test notification scheduled on Android.' };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to schedule test notification.',
      };
    }
  }

  const sent = await deliverDesktopNotification(
    'HelvetiaPlan Test Reminder',
    'Desktop notifications are working.',
  );
  return sent
    ? { ok: true, message: 'Test notification sent.' }
    : { ok: false, message: 'Could not display desktop notification.' };
}

export async function syncNativeNotifications(state: AppDataState): Promise<void> {
  if (!isNativeAndroidOrIOS()) return;

  try {
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }

    if (!state.settings.notifications?.enabled) return;

    const perms = await LocalNotifications.checkPermissions();
    if (perms.display !== 'granted') return;

    await ensureAndroidChannel();
    const planned = buildUpcomingNotifications(state, new Date(), 7).slice(0, 60);
    if (planned.length === 0) return;

    await LocalNotifications.schedule({
      notifications: planned.map((item) => ({
        id: item.id,
        title: item.title,
        body: item.body,
        channelId: CHANNEL_ID,
        smallIcon: 'ic_stat_helvetia',
        iconColor: '#D52B1E',
        schedule: { at: item.fireAt, allowWhileIdle: true },
      })),
    });
  } catch (err) {
    console.warn('Failed to sync native notifications:', err);
  }
}

function runDesktopReminderTick(): void {
  if (isNativeAndroidOrIOS()) return;
  const state = useAppStore.getState().exportState();
  if (!state.settings.notifications?.enabled) return;

  const now = new Date();
  // Check reminders that fell due in the last 2 minutes up to right now
  const lookbackStart = new Date(now.getTime() - 2 * 60 * 1000);
  const dueSoon = buildUpcomingNotifications(state, lookbackStart, 1).filter(
    (item) => item.fireAt <= now && item.fireAt >= lookbackStart,
  );
  if (dueSoon.length === 0) return;

  const fired = loadFiredKeys();
  let changed = false;

  for (const item of dueSoon) {
    if (fired.has(item.dedupKey)) continue;
    fired.add(item.dedupKey);
    changed = true;
    void deliverDesktopNotification(item.title, item.body);
  }

  if (changed) {
    saveFiredKeys(fired);
  }
}

export function initNotifications(): () => void {
  const scheduleSync = () => {
    if (rescheduleTimer) clearTimeout(rescheduleTimer);
    rescheduleTimer = setTimeout(() => {
      rescheduleTimer = null;
      const state = useAppStore.getState().exportState();
      void syncNativeNotifications(state);
    }, 1500);
  };

  // Initial scheduling / tick on launch
  if (isNativeAndroidOrIOS()) {
    void syncNativeNotifications(useAppStore.getState().exportState());
  } else {
    runDesktopReminderTick();
    desktopTickTimer = setInterval(runDesktopReminderTick, 30_000);
  }

  const unsubscribe = useAppStore.subscribe(() => {
    if (isNativeAndroidOrIOS()) {
      scheduleSync();
    }
  });

  return () => {
    unsubscribe();
    if (rescheduleTimer) {
      clearTimeout(rescheduleTimer);
      rescheduleTimer = null;
    }
    if (desktopTickTimer) {
      clearInterval(desktopTickTimer);
      desktopTickTimer = null;
    }
  };
}
