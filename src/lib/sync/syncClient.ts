import type { AppDataState } from '../../types/models';
import { normalizeServerUrl, type SyncConfig } from './syncConfig';

export type TestConnectionResult =
  | { ok: true; revision: number; updatedAt: string | null }
  | { ok: false; error: string };

export type PullRemoteResult =
  | {
      ok: true;
      revision: number;
      updatedAt: string | null;
      deviceId: string | null;
      state: AppDataState | null;
    }
  | { ok: false; offline?: boolean; error: string };

export type PushRemoteResult =
  | { status: 'synced'; revision: number; updatedAt: string }
  | {
      status: 'conflict';
      serverRevision: number;
      serverUpdatedAt: string | null;
      serverDeviceId: string | null;
      serverState: AppDataState;
    }
  | { status: 'error'; offline?: boolean; error: string };

const REQUEST_TIMEOUT_MS = 10_000;

async function fetchWithTimeout(url: string, options: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function formatNetworkError(err: unknown): { offline: boolean; error: string } {
  if (err instanceof Error && err.name === 'AbortError') {
    return { offline: true, error: 'Connection timed out. Check your server URL and network.' };
  }
  if (err instanceof TypeError) {
    return {
      offline: true,
      error: 'Unable to reach sync server. Make sure it is running and reachable.',
    };
  }
  return {
    offline: false,
    error: err instanceof Error ? err.message : 'Unexpected network error.',
  };
}

export async function testSyncConnection(
  serverUrl: string,
  token: string,
): Promise<TestConnectionResult> {
  const base = normalizeServerUrl(serverUrl);
  if (!base) {
    return { ok: false, error: 'Please enter a server URL.' };
  }
  if (!token.trim()) {
    return { ok: false, error: 'Please enter your sync token.' };
  }

  try {
    const healthRes = await fetchWithTimeout(`${base}/api/health`);
    if (!healthRes.ok) {
      return { ok: false, error: `Health check failed (HTTP ${healthRes.status}).` };
    }

    const syncRes = await fetchWithTimeout(`${base}/api/sync`, {
      headers: { Authorization: `Bearer ${token.trim()}` },
    });
    if (syncRes.status === 401) {
      return { ok: false, error: 'Invalid sync token (401 Unauthorized).' };
    }
    if (!syncRes.ok) {
      return { ok: false, error: `Sync endpoint returned HTTP ${syncRes.status}.` };
    }

    const body = (await syncRes.json()) as {
      revision?: number;
      updatedAt?: string | null;
    };
    return {
      ok: true,
      revision: typeof body.revision === 'number' ? body.revision : 0,
      updatedAt: typeof body.updatedAt === 'string' ? body.updatedAt : null,
    };
  } catch (err) {
    const formatted = formatNetworkError(err);
    return { ok: false, error: formatted.error };
  }
}

export async function pullRemoteState(config: SyncConfig): Promise<PullRemoteResult> {
  const base = normalizeServerUrl(config.serverUrl);
  if (!base || !config.token.trim()) {
    return { ok: false, error: 'Server URL and sync token are required.' };
  }

  try {
    const res = await fetchWithTimeout(`${base}/api/sync`, {
      headers: { Authorization: `Bearer ${config.token.trim()}` },
    });
    if (res.status === 401) {
      return { ok: false, error: 'Unauthorized: check your sync token.' };
    }
    if (!res.ok) {
      return { ok: false, error: `Pull failed (HTTP ${res.status}).` };
    }

    const body = (await res.json()) as {
      revision?: number;
      updatedAt?: string | null;
      deviceId?: string | null;
      state?: AppDataState | null;
    };

    return {
      ok: true,
      revision: typeof body.revision === 'number' ? body.revision : 0,
      updatedAt: typeof body.updatedAt === 'string' ? body.updatedAt : null,
      deviceId: typeof body.deviceId === 'string' ? body.deviceId : null,
      state: body.state ?? null,
    };
  } catch (err) {
    const formatted = formatNetworkError(err);
    return { ok: false, offline: formatted.offline, error: formatted.error };
  }
}

export type CalendarFeedsResult =
  | {
      ok: true;
      urls: {
        all: string;
        classes: string;
        tasks: string;
      };
    }
  | { ok: false; error: string };

export async function fetchCalendarFeeds(config: SyncConfig): Promise<CalendarFeedsResult> {
  const base = normalizeServerUrl(config.serverUrl);
  if (!base || !config.token.trim()) {
    return { ok: false, error: 'Server URL and sync token are required.' };
  }

  try {
    const res = await fetchWithTimeout(`${base}/api/calendar/feeds`, {
      headers: { Authorization: `Bearer ${config.token.trim()}` },
    });
    if (res.status === 401) {
      return { ok: false, error: 'Unauthorized: check your sync token.' };
    }
    if (!res.ok) {
      return { ok: false, error: `Failed to load calendar feeds (HTTP ${res.status}).` };
    }

    const body = (await res.json()) as {
      feeds?: { all?: string; classes?: string; tasks?: string };
    };
    if (!body.feeds?.all || !body.feeds?.classes || !body.feeds?.tasks) {
      return { ok: false, error: 'Sync server does not support live calendar feeds yet.' };
    }

    return {
      ok: true,
      urls: {
        all: `${base}${body.feeds.all}`,
        classes: `${base}${body.feeds.classes}`,
        tasks: `${base}${body.feeds.tasks}`,
      },
    };
  } catch (err) {
    return { ok: false, error: formatNetworkError(err).error };
  }
}

export interface GoogleCalendarPreferences {
  includeClasses: boolean;
  includeExams: boolean;
  includeHomework: boolean;
  includeProjects: boolean;
  includeReadings: boolean;
  includeEvents: boolean;
  includeHolidays: boolean;
  includeCompleted: boolean;
}

export interface GoogleCalendarStatus {
  configured: boolean;
  connected: boolean;
  calendarId: string | null;
  calendarName: string;
  lastSyncedAt: string | null;
  syncedEventCount: number;
  lastError: string | null;
  redirectUri: string | null;
  preferences?: GoogleCalendarPreferences;
}

export async function updateGoogleCalendarPreferences(
  config: SyncConfig,
  patch: Partial<GoogleCalendarPreferences>,
): Promise<{ ok: true; status: GoogleCalendarStatus } | { ok: false; error: string }> {
  const base = normalizeServerUrl(config.serverUrl);
  if (!base || !config.token.trim()) {
    return { ok: false, error: 'Server URL and sync token are required.' };
  }
  try {
    const res = await fetchWithTimeout(`${base}/api/google/preferences`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${config.token.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(patch),
    });
    const body = (await res.json().catch(() => ({}))) as GoogleCalendarStatus & { error?: string };
    if (!res.ok) {
      return {
        ok: false,
        error: body.error || `Failed to save calendar preferences (HTTP ${res.status}).`,
      };
    }
    return { ok: true, status: body };
  } catch (err) {
    return { ok: false, error: formatNetworkError(err).error };
  }
}

export async function fetchGoogleCalendarStatus(
  config: SyncConfig,
): Promise<{ ok: true; status: GoogleCalendarStatus } | { ok: false; error: string }> {
  const base = normalizeServerUrl(config.serverUrl);
  if (!base || !config.token.trim()) {
    return { ok: false, error: 'Server URL and sync token are required.' };
  }
  try {
    const res = await fetchWithTimeout(`${base}/api/google/status`, {
      headers: { Authorization: `Bearer ${config.token.trim()}` },
    });
    if (res.status === 401) {
      return { ok: false, error: 'Unauthorized: check your sync token.' };
    }
    if (!res.ok) {
      return { ok: false, error: `Failed to fetch Google Calendar status (HTTP ${res.status}).` };
    }
    const status = (await res.json()) as GoogleCalendarStatus;
    return { ok: true, status };
  } catch (err) {
    return { ok: false, error: formatNetworkError(err).error };
  }
}

export async function createGoogleAuthUrl(
  config: SyncConfig,
): Promise<{ ok: true; authUrl: string } | { ok: false; error: string }> {
  const base = normalizeServerUrl(config.serverUrl);
  if (!base || !config.token.trim()) {
    return { ok: false, error: 'Server URL and sync token are required.' };
  }
  try {
    const res = await fetchWithTimeout(`${base}/api/google/auth-url`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.token.trim()}` },
    });
    const body = (await res.json().catch(() => ({}))) as { authUrl?: string; error?: string };
    if (!res.ok || !body.authUrl) {
      return { ok: false, error: body.error || `Failed to start Google sign-in (HTTP ${res.status}).` };
    }
    return { ok: true, authUrl: body.authUrl };
  } catch (err) {
    return { ok: false, error: formatNetworkError(err).error };
  }
}

export async function triggerGoogleCalendarSync(
  config: SyncConfig,
): Promise<{ ok: true; status: GoogleCalendarStatus } | { ok: false; error: string }> {
  const base = normalizeServerUrl(config.serverUrl);
  if (!base || !config.token.trim()) {
    return { ok: false, error: 'Server URL and sync token are required.' };
  }
  try {
    const res = await fetchWithTimeout(`${base}/api/google/sync`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.token.trim()}` },
    });
    const body = (await res.json().catch(() => ({}))) as GoogleCalendarStatus & { error?: string };
    if (!res.ok) {
      return { ok: false, error: body.error || `Google Calendar sync failed (HTTP ${res.status}).` };
    }
    return { ok: true, status: body };
  } catch (err) {
    return { ok: false, error: formatNetworkError(err).error };
  }
}

