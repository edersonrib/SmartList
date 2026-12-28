import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  primaryAction?: {
    label: string;
    onClick: () => void;
  };
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  primaryAction,
  secondaryAction,
}) => {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C] rounded-2xl">
      <div className="w-12 h-12 rounded-2xl bg-[#ECF3F0] dark:bg-[#1B2C25] text-[#1B4332] dark:text-[#82B59D] flex items-center justify-center mb-4">
        <Icon className="w-6 h-6" strokeWidth={1.75} />
      </div>
      <h3 className="text-base font-semibold text-[#14201B] dark:text-[#EDF3F0]">{title}</h3>
      <p className="mt-1.5 text-sm text-[#586A62] dark:text-[#98ADA3] max-w-md leading-relaxed">
        {description}
      </p>
      {(primaryAction || secondaryAction) && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {primaryAction && (
            <button
              type="button"
              onClick={primaryAction.onClick}
              className="px-4 py-2.5 min-h-[42px] text-sm font-medium text-white bg-[#1B4332] hover:bg-[#2D6A4F] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              {primaryAction.label}
            </button>
          )}
          {secondaryAction && (
            <button
              type="button"
              onClick={secondaryAction.onClick}
              className="px-4 py-2.5 min-h-[42px] text-sm font-medium text-[#1B4332] dark:text-[#B4D3C4] bg-[#F0F4F2] dark:bg-[#1C2A24] hover:bg-[#E2EBE6] dark:hover:bg-[#24372E] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              {secondaryAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
