import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { DEFAULT_CURRENCY, DEFAULT_PREFERENCES_ID } from '@/config/constants';
import { isSupabaseConfigured } from '@/config/env';
import { authService } from '@/services/auth/authService';
import { db } from '@/services/database/schema';
import { ensureDatabaseSeeded } from '@/services/database/seed';
import { preferencesRepo } from '@/services/database/repositories';
import { runSyncCycle, retryFailedSyncItems, type SyncCycleResult } from '@/services/sync/syncEngine';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useSyncQueueCounts } from '@/hooks/useDatabase';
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
  updatePreferences: (patch: Partial<Pick<UserPreferences, 'currency' | 'theme' | 'default_store'>>) => Promise<void>;
  toasts: ToastMessage[];
  notify: (text: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isOnline = useOnlineStatus();
  const isSupabaseReady = isSupabaseConfigured();
  const queueCounts = useSyncQueueCounts();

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
        const prefs = await db.user_preferences.get(DEFAULT_PREFERENCES_ID);
        if (active && prefs) {
          setPreferences(prefs);
          applyThemeClass(prefs.theme);
        }
        const metaSync = await db.app_meta.get('last_synced_at');
        if (active && metaSync?.value) {
          setLastSyncedAt(metaSync.value);
        }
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
  }, [applyThemeClass]);

  const user = session?.user ?? null;
  const userId = user?.id ?? null;
  const isGuestMode = !user;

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
      const updated = await preferencesRepo.update(DEFAULT_PREFERENCES_ID, patch, userId);
      setPreferences(updated);
      if (patch.theme) {
        applyThemeClass(patch.theme);
      }
      if (userId && isOnline && isSupabaseReady) {
        void triggerSync();
      }
    },
    [applyThemeClass, isOnline, isSupabaseReady, triggerSync, userId],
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
