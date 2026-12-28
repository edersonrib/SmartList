import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useApp } from '@/contexts/AppContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useApp();

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-20 lg:bottom-6 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'error'
              ? AlertCircle
              : Info;
        const toneClass =
          toast.type === 'success'
            ? 'text-[#15803D] dark:text-[#4ADE80]'
            : toast.type === 'error'
              ? 'text-[#B91C1C] dark:text-[#F87171]'
              : 'text-[#1B4332] dark:text-[#82B59D]';

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-xl bg-white dark:bg-[#17231E] border border-[#DCE3DF] dark:border-[#293D34] shadow-lg animate-enter"
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${toneClass}`} />
            <p className="text-sm text-[#14201B] dark:text-[#EDF3F0] flex-1 leading-snug">
              {toast.text}
            </p>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Fechar notificação"
              className="text-[#697A72] hover:text-[#14201B] dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
