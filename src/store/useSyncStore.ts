import { create } from 'zustand';
import type { AppDataState } from '../types/models';
import { useAppStore } from './useAppStore';
import {
  loadSyncConfig,
  normalizeServerUrl,
  saveSyncConfig,
  type SyncConfig,
} from '../lib/sync/syncConfig';
import {
  pullRemoteState,
  pushRemoteState,
  testSyncConnection,
} from '../lib/sync/syncClient';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'conflict' | 'error';

export interface SyncConflict {
  serverRevision: number;
  serverUpdatedAt: string | null;
  serverDeviceId: string | null;
  serverState: AppDataState;
}

export interface SyncStore {
  config: SyncConfig;
  status: SyncStatus;
  errorMessage: string | null;
  hasLocalChanges: boolean;
  conflict: SyncConflict | null;

  updateSyncConfig: (patch: Partial<SyncConfig>) => void;
  testConnection: () => Promise<{ ok: boolean; message: string }>;
  syncNow: () => Promise<void>;
  pullNow: () => Promise<void>;
  pushNow: (force?: boolean) => Promise<void>;
  resolveConflict: (choice: 'use_server' | 'use_local') => Promise<void>;
  markLocalChange: () => void;
}

let isApplyingRemoteState = false;
let autoPushTimer: ReturnType<typeof setTimeout> | null = null;

function applyRemoteState(remoteState: AppDataState): void {
  isApplyingRemoteState = true;
  try {
    useAppStore.getState().importState(remoteState);
  } finally {
    isApplyingRemoteState = false;
  }
}

