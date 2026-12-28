import React from 'react';
import { CheckCircle2, Download, Share } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { useApp } from '@/contexts/AppContext';

interface PWAInstallButtonProps {
  compact?: boolean;
  /** Shows a subtle installed status line (useful inside Settings). */
  showInstalledStatus?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  showInstalledStatus = false,
}) => {
  const { isInstallable, isInstalled, justInstalled, isIOS, install, openIOSGuide } =
    usePWAInstall();
  const { notify } = useApp();

  const handleInstallClick = async () => {
    const outcome = await install();
    if (outcome === 'accepted') {
      notify('Smart List instalado com sucesso!', 'success');
    }
  };

  if (isInstalled) {
    if (!showInstalledStatus && !justInstalled) return null;
    return (
      <div className="inline-flex items-center gap-2 text-xs font-medium text-[#15803D] dark:text-[#4ADE80]">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <span>
          {justInstalled ? 'Smart List instalado com sucesso!' : 'Aplicação instalada'}
        </span>
      </div>
    );
  }

  // Android / Desktop native Chromium installation flow
  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void handleInstallClick()}
        className={`flex items-center justify-center gap-2 rounded-xl bg-[#123C32] hover:bg-[#1B4D40] text-white font-medium transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'px-3.5 py-2 text-xs min-h-[38px]' : 'w-full px-4 py-2.5 text-sm min-h-[42px]'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Instalar Smart List</span>
      </button>
    );
  }

  // iOS / iPadOS Safari guided flow (beforeinstallprompt is not supported by WebKit)
  if (isIOS) {
    return (
      <button
        type="button"
        onClick={openIOSGuide}
        className={`flex items-center justify-center gap-2 rounded-xl border border-[#CED8D3] dark:border-[#2A3F35] text-[#123C32] dark:text-[#B4D3C4] hover:bg-[#ECF3F0] dark:hover:bg-[#1B2C25] font-medium transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'px-3.5 py-2 text-xs min-h-[38px]' : 'w-full px-4 py-2.5 text-sm min-h-[42px]'
        }`}
      >
        <Share className="w-4 h-4 shrink-0" />
        <span>Instalar no iOS</span>
      </button>
    );
  }

  return null;
};
