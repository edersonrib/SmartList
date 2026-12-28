import React from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { formatCurrency, formatDate } from '@/utils/format';
import type { CurrencyCode, SupermarketComparisonRow } from '@/types';

interface SupermarketCompareTableProps {
  rows: SupermarketComparisonRow[];
  currency: CurrencyCode;
  groupLabel: string;
  excludedZeroCount?: number;
}

export const SupermarketCompareTable: React.FC<SupermarketCompareTableProps> = ({
  rows,
  currency,
  groupLabel,
  excludedZeroCount = 0,
}) => {
  if (rows.length === 0 && excludedZeroCount === 0) return null;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">
          Comparação equivalente:{' '}
          <strong className="font-medium text-[#14201B] dark:text-[#EDF3F0]">{groupLabel}</strong>
        </p>
        {rows.length === 1 && (
          <p className="text-xs text-[#697A72] dark:text-[#8DA298]">
            Apenas 1 loja registada neste formato
          </p>
        )}
      </div>

      {rows.length > 0 && (
        <div className="overflow-x-auto bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C] rounded-2xl">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E7ECE9] dark:border-[#21312A] text-xs font-medium text-[#586A62] dark:text-[#98ADA3]">
                <th className="px-4 py-3">Supermercado</th>
                <th className="px-4 py-3 text-right">Último preço</th>
                <th className="px-4 py-3 text-right">Preço normalizado</th>
                <th className="px-4 py-3 text-right hidden sm:table-cell">Média</th>
                <th className="px-4 py-3 text-right hidden md:table-cell">Registos</th>
                <th className="px-4 py-3 text-right">Data</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1EE] dark:divide-[#1E2E27] text-sm">
              {rows.map((row) => (
                <tr
                  key={row.storeName}
                  className="hover:bg-[#F8FAF9] dark:hover:bg-[#182520] transition-colors"
                >
                  <td className="px-4 py-3 font-medium">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{row.storeName}</span>
                      {row.isCheapest && (
                        <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#15803D] dark:text-[#4ADE80]">
                          <ArrowDownRight className="w-3.5 h-3.5" />
                          <span>Mais barato</span>
                        </span>
                      )}
                      {row.isMostExpensive && (
                        <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]">
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          <span>Mais caro</span>
                        </span>
                      )}
                      {row.hasPromo && (
                        <span className="text-xs text-[#586A62] dark:text-[#98ADA3]">· Promoção</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                    {formatCurrency(row.latestPrice, row.currency || currency)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#50615A] dark:text-[#A3B8AE]">
                    {row.normalizedPrice
                      ? `${formatCurrency(row.normalizedPrice.value, row.currency || currency)}/${row.normalizedPrice.baseUnit}`
                      : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#50615A] dark:text-[#A3B8AE] hidden sm:table-cell">
                    {formatCurrency(row.averagePrice, row.currency || currency)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-[#50615A] dark:text-[#A3B8AE] hidden md:table-cell">
                    {row.observationCount}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-[#697A72] dark:text-[#8DA298] whitespace-nowrap">
                    {formatDate(row.lastPurchaseDate)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {excludedZeroCount > 0 && (
        <p className="text-xs text-[#697A72] dark:text-[#8DA298]">
          {excludedZeroCount} registo(s) com preço igual a zero ou inválido foram excluídos desta comparação.
        </p>
      )}
    </div>
  );
};
