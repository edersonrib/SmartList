import React from 'react';
import {
  Cloud,
  CloudOff,
  Heart,
  History,
  LayoutDashboard,
  RefreshCw,
  Settings,
  ShoppingBasket,
  TrendingUp,
  Wifi,
  WifiOff,
  UserCheck,
  UserRound,
} from 'lucide-react';
import { useApp } from '@/contexts/AppContext';
import { PWAInstallButton } from '@/components/common/PWAInstallButton';
import type { NavRoute } from '@/types';

export const NAV_ITEMS: { id: NavRoute; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Painel', shortLabel: 'Painel', icon: LayoutDashboard },
  { id: 'lists', label: 'Listas de Compras', shortLabel: 'Listas', icon: ShoppingBasket },
  { id: 'prices', label: 'Histórico de Preços', shortLabel: 'Preços', icon: TrendingUp },
  { id: 'favorites', label: 'Favoritos', shortLabel: 'Favoritos', icon: Heart },
  { id: 'history', label: 'Histórico', shortLabel: 'Histórico', icon: History },
  { id: 'settings', label: 'Definições', shortLabel: 'Definições', icon: Settings },
];

export const Sidebar: React.FC = () => {
  const {
    route,
    setRoute,
    setSelectedListId,
    isOnline,
    isGuestMode,
    user,
    isSupabaseReady,
    isSyncing,
    pendingSyncCount,
    failedSyncCount,
    triggerSync,
    notify,
  } = useApp();

  const handleNav = (id: NavRoute) => {
    if (id !== 'lists') setSelectedListId(null);
    setRoute(id);
  };

  const handleManualSync = async () => {
    if (isGuestMode) {
      notify('Dados guardados localmente no Modo Convidado. Inicie sessão nas Definições para sincronizar.', 'info');
      return;
    }
    const res = await triggerSync();
    if (!res) return;
    if (res.status === 'synced') {
      notify('Sincronização concluída.', 'success');
    } else if (res.status === 'offline') {
      notify('Sem ligação à internet. Alterações em fila.', 'info');
    } else if (res.lastError) {
      notify(res.lastError, 'error');
    }
  };

  const syncLabel = isGuestMode
    ? 'Apenas local'
    : !isSupabaseReady
      ? 'Cloud não configurada'
      : isSyncing
        ? 'A sincronizar...'
        : failedSyncCount > 0
          ? `${failedSyncCount} erro(s) sync`
          : pendingSyncCount > 0
            ? `${pendingSyncCount} pendente(s)`
            : 'Sincronizado';

  return (
    <aside className="hidden lg:flex lg:flex-col lg:w-[260px] lg:shrink-0 h-screen sticky top-0 bg-white dark:bg-[#111A16] border-r border-[#E2E8E5] dark:border-[#1E2E27]">
      <div className="px-6 pt-6 pb-5 border-b border-[#EEF2EF] dark:border-[#1B2923]">
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="flex items-center gap-3 text-left cursor-pointer group"
        >
          <div className="w-9 h-9 rounded-xl bg-[#1B4332] flex items-center justify-center shrink-0">
            <ShoppingBasket className="w-5 h-5 text-[#D8F3DC]" strokeWidth={2} />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-[#14201B] dark:text-[#EDF3F0] whitespace-nowrap">
            Smart List
          </span>
        </button>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Navegação principal">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 min-h-[42px] rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#ECF3F0] dark:bg-[#1A2B24] text-[#1B4332] dark:text-[#B7E4C7]'
                  : 'text-[#50615A] dark:text-[#98ADA3] hover:bg-[#F4F7F5] dark:hover:bg-[#17231E] hover:text-[#14201B] dark:hover:text-[#EDF3F0]'
              }`}
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="px-4 py-4 border-t border-[#EEF2EF] dark:border-[#1B2923] space-y-3">
        <PWAInstallButton />

        <div className="space-y-2 text-xs text-[#55675F] dark:text-[#92A79D]">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              {isGuestMode ? (
                <UserRound className="w-3.5 h-3.5" />
              ) : (
                <UserCheck className="w-3.5 h-3.5 text-[#1B4332] dark:text-[#82B59D]" />
              )}
              <span className="truncate max-w-[160px]">
                {isGuestMode ? 'Modo Convidado' : user?.email}
              </span>
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              {isOnline ? (
                <Wifi className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80]" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FBBF24]" />
              )}
              <span>{isOnline ? 'Online' : 'Offline'}</span>
            </span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => void handleManualSync()}
              className="inline-flex items-center gap-1 hover:text-[#1B4332] dark:hover:text-[#D8F3DC] transition-colors cursor-pointer whitespace-nowrap"
              title="Estado de sincronização"
            >
              {isSyncing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : isGuestMode || !isSupabaseReady ? (
                <CloudOff className="w-3.5 h-3.5" />
              ) : (
                <Cloud className="w-3.5 h-3.5" />
              )}
              <span>{syncLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
