import React from 'react';
import { WifiOff } from 'lucide-react';
import { useApp } from '@/contexts/AppContext';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { MobileNav } from './MobileNav';
import { ToastContainer } from '@/components/common/ToastContainer';
import { PWAUpdateBanner } from '@/components/common/PWAUpdateBanner';
import { IOSInstallModal } from '@/components/common/IOSInstallModal';

interface AppShellProps {
  children: React.ReactNode;
  onQuickCreateList: () => void;
}

export const AppShell: React.FC<AppShellProps> = ({ children, onQuickCreateList }) => {
  const { isOnline } = useApp();

  return (
    <div className="min-h-screen flex bg-[#F7F9F7] dark:bg-[#0D1411] text-[#14201B] dark:text-[#EDF3F0]">
      <Sidebar />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar onQuickCreateList={onQuickCreateList} />

        {!isOnline && (
          <div
            className="sm:hidden flex items-center justify-center gap-2 px-4 py-1.5 bg-[#FEF3C7] dark:bg-[#422006]/70 text-[#92400E] dark:text-[#FDE68A] text-xs font-medium"
            role="status"
          >
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Modo offline — alterações guardadas localmente</span>
          </div>
        )}

        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      <MobileNav />
      <PWAUpdateBanner />
      <IOSInstallModal />
      <ToastContainer />
    </div>
  );
};
