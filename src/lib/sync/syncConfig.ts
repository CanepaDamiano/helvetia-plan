export const SYNC_STORAGE_KEY = 'helvetia-plan-sync-v1';

export interface SyncConfig {
  enabled: boolean;
  serverUrl: string;
  token: string;
  deviceId: string;
  autoSync: boolean;
  lastRevision: number;
  lastSyncedAt: string | null;
}

export function normalizeServerUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function generateDeviceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `dev-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `dev-${Math.random().toString(36).slice(2, 10)}`;
}

export function createDefaultSyncConfig(): SyncConfig {
  return {
    enabled: false,
    serverUrl: '',
    token: '',
    deviceId: generateDeviceId(),
    autoSync: true,
    lastRevision: 0,
    lastSyncedAt: null,
  };
}

export function loadSyncConfig(): SyncConfig {
  const defaults = createDefaultSyncConfig();
  if (typeof window === 'undefined' || !window.localStorage) {
    return defaults;
  }
  try {
    const raw = window.localStorage.getItem(SYNC_STORAGE_KEY);
    if (!raw) {
      saveSyncConfig(defaults);
      return defaults;
    }
    const parsed = JSON.parse(raw) as Partial<SyncConfig>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : false,
      serverUrl: typeof parsed.serverUrl === 'string' ? normalizeServerUrl(parsed.serverUrl) : '',
      token: typeof parsed.token === 'string' ? parsed.token : '',
      deviceId:
        typeof parsed.deviceId === 'string' && parsed.deviceId.trim()
          ? parsed.deviceId.trim()
          : defaults.deviceId,
      autoSync: typeof parsed.autoSync === 'boolean' ? parsed.autoSync : true,
      lastRevision:
        typeof parsed.lastRevision === 'number' && Number.isFinite(parsed.lastRevision)
          ? Math.max(0, parsed.lastRevision)
          : 0,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
    };
  } catch {
    return defaults;
  }
}

export function saveSyncConfig(config: SyncConfig): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(config));
  } catch (err) {
    console.warn('Failed to save sync config:', err);
  }
}
