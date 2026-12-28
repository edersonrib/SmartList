import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Session, User } from '@supabase/supabase-js';
import { DEFAULT_CURRENCY } from '@/config/constants';
import { isSupabaseConfigured } from '@/config/env';
import { authService } from '@/services/auth/authService';
import { db } from '@/services/database/schema';
import { ensureDatabaseSeeded } from '@/services/database/seed';
import { getOrCreateUserPreferences, preferencesRepo } from '@/services/database/repositories';
import {
  getLastSyncedMetaKey,
  retryFailedSyncItems,
  runSyncCycle,
  type SyncCycleResult,
} from '@/services/sync/syncEngine';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import type { CurrencyCode, NavRoute, ThemePreference, UserPreferences } from '@/types';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface AppContextValue {
  ready: boolean;
  route: NavRoute;
  setRoute: (route: NavRoute) => void;
  selectedListId: string | null;
  setSelectedListId: (id: string | null) => void;
  selectedProductId: string | null;
  setSelectedProductId: (id: string | null) => void;
  isOnline: boolean;
  isSupabaseReady: boolean;
  session: Session | null;
  user: User | null;
  userId: string | null;
  isGuestMode: boolean;
  preferences: UserPreferences | null;
  currency: CurrencyCode;
  theme: ThemePreference;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
  pendingSyncCount: number;
  failedSyncCount: number;
  triggerSync: () => Promise<SyncCycleResult | null>;
  retryFailedSync: () => Promise<void>;
  updatePreferences: (
    patch: Partial<Pick<UserPreferences, 'currency' | 'theme' | 'default_store'>>,
  ) => Promise<void>;
  toasts: ToastMessage[];
  notify: (text: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isOnline = useOnlineStatus();
  const isSupabaseReady = isSupabaseConfigured();

  const [ready, setReady] = useState(false);
  const [route, setRoute] = useState<NavRoute>('dashboard');
  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const user = session?.user ?? null;
  const userId = user?.id ?? null;
  const isGuestMode = !user;

  const previousUserIdRef = useRef<string | null | undefined>(undefined);

  // Scoped queue counts without circular import on useDatabase.ts
  const queueCounts =
    useLiveQuery(async () => {
      if (!userId) return { pending: 0, failed: 0, total: 0 };
      const items = await db.sync_queue.where('user_id').equals(userId).toArray();
      let pending = 0;
      let failed = 0;
      for (const item of items) {
        if (item.status === 'failed' && item.attempts >= item.max_attempts) {
          failed += 1;
        } else {
          pending += 1;
        }
      }
      return { pending, failed, total: pending + failed };
    }, [userId]) ?? { pending: 0, failed: 0, total: 0 };

  const notify = useCallback((text: string, type: ToastMessage['type'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const applyThemeClass = useCallback((theme: ThemePreference) => {
    const root = document.documentElement;
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const shouldDark = theme === 'dark' || (theme === 'system' && prefersDark);
    root.classList.toggle('dark', shouldDark);
  }, []);

  // Bootstrap local-first IndexedDB immediately without waiting for network or auth
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await ensureDatabaseSeeded();
        const existingSession = await authService.getSession();
        if (active) {
          setSession(existingSession);
        }
      } finally {
        if (active) setReady(true);
      }
    })();

    const unsubscribe = authService.onAuthStateChange((newSession) => {
      if (active) setSession(newSession);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Strictly isolate preferences, selections, and sync metadata on active user change
  useEffect(() => {
    if (!ready) return;

    let active = true;
    const userChanged =
      previousUserIdRef.current !== undefined && previousUserIdRef.current !== userId;
    previousUserIdRef.current = userId;

    if (userChanged) {
      setSelectedListId(null);
      setSelectedProductId(null);
      setLastSyncError(null);
    }

    (async () => {
      const scopedPrefs = await getOrCreateUserPreferences(userId);
      if (!active) return;
      setPreferences(scopedPrefs);
      applyThemeClass(scopedPrefs.theme);

      if (userId) {
        const metaSync = await db.app_meta.get(getLastSyncedMetaKey(userId));
        if (active) {
          setLastSyncedAt(metaSync?.value ?? null);
        }
      } else {
        setLastSyncedAt(null);
      }
    })();

    return () => {
      active = false;
    };
  }, [ready, userId, applyThemeClass]);

  const triggerSync = useCallback(async (): Promise<SyncCycleResult | null> => {
    if (!isSupabaseReady || !userId || !isOnline) return null;
    setIsSyncing(true);
    try {
      const result = await runSyncCycle(userId);
      if (result.syncedAt) setLastSyncedAt(result.syncedAt);
      setLastSyncError(result.lastError);
      return result;
    } finally {
      setIsSyncing(false);
    }
  }, [isOnline, isSupabaseReady, userId]);

  const retryFailedSync = useCallback(async () => {
    if (!userId || !isSupabaseReady) return;
    setIsSyncing(true);
    try {
      const result = await retryFailedSyncItems(userId);
      if (result.syncedAt) setLastSyncedAt(result.syncedAt);
      setLastSyncError(result.lastError);
      if (result.failedCount === 0) {
        notify('Sincronização concluída com sucesso.', 'success');
      } else {
        notify(`Ainda existem ${result.failedCount} operações pendentes.`, 'error');
      }
    } finally {
      setIsSyncing(false);
    }
  }, [isSupabaseReady, notify, userId]);

  // Automatic background synchronization whenever connectivity returns for authenticated users
  useEffect(() => {
    if (ready && isOnline && userId && isSupabaseReady) {
      void triggerSync();
    }
  }, [ready, isOnline, userId, isSupabaseReady, triggerSync]);

  const updatePreferences = useCallback(
    async (patch: Partial<Pick<UserPreferences, 'currency' | 'theme' | 'default_store'>>) => {
      const activePrefs = preferences && (preferences.user_id ?? null) === userId
        ? preferences
        : await getOrCreateUserPreferences(userId);
      const updated = await preferencesRepo.update(activePrefs.id, patch, userId);
      setPreferences(updated);
      if (patch.theme) {
        applyThemeClass(patch.theme);
      }
      if (userId && isOnline && isSupabaseReady) {
        void triggerSync();
      }
    },
    [applyThemeClass, isOnline, isSupabaseReady, preferences, triggerSync, userId],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      route,
      setRoute,
      selectedListId,
      setSelectedListId,
      selectedProductId,
      setSelectedProductId,
      isOnline,
      isSupabaseReady,
      session,
      user,
      userId,
      isGuestMode,
      preferences,
      currency: preferences?.currency ?? DEFAULT_CURRENCY,
      theme: preferences?.theme ?? 'light',
      isSyncing,
      lastSyncedAt,
      lastSyncError,
      pendingSyncCount: queueCounts.pending,
      failedSyncCount: queueCounts.failed,
      triggerSync,
      retryFailedSync,
      updatePreferences,
      toasts,
      notify,
      dismissToast,
    }),
    [
      ready,
      route,
      selectedListId,
      selectedProductId,
      isOnline,
      isSupabaseReady,
      session,
      user,
      userId,
      isGuestMode,
      preferences,
      isSyncing,
      lastSyncedAt,
      lastSyncError,
      queueCounts.pending,
      queueCounts.failed,
      triggerSync,
      retryFailedSync,
      updatePreferences,
      toasts,
      notify,
      dismissToast,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp deve ser utilizado dentro de <AppProvider>.');
  return ctx;
}
