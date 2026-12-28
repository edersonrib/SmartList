import React from 'react';
import { NAV_ITEMS } from './Sidebar';
import { useApp } from '@/contexts/AppContext';
import type { NavRoute } from '@/types';

const MOBILE_PRIMARY_ROUTES: NavRoute[] = ['dashboard', 'lists', 'prices', 'favorites', 'settings'];

export const MobileNav: React.FC = () => {
  const { route, setRoute, setSelectedListId } = useApp();

  const items = MOBILE_PRIMARY_ROUTES.map((id) => NAV_ITEMS.find((n) => n.id === id)!).filter(
    Boolean,
  );

  return (
    <nav
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#111A16]/95 backdrop-blur-md border-t border-[#E2E8E5] dark:border-[#1E2E27] pb-safe"
      aria-label="Navegação móvel"
    >
      <div className="grid grid-cols-5 h-[60px] items-center">
        {items.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id !== 'lists') setSelectedListId(null);
                setRoute(item.id);
              }}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center h-full min-h-[44px] gap-1 transition-colors cursor-pointer ${
                active
                  ? 'text-[#1B4332] dark:text-[#95D5B2]'
                  : 'text-[#62736C] dark:text-[#8CA197]'
              }`}
            >
              <Icon className="w-[20px] h-[20px]" />
              <span className="text-[10px] font-medium tracking-tight leading-none whitespace-nowrap">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