export async function disconnectGoogleCalendar(
  config: SyncConfig,
): Promise<{ ok: true; calendarDeleted?: boolean } | { ok: false; error: string }> {
  const base = normalizeServerUrl(config.serverUrl);
  if (!base || !config.token.trim()) {
    return { ok: false, error: 'Server URL and sync token are required.' };
  }
  try {
    const res = await fetchWithTimeout(`${base}/api/google/disconnect`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.token.trim()}` },
    });
    if (!res.ok) {
      return { ok: false, error: `Failed to disconnect Google Calendar (HTTP ${res.status}).` };
    }
    const body = (await res.json().catch(() => ({}))) as { calendarDeleted?: boolean };
    return { ok: true, calendarDeleted: body.calendarDeleted };
  } catch (err) {
    return { ok: false, error: formatNetworkError(err).error };
  }
}

export async function pushRemoteState(
  config: SyncConfig,
  state: AppDataState,
  baseRevision: number,
  force = false,
): Promise<PushRemoteResult> {
  const base = normalizeServerUrl(config.serverUrl);
  if (!base || !config.token.trim()) {
    return { status: 'error', error: 'Server URL and sync token are required.' };
  }

  try {
    const res = await fetchWithTimeout(`${base}/api/sync`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${config.token.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        baseRevision,
        deviceId: config.deviceId,
        force,
        state,
      }),
    });

    if (res.status === 401) {
      return { status: 'error', error: 'Unauthorized: check your sync token.' };
    }

    if (res.status === 409) {
      const body = (await res.json()) as {
        serverRevision: number;
        serverUpdatedAt: string | null;
        serverDeviceId: string | null;
        serverState: AppDataState;
      };
      return {
        status: 'conflict',
        serverRevision: body.serverRevision,
        serverUpdatedAt: body.serverUpdatedAt ?? null,
        serverDeviceId: body.serverDeviceId ?? null,
        serverState: body.serverState,
      };
    }

    if (!res.ok) {
      return { status: 'error', error: `Push failed (HTTP ${res.status}).` };
    }

    const body = (await res.json()) as { revision: number; updatedAt: string };
    return {
      status: 'synced',
      revision: body.revision,
      updatedAt: body.updatedAt,
    };
  } catch (err) {
    const formatted = formatNetworkError(err);
    return { status: 'error', offline: formatted.offline, error: formatted.error };
  }
}
