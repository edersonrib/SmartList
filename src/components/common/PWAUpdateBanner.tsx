import React from 'react';
import { CheckCircle2, RefreshCw, X } from 'lucide-react';
import { usePWA } from '@/contexts/PWAContext';

/**
 * Controlled Service Worker update notification.
 * Never interrupts active shopping sessions automatically — waits for user confirmation.
 */
export const PWAUpdateBanner: React.FC = () => {
  const { needRefresh, offlineReady, applyUpdate, dismissUpdate, dismissOfflineReady } = usePWA();

  if (needRefresh) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-20 lg:bottom-5 right-4 left-4 sm:left-auto z-50 sm:max-w-sm p-4 rounded-2xl bg-[#123C32] text-[#F7F9F7] shadow-xl border border-[#1E5648] space-y-3"
      >
        <div className="flex items-start gap-3">
          <RefreshCw className="w-5 h-5 text-[#95D5B2] shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Nova versão disponível</p>
            <p className="mt-0.5 text-xs text-[#D1E5DB] leading-relaxed">
              Atualize quando for conveniente para aplicar as melhorias mais recentes sem perder os seus dados locais.
            </p>
          </div>
          <button
            type="button"
            onClick={dismissUpdate}
            aria-label="Fechar aviso de atualização"
            className="p-1 rounded-lg text-[#B4D3C4] hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={dismissUpdate}
            className="px-3 py-1.5 min-h-[36px] text-xs font-medium text-[#D1E5DB] hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
          >
            Mais tarde
          </button>
          <button
            type="button"
            onClick={() => void applyUpdate()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[36px] text-xs font-semibold bg-[#95D5B2] text-[#0E231A] hover:bg-[#B7E4C7] rounded-xl transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Atualizar agora</span>
          </button>
        </div>
      </div>
    );
  }

  if (offlineReady) {
    return (
      <div
        role="status"
        className="fixed bottom-20 lg:bottom-5 right-4 left-4 sm:left-auto z-50 sm:max-w-xs flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#DCE5E0] dark:border-[#243931] shadow-lg text-xs font-medium text-[#14201B] dark:text-[#EDF3F0]"
      >
        <CheckCircle2 className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
        <span className="flex-1">Pronto para funcionar offline.</span>
        <button
          type="button"
          onClick={dismissOfflineReady}
          aria-label="Fechar"
          className="p-0.5 rounded text-[#697A72] hover:text-[#14201B] dark:hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return null;
};
