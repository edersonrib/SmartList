import React from 'react';
import { CheckCircle2, Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { useApp } from '@/contexts/AppContext';

/**
 * Reusable in-app PWA installation invitation card.
 * Automatically respects standalone installed mode and persisted user dismissal.
 */
export const PWAInstallBanner: React.FC = () => {
  const {
    isInstallable,
    isInstalled,
    justInstalled,
    isIOS,
    isInviteDismissed,
    install,
    dismissInvite,
    openIOSGuide,
  } = usePWAInstall();
  const { notify } = useApp();

  if (justInstalled) {
    return (
      <div
        role="status"
        className="flex items-center gap-3 p-4 rounded-2xl bg-[#ECF3F0] dark:bg-[#162922] border border-[#CFE0D7] dark:border-[#244236] text-sm font-medium text-[#123C32] dark:text-[#B7E4C7]"
      >
        <CheckCircle2 className="w-5 h-5 shrink-0 text-[#15803D] dark:text-[#4ADE80]" />
        <span>Smart List instalado com sucesso!</span>
      </div>
    );
  }

  if (isInstalled || isInviteDismissed) return null;
  if (!isInstallable && !isIOS) return null;

  const handlePrimaryAction = async () => {
    if (isIOS) {
      openIOSGuide();
      return;
    }
    const outcome = await install();
    if (outcome === 'accepted') {
      notify('Smart List instalado com sucesso!', 'success');
    }
  };

  return (
    <section
      aria-label="Instalar Smart List"
      className="relative p-5 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#D4E0DA] dark:border-[#233A31] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
    >
      <div className="flex items-start gap-3.5 min-w-0 pr-6 sm:pr-0">
        <div className="w-11 h-11 rounded-xl bg-[#123C32] flex items-center justify-center shrink-0">
          {isIOS ? (
            <Share className="w-5 h-5 text-[#95D5B2]" />
          ) : (
            <Download className="w-5 h-5 text-[#95D5B2]" />
          )}
        </div>
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-semibold text-[#14201B] dark:text-[#EDF3F0]">
            Instala o Smart List
          </h3>
          <p className="mt-0.5 text-xs sm:text-sm text-[#586A62] dark:text-[#98ADA3] leading-relaxed">
            Tem as tuas listas de compras sempre à mão. Instala a aplicação para um acesso mais rápido e uma experiência dedicada.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 sm:pl-2">
        <button
          type="button"
          onClick={dismissInvite}
          className="px-3.5 py-2 min-h-[40px] text-xs sm:text-sm font-medium text-[#50615A] dark:text-[#98ADA3] hover:bg-[#F0F4F2] dark:hover:bg-[#1C2A24] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
        >
          Mais tarde
        </button>
        <button
          type="button"
          onClick={() => void handlePrimaryAction()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] text-xs sm:text-sm font-medium text-white bg-[#123C32] hover:bg-[#1B4D40] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
        >
          {isIOS ? <Share className="w-4 h-4 shrink-0" /> : <Download className="w-4 h-4 shrink-0" />}
          <span>Instalar agora</span>
        </button>
      </div>

      <button
        type="button"
        onClick={dismissInvite}
        aria-label="Fechar convite de instalação"
        className="sm:hidden absolute top-3 right-3 p-1.5 rounded-lg text-[#697A72] hover:bg-[#F0F4F2] dark:hover:bg-[#1C2A24] cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </section>
  );
};
