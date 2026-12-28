import React, { useEffect, useState } from 'react';
import {
  Cloud,
  CloudOff,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { CURRENCIES, PORTUGUESE_SUPERMARKETS } from '@/config/constants';
import { getSupabaseConfigError } from '@/config/env';
import { useApp } from '@/contexts/AppContext';
import { authService } from '@/services/auth/authService';
import {
  inspectLocalGuestData,
  migrateGuestDataToAccount,
  type GuestDataSummary,
  type MigrationResult,
} from '@/services/sync/migrationService';
import { formatDateTime } from '@/utils/format';
import { PWAInstallButton } from '@/components/common/PWAInstallButton';
import type { CurrencyCode, ThemePreference } from '@/types';

export const SettingsPage: React.FC = () => {
  const {
    currency,
    theme,
    preferences,
    updatePreferences,
    isSupabaseReady,
    isGuestMode,
    user,
    userId,
    isOnline,
    isSyncing,
    lastSyncedAt,
    lastSyncError,
    pendingSyncCount,
    failedSyncCount,
    triggerSync,
    retryFailedSync,
    notify,
  } = useApp();

  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [guestSummary, setGuestSummary] = useState<GuestDataSummary | null>(null);
  const [migrating, setMigrating] = useState(false);
  const [lastMigrationResult, setLastMigrationResult] = useState<MigrationResult | null>(null);

  useEffect(() => {
    void inspectLocalGuestData().then(setGuestSummary);
  }, [userId, lastSyncedAt]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    try {
      const res =
        authTab === 'login'
          ? await authService.signIn(email, password)
          : await authService.signUp({ email, password, displayName });

      if (!res.success) {
        notify(res.error ?? 'Erro de autenticação.', 'error');
        return;
      }

      if (res.needsEmailConfirmation) {
        notify('Conta criada. Confirme o seu email antes de iniciar sessão.', 'info');
      } else {
        notify('Sessão iniciada com sucesso.', 'success');
        setPassword('');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    const res = await authService.signOutPreservingLocalData();
    if (res.success) {
      notify('Sessão terminada. Todos os seus dados locais foram preservados.', 'info');
    } else if (res.error) {
      notify(res.error, 'error');
    }
  };

  const handleMigrate = async () => {
    if (!userId) return;
    setMigrating(true);
    try {
      const res = await migrateGuestDataToAccount(userId);
      setLastMigrationResult(res);
      setGuestSummary(await inspectLocalGuestData());
      if (res.success) {
        notify(
          `Migração verificada: ${res.migratedCount} registo(s) confirmados na nuvem. Cópia local preservada.`,
          'success',
        );
      } else {
        notify(res.error ?? 'Falha na migração.', 'error');
      }
    } finally {
      setMigrating(false);
    }
  };

  const configNote = getSupabaseConfigError();

  return (
    <div className="space-y-6 animate-enter max-w-3xl">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Definições</h2>
        <p className="mt-1 text-sm text-[#586A62] dark:text-[#98ADA3]">
          Preferências regionais, aparência, conta cloud e sincronização offline-first.
        </p>
      </div>

      {/* Preferences */}
      <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C] space-y-5">
        <h3 className="text-base font-semibold">Preferências da Aplicação</h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="pref-currency">
              Moeda predefinida
            </label>
            <select
              id="pref-currency"
              value={currency}
              onChange={(e) => {
                void updatePreferences({ currency: e.target.value as CurrencyCode });
                notify('Moeda atualizada.', 'success');
              }}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm"
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="pref-store">
              Supermercado habitual
            </label>
            <select
              id="pref-store"
              value={preferences?.default_store ?? 'Continente'}
              onChange={(e) => {
                void updatePreferences({ default_store: e.target.value });
                notify('Supermercado predefinido atualizado.', 'success');
              }}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm"
            >
              {PORTUGUESE_SUPERMARKETS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <p className="text-sm font-medium mb-2">Tema</p>
          <div className="inline-flex items-center gap-1 p-1 bg-[#EFF3F1] dark:bg-[#192621] rounded-xl">
            {(
              [
                { id: 'light', label: 'Claro' },
                { id: 'dark', label: 'Escuro' },
                { id: 'system', label: 'Sistema' },
              ] as { id: ThemePreference; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => void updatePreferences({ theme: opt.id })}
                className={`px-4 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  theme === opt.id
                    ? 'bg-white dark:bg-[#24372E] text-[#14201B] dark:text-[#EDF3F0] shadow-sm'
                    : 'text-[#55675F] dark:text-[#92A79D]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-2 border-t border-[#EDF1EE] dark:border-[#1E2E27] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">Aplicação Instalável (PWA)</p>
            <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">
              Idioma ativo: Português (Portugal) · Armazenamento offline via IndexedDB
            </p>
          </div>
          <div className="sm:w-auto">
            <PWAInstallButton compact showInstalledStatus />
          </div>
        </div>
      </section>

      {/* Cloud Sync Status */}
      <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C] space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">Estado de Sincronização</h3>
            <p className="mt-1 text-xs text-[#586A62] dark:text-[#98ADA3]">
              Resolução determinística de conflitos: última escrita vence (updated_at) com fila persistente e eliminação lógica (deleted_at).
            </p>
          </div>
          {isOnline && isSupabaseReady && !isGuestMode ? (
            <Cloud className="w-5 h-5 text-[#1B4332] dark:text-[#95D5B2] shrink-0" />
          ) : (
            <CloudOff className="w-5 h-5 text-[#697A72] shrink-0" />
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <div className="p-3 rounded-xl bg-[#F5F8F6] dark:bg-[#192520]">
            <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">Ligação</p>
            <p className="mt-1 font-medium">{isOnline ? 'Online' : 'Offline'}</p>
          </div>
          <div className="p-3 rounded-xl bg-[#F5F8F6] dark:bg-[#192520]">
            <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">Operações em fila</p>
            <p className="mt-1 font-mono font-semibold tabular-nums">{pendingSyncCount}</p>
          </div>
          <div className="p-3 rounded-xl bg-[#F5F8F6] dark:bg-[#192520]">
            <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">Falhas</p>
            <p className="mt-1 font-mono font-semibold tabular-nums">{failedSyncCount}</p>
          </div>
          <div className="p-3 rounded-xl bg-[#F5F8F6] dark:bg-[#192520]">
            <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">Última sync</p>
            <p className="mt-1 text-xs font-medium">{formatDateTime(lastSyncedAt)}</p>
          </div>
        </div>

        {lastSyncError && (
          <p className="text-xs text-[#B91C1C] dark:text-[#F87171]">
            Último erro: {lastSyncError}
          </p>
        )}

        {!isGuestMode && isSupabaseReady && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void triggerSync()}
              disabled={isSyncing || !isOnline}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#2D6A4F] disabled:opacity-50 rounded-xl cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'A sincronizar...' : 'Sincronizar Agora'}</span>
            </button>
            {failedSyncCount > 0 && (
              <button
                type="button"
                onClick={() => void retryFailedSync()}
                className="px-4 py-2 text-sm font-medium text-[#1B4332] dark:text-[#B4D3C4] bg-[#ECF3F0] dark:bg-[#1A2B24] rounded-xl cursor-pointer"
              >
                Repetir falhas
              </button>
            )}
          </div>
        )}
      </section>

      {/* Account & Guest-to-Account Migration */}
      <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C] space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">Conta e Sincronização Cloud (Supabase)</h3>
            <p className="mt-1 text-xs text-[#586A62] dark:text-[#98ADA3]">
              A terminação de sessão nunca elimina os seus dados locais em IndexedDB.
            </p>
          </div>
          <ShieldCheck className="w-5 h-5 text-[#1B4332] dark:text-[#95D5B2] shrink-0" />
        </div>

        {!isSupabaseReady ? (
          <div className="p-4 rounded-xl bg-[#F5F8F6] dark:bg-[#192520] text-sm text-[#495B53] dark:text-[#AFC4BA] space-y-2">
            <p className="font-medium text-[#14201B] dark:text-[#EDF3F0]">
              Modo Convidado ativo (cloud ainda não configurada)
            </p>
            <p className="text-xs leading-relaxed">{configNote}</p>
            <p className="text-xs leading-relaxed">
              Para ativar contas e sincronização multi-dispositivo, execute as migrações SQL em{' '}
              <code className="font-mono text-[11px]">supabase/migrations/</code> e configure{' '}
              <code className="font-mono text-[11px]">VITE_SUPABASE_URL</code> e{' '}
              <code className="font-mono text-[11px]">VITE_SUPABASE_ANON_KEY</code> no ficheiro{' '}
              <code className="font-mono text-[11px]">.env</code>.
            </p>
          </div>
        ) : user ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[#ECF3F0] dark:bg-[#1A2B24] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#1B4332] dark:text-[#B7E4C7]">
                  Sessão iniciada
                </p>
                <p className="text-xs text-[#43584F] dark:text-[#9FC0B0]">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#14201B] dark:text-[#EDF3F0] bg-white dark:bg-[#141E1A] border border-[#D4DDD8] dark:border-[#283B33] rounded-xl cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Terminar sessão (manter locais)</span>
              </button>
            </div>

            {guestSummary && guestSummary.totalRecords > 0 && (
              <div className="p-4 rounded-xl bg-[#F5F8F6] dark:bg-[#192520] space-y-3">
                <div>
                  <p className="text-sm font-medium">
                    Dados locais de convidado detetados ({guestSummary.totalRecords} registos)
                  </p>
                  <p className="mt-0.5 text-xs text-[#586A62] dark:text-[#98ADA3]">
                    {guestSummary.lists} listas · {guestSummary.items} artigos ·{' '}
                    {guestSummary.priceObservations} observações de preço ·{' '}
                    {guestSummary.favorites} favoritos
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleMigrate()}
                  disabled={migrating || !isOnline}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#2D6A4F] disabled:opacity-50 rounded-xl cursor-pointer"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>{migrating ? 'A migrar e verificar...' : 'Migrar Dados Locais para a Conta'}</span>
                </button>
              </div>
            )}

            {lastMigrationResult && (
              <div className="p-3.5 rounded-xl bg-[#F5F8F6] dark:bg-[#192520] text-xs text-[#50615A] dark:text-[#A3B8AE] space-y-1">
                <p className="font-medium text-[#14201B] dark:text-[#EDF3F0]">
                  {lastMigrationResult.success
                    ? `Migração verificada: ${lastMigrationResult.migratedCount} registo(s)`
                    : `Migração incompleta (${lastMigrationResult.migratedCount} confirmados)`}
                </p>
                {lastMigrationResult.skippedCount > 0 && (
                  <p>{lastMigrationResult.skippedCount} registo(s) inválidos ou órfãos ignorados com segurança.</p>
                )}
                {lastMigrationResult.resumable && (
                  <p>Os registos não confirmados mantêm-se locais e podem ser retomados em segurança.</p>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="inline-flex items-center gap-1 p-1 bg-[#EFF3F1] dark:bg-[#192621] rounded-xl">
              <button
                type="button"
                onClick={() => setAuthTab('login')}
                className={`px-4 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                  authTab === 'login'
                    ? 'bg-white dark:bg-[#24372E] shadow-sm text-[#14201B] dark:text-[#EDF3F0]'
                    : 'text-[#55675F] dark:text-[#92A79D]'
                }`}
              >
                Iniciar Sessão
              </button>
              <button
                type="button"
                onClick={() => setAuthTab('register')}
                className={`px-4 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                  authTab === 'register'
                    ? 'bg-white dark:bg-[#24372E] shadow-sm text-[#14201B] dark:text-[#EDF3F0]'
                    : 'text-[#55675F] dark:text-[#92A79D]'
                }`}
              >
                Criar Conta
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-3">
              {authTab === 'register' && (
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Nome"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm"
                />
              )}
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm"
              />
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Palavra-passe (mín. 8 caracteres)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm"
              />
              <button
                type="submit"
                disabled={authBusy}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#2D6A4F] disabled:opacity-50 rounded-xl cursor-pointer"
              >
                {authBusy
                  ? 'A processar...'
                  : authTab === 'login'
                    ? 'Entrar'
                    : 'Registar Conta'}
              </button>
            </form>
          </div>
        )}
      </section>
    </div>
  );
};