export const useSyncStore = create<SyncStore>((set, get) => ({
  config: loadSyncConfig(),
  status: 'idle',
  errorMessage: null,
  hasLocalChanges: false,
  conflict: null,

  updateSyncConfig: (patch) => {
    set((state) => {
      const next: SyncConfig = {
        ...state.config,
        ...patch,
        serverUrl:
          typeof patch.serverUrl === 'string'
            ? normalizeServerUrl(patch.serverUrl)
            : state.config.serverUrl,
      };
      saveSyncConfig(next);
      return {
        config: next,
        errorMessage: null,
        status: next.enabled ? state.status : 'idle',
      };
    });
  },

  testConnection: async () => {
    const { config } = get();
    const res = await testSyncConnection(config.serverUrl, config.token);
    if (!res.ok) {
      set({ errorMessage: res.error, status: 'error' });
      return { ok: false, message: res.error };
    }
    set({ errorMessage: null });
    const revLabel = res.revision === 0 ? 'empty server (rev #0)' : `revision #${res.revision}`;
    return { ok: true, message: `Connected to sync server (${revLabel}).` };
  },

  pushNow: async (force = false) => {
    const { config, status } = get();
    if (status === 'syncing') return;
    if (!config.serverUrl || !config.token.trim()) {
      set({ status: 'error', errorMessage: 'Server URL and sync token are required.' });
      return;
    }

    set({ status: 'syncing', errorMessage: null });
    const localState = useAppStore.getState().exportState();
    const res = await pushRemoteState(config, localState, config.lastRevision, force);

    if (res.status === 'synced') {
      const nextConfig: SyncConfig = {
        ...get().config,
        lastRevision: res.revision,
        lastSyncedAt: res.updatedAt,
      };
      saveSyncConfig(nextConfig);
      set({
        config: nextConfig,
        status: 'synced',
        hasLocalChanges: false,
        conflict: null,
        errorMessage: null,
      });
      return;
    }

    if (res.status === 'conflict') {
      set({
        status: 'conflict',
        errorMessage: 'Server has newer changes from another device.',
        conflict: {
          serverRevision: res.serverRevision,
          serverUpdatedAt: res.serverUpdatedAt,
          serverDeviceId: res.serverDeviceId,
          serverState: res.serverState,
        },
      });
      return;
    }

    set({
      status: res.offline ? 'offline' : 'error',
      errorMessage: res.error,
    });
  },

  pullNow: async () => {
    const { config, status } = get();
    if (status === 'syncing') return;
    if (!config.serverUrl || !config.token.trim()) {
      set({ status: 'error', errorMessage: 'Server URL and sync token are required.' });
      return;
    }

    set({ status: 'syncing', errorMessage: null });
    const res = await pullRemoteState(config);
    if (!res.ok) {
      set({
        status: res.offline ? 'offline' : 'error',
        errorMessage: res.error,
      });
      return;
    }

    if (res.revision === 0 || !res.state) {
      set({
        status: 'synced',
        errorMessage: 'Server has no saved state yet. Use Push to upload local data.',
      });
      return;
    }

    applyRemoteState(res.state);
    const nextConfig: SyncConfig = {
      ...get().config,
      lastRevision: res.revision,
      lastSyncedAt: res.updatedAt ?? new Date().toISOString(),
    };
    saveSyncConfig(nextConfig);
    set({
      config: nextConfig,
      status: 'synced',
      hasLocalChanges: false,
      conflict: null,
      errorMessage: null,
    });
  },

  syncNow: async () => {
    const { config, status, hasLocalChanges } = get();
    if (status === 'syncing') return;
    if (!config.enabled) return;
    if (!config.serverUrl || !config.token.trim()) {
      set({ status: 'error', errorMessage: 'Server URL and sync token are required.' });
      return;
    }

    set({ status: 'syncing', errorMessage: null });
    const pulled = await pullRemoteState(config);
    if (!pulled.ok) {
      set({
        status: pulled.offline ? 'offline' : 'error',
        errorMessage: pulled.error,
      });
      return;
    }

    // Fresh server: push initial local snapshot
    if (pulled.revision === 0 || !pulled.state) {
      const localState = useAppStore.getState().exportState();
      const pushed = await pushRemoteState(config, localState, 0, false);
      if (pushed.status === 'synced') {
        const nextConfig: SyncConfig = {
          ...get().config,
          lastRevision: pushed.revision,
          lastSyncedAt: pushed.updatedAt,
        };
        saveSyncConfig(nextConfig);
        set({
          config: nextConfig,
          status: 'synced',
          hasLocalChanges: false,
          conflict: null,
          errorMessage: null,
        });
      } else if (pushed.status === 'conflict') {
        set({
          status: 'conflict',
          errorMessage: 'Server was updated concurrently.',
          conflict: {
            serverRevision: pushed.serverRevision,
            serverUpdatedAt: pushed.serverUpdatedAt,
            serverDeviceId: pushed.serverDeviceId,
            serverState: pushed.serverState,
          },
        });
      } else {
        set({
          status: pushed.offline ? 'offline' : 'error',
          errorMessage: pushed.error,
        });
      }
      return;
    }

    // Server is ahead of our last synced revision
    if (pulled.revision > config.lastRevision) {
      if (!hasLocalChanges || config.lastRevision === 0) {
        applyRemoteState(pulled.state);
        const nextConfig: SyncConfig = {
          ...get().config,
          lastRevision: pulled.revision,
          lastSyncedAt: pulled.updatedAt ?? new Date().toISOString(),
        };
        saveSyncConfig(nextConfig);
        set({
          config: nextConfig,
          status: 'synced',
          hasLocalChanges: false,
          conflict: null,
          errorMessage: null,
        });
      } else {
        set({
          status: 'conflict',
          errorMessage: 'Both local and server data have new changes.',
          conflict: {
            serverRevision: pulled.revision,
            serverUpdatedAt: pulled.updatedAt,
            serverDeviceId: pulled.deviceId,
            serverState: pulled.state,
          },
        });
      }
      return;
    }

    // Same revision: push local changes if any, otherwise mark synced
    if (hasLocalChanges) {
      const localState = useAppStore.getState().exportState();
      const pushed = await pushRemoteState(config, localState, config.lastRevision, false);
      if (pushed.status === 'synced') {
        const nextConfig: SyncConfig = {
          ...get().config,
          lastRevision: pushed.revision,
          lastSyncedAt: pushed.updatedAt,
        };
        saveSyncConfig(nextConfig);
        set({
          config: nextConfig,
          status: 'synced',
          hasLocalChanges: false,
          conflict: null,
          errorMessage: null,
        });
      } else if (pushed.status === 'conflict') {
        set({
          status: 'conflict',
          errorMessage: 'Server was updated concurrently.',
          conflict: {
            serverRevision: pushed.serverRevision,
            serverUpdatedAt: pushed.serverUpdatedAt,
            serverDeviceId: pushed.serverDeviceId,
            serverState: pushed.serverState,
          },
        });
      } else {
        set({
          status: pushed.offline ? 'offline' : 'error',
          errorMessage: pushed.error,
        });
      }
      return;
    }

    const nextConfig: SyncConfig = {
      ...get().config,
      lastSyncedAt: pulled.updatedAt ?? new Date().toISOString(),
    };
    saveSyncConfig(nextConfig);
    set({
      config: nextConfig,
      status: 'synced',
      errorMessage: null,
    });
  },

  resolveConflict: async (choice) => {
    const { conflict } = get();
    if (!conflict) return;
    if (choice === 'use_server') {
      applyRemoteState(conflict.serverState);
      const nextConfig: SyncConfig = {
        ...get().config,
        lastRevision: conflict.serverRevision,
        lastSyncedAt: conflict.serverUpdatedAt ?? new Date().toISOString(),
      };
      saveSyncConfig(nextConfig);
      set({
        config: nextConfig,
        status: 'synced',
        hasLocalChanges: false,
        conflict: null,
        errorMessage: null,
      });
      return;
    }

    await get().pushNow(true);
  },

  markLocalChange: () => {
    if (isApplyingRemoteState) return;
    const { config } = get();
    set({ hasLocalChanges: true });
    if (!config.enabled || !config.autoSync) return;

    if (autoPushTimer) {
      clearTimeout(autoPushTimer);
    }
    autoPushTimer = setTimeout(() => {
      autoPushTimer = null;
      const latest = useSyncStore.getState();
      if (latest.config.enabled && latest.config.autoSync && latest.status !== 'conflict') {
        void latest.syncNow();
      }
    }, 2500);
  },
}));

export function initAutoSync(): () => void {
  const unsubscribe = useAppStore.subscribe(() => {
    useSyncStore.getState().markLocalChange();
  });

  const handleFocusOrOnline = () => {
    const { config, status } = useSyncStore.getState();
    if (config.enabled && config.autoSync && status !== 'conflict') {
      void useSyncStore.getState().syncNow();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('focus', handleFocusOrOnline);
    window.addEventListener('online', handleFocusOrOnline);
  }

  // Initial startup sync if enabled
  const initial = useSyncStore.getState();
  if (initial.config.enabled && initial.config.autoSync) {
    void initial.syncNow();
  }

  return () => {
    unsubscribe();
    if (autoPushTimer) {
      clearTimeout(autoPushTimer);
      autoPushTimer = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', handleFocusOrOnline);
      window.removeEventListener('online', handleFocusOrOnline);
    }
  };
}
