import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { PriceTrend } from '@/types';
import { formatPercentage } from '@/utils/format';

interface PriceVariationTextProps {
  trend: PriceTrend;
  percentageDiff: number | null;
  showLabel?: boolean;
}

/**
 * Displays price variation using clean unboxed typography with icon + color + text
 * (no static pill capsules, never color alone).
 */
export const PriceVariationText: React.FC<PriceVariationTextProps> = ({
  trend,
  percentageDiff,
  showLabel = false,
}) => {
  if (trend === 'initial') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#697A72] dark:text-[#8DA298] whitespace-nowrap">
        <Minus className="w-3.5 h-3.5" />
        <span>1.º registo</span>
      </span>
    );
  }

  if (trend === 'down') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D] dark:text-[#4ADE80] tabular-nums whitespace-nowrap">
        <ArrowDownRight className="w-3.5 h-3.5" />
        <span>{formatPercentage(percentageDiff)}</span>
        {showLabel && <span className="font-normal">desceu</span>}
      </span>
    );
  }

  if (trend === 'up') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B91C1C] dark:text-[#F87171] tabular-nums whitespace-nowrap">
        <ArrowUpRight className="w-3.5 h-3.5" />
        <span>{formatPercentage(percentageDiff)}</span>
        {showLabel && <span className="font-normal">subiu</span>}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#586A62] dark:text-[#98ADA3] tabular-nums whitespace-nowrap">
      <Minus className="w-3.5 h-3.5" />
      <span>0,0%</span>
      {showLabel && <span className="font-normal">estável</span>}
    </span>
  );
};
