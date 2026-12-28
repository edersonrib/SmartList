import React from 'react';
import { CheckCircle2, Compass, PlusSquare, Share } from 'lucide-react';
import { usePWA } from '@/contexts/PWAContext';
import { Modal } from './Modal';

export const IOSInstallModal: React.FC = () => {
  const { showIOSGuide, closeIOSGuide } = usePWA();

  const steps = [
    {
      icon: Compass,
      title: '1. Abra o Smart List no Safari',
      detail: 'Certifique-se de que está a aceder através do navegador Safari no seu iPhone ou iPad.',
    },
    {
      icon: Share,
      title: '2. Toque no botão Partilhar',
      detail: 'Na barra de ferramentas do Safari (inferior no iPhone, superior no iPad), toque no ícone de partilha.',
    },
    {
      icon: PlusSquare,
      title: '3. Selecione "Adicionar ao ecrã principal"',
      detail: 'Desloque as opções para baixo e toque em "Adicionar ao ecrã principal".',
    },
    {
      icon: CheckCircle2,
      title: '4. Confirme tocando em "Adicionar"',
      detail: 'O Smart List ficará instalado com ícone próprio e abrirá em ecrã dedicado.',
    },
  ];

  return (
    <Modal
      open={showIOSGuide}
      onClose={closeIOSGuide}
      title="Instalar no iPhone ou iPad"
      description="No Safari (iOS/iPadOS), a instalação é feita diretamente através do menu Partilhar."
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        <ol className="space-y-3">
          {steps.map(({ icon: Icon, title, detail }) => (
            <li
              key={title}
              className="flex items-start gap-3 p-3 rounded-xl bg-[#F4F7F5] dark:bg-[#192621]"
            >
              <div className="w-8 h-8 rounded-lg bg-[#123C32] text-[#D8F3DC] flex items-center justify-center shrink-0 mt-0.5">
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#14201B] dark:text-[#EDF3F0]">
                  {title}
                </p>
                <p className="mt-0.5 text-xs text-[#55675F] dark:text-[#98ADA3] leading-relaxed">
                  {detail}
                </p>
              </div>
            </li>
          ))}
        </ol>

        <button
          type="button"
          onClick={closeIOSGuide}
          className="w-full py-2.5 min-h-[42px] rounded-xl bg-[#123C32] hover:bg-[#1B4D40] text-white text-sm font-medium transition-colors cursor-pointer"
        >
          Entendido
        </button>
      </div>
    </Modal>
  );
};
