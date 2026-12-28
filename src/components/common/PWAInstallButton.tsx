import React, { useState } from 'react';
import { Download, Share } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { Modal } from './Modal';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`flex items-center justify-center gap-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white font-medium transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'px-3 py-2 text-xs min-h-[38px]' : 'w-full px-4 py-2.5 text-sm min-h-[42px]'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Instalar App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`flex items-center justify-center gap-2 rounded-xl border border-[#CED8D3] dark:border-[#2A3F35] text-[#1B4332] dark:text-[#B4D3C4] hover:bg-[#ECF3F0] dark:hover:bg-[#1B2C25] font-medium transition-colors cursor-pointer whitespace-nowrap ${
            compact ? 'px-3 py-2 text-xs min-h-[38px]' : 'w-full px-4 py-2.5 text-sm min-h-[42px]'
          }`}
        >
          <Share className="w-4 h-4 shrink-0" />
          <span>Instalar no iOS</span>
        </button>

        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Instalar no iPhone ou iPad"
          description="Adicione o Smart List ao ecrã inicial para acesso rápido e offline."
        >
          <ol className="space-y-3 text-sm text-[#394A42] dark:text-[#C4D5CD]">
            <li>1. Toque no botão <strong>Partilhar</strong> na barra do Safari.</li>
            <li>2. Desloque para baixo e escolha <strong>Adicionar ao ecrã inicial</strong>.</li>
            <li>3. Confirme tocando em <strong>Adicionar</strong>.</li>
          </ol>
          <button
            type="button"
            onClick={() => setShowIOSGuide(false)}
            className="mt-6 w-full py-2.5 rounded-xl bg-[#1B4332] text-white text-sm font-medium cursor-pointer hover:bg-[#2D6A4F]"
          >
            Entendido
          </button>
        </Modal>
      </>
    );
  }

  return null;
};
