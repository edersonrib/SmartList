import React from 'react';
import { formatCurrency } from '@/utils/format';
import type { CurrencyCode } from '@/types';

interface OverviewMetricsProps {
  activeListsCount: number;
  totalEstimated: number;
  monthlySpend: number;
  trackedProductsCount: number;
  currency: CurrencyCode;
}

export const OverviewMetrics: React.FC<OverviewMetricsProps> = ({
  activeListsCount,
  totalEstimated,
  monthlySpend,
  trackedProductsCount,
  currency,
}) => {
  const stats = [
    {
      label: 'Listas ativas',
      value: String(activeListsCount),
      hint: 'Disponíveis offline',
    },
    {
      label: 'Planeado em listas',
      value: formatCurrency(totalEstimated, currency),
      hint: 'Soma dos artigos ativos',
    },
    {
      label: 'Gasto (últimos 30 dias)',
      value: formatCurrency(monthlySpend, currency),
      hint: 'Compras concluídas',
    },
    {
      label: 'Produtos monitorizados',
      value: String(trackedProductsCount),
      hint: 'Com histórico de preços',
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      {stats.map((stat) => (
        <div
          key={stat.label}
          className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C]"
        >
          <p className="text-xs font-medium text-[#586A62] dark:text-[#98ADA3]">{stat.label}</p>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-semibold tracking-tight text-[#14201B] dark:text-[#EDF3F0] tabular-nums">
            {stat.value}
          </p>
          <p className="mt-1 text-xs text-[#6E7F77] dark:text-[#82978D]">{stat.hint}</p>
        </div>
      ))}
    </div>
  );
};
