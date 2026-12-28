import React from 'react';
import { History, Plus, WifiOff } from 'lucide-react';
import { useApp } from '@/contexts/AppContext';
import { NAV_ITEMS } from './Sidebar';

interface TopBarProps {
  onQuickCreateList: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ onQuickCreateList }) => {
  const { route, setRoute, isOnline, isGuestMode, selectedListId } = useApp();
  const current = NAV_ITEMS.find((i) => i.id === route);

  const pageTitle =
    route === 'lists' && selectedListId
      ? 'Detalhe da Lista'
      : current?.label ?? 'Smart List';

  return (
    <header className="sticky top-0 z-30 min-h-[56px] pt-safe bg-white/90 dark:bg-[#111A16]/90 backdrop-blur-md border-b border-[#E2E8E5] dark:border-[#1E2E27] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <span className="lg:hidden font-display text-base font-bold tracking-tight text-[#1B4332] dark:text-[#95D5B2] whitespace-nowrap shrink-0">
          Smart List
        </span>
        <span className="lg:hidden text-[#C5D0CA] dark:text-[#2A3F35]" aria-hidden="true">/</span>
        <h1 className="text-[15px] sm:text-base font-semibold text-[#14201B] dark:text-[#EDF3F0] truncate">
          {pageTitle}
        </h1>
        {!isOnline && (
          <span className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-[#B45309] dark:text-[#FBBF24] whitespace-nowrap shrink-0">
            <WifiOff className="w-3.5 h-3.5" />
            <span>Offline</span>
          </span>
        )}
        {isGuestMode && (
          <span className="hidden md:inline text-xs text-[#697A72] dark:text-[#8DA298] whitespace-nowrap shrink-0">
            · Modo Convidado
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setRoute('history')}
          aria-label="Ver histórico de compras"
          className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#50615A] dark:text-[#98ADA3] hover:bg-[#F0F4F2] dark:hover:bg-[#1A2B24] transition-colors cursor-pointer"
        >
          <History className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onQuickCreateList}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs sm:text-sm font-medium text-white bg-[#1B4332] hover:bg-[#2D6A4F] rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Nova Lista</span>
        </button>
      </div>
    </header>
  );
};
