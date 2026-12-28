import React from 'react';
import { ChevronRight } from 'lucide-react';
import { formatCurrency } from '@/utils/format';
import { PriceVariationText } from '@/components/common/PriceVariationText';
import type { ProductPriceSummary } from '@/types';

interface RecentPriceMoversProps {
  summaries: ProductPriceSummary[];
  onOpenProduct: (productId: string) => void;
  onViewAll: () => void;
}

export const RecentPriceMovers: React.FC<RecentPriceMoversProps> = ({
  summaries,
  onOpenProduct,
  onViewAll,
}) => {
  const increases = summaries
    .filter((s) => s.trend === 'up' && s.percentageDiff !== null)
    .sort((a, b) => (b.percentageDiff ?? 0) - (a.percentageDiff ?? 0))
    .slice(0, 3);

  const decreases = summaries
    .filter((s) => s.trend === 'down' && s.percentageDiff !== null)
    .sort((a, b) => (a.percentageDiff ?? 0) - (b.percentageDiff ?? 0))
    .slice(0, 3);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Biggest Decreases */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C]">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-semibold text-[#14201B] dark:text-[#EDF3F0]">
            Maiores descidas de preço
          </h3>
          <button
            type="button"
            onClick={onViewAll}
            className="text-xs font-medium text-[#1B4332] dark:text-[#95D5B2] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
          >
            Ver tudo
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {decreases.length === 0 ? (
          <p className="text-sm text-[#697A72] dark:text-[#8DA298] py-4">
            Ainda sem descidas registadas. Conclua compras ou adicione observações para comparar.
          </p>
        ) : (
          <div className="divide-y divide-[#EDF1EE] dark:divide-[#1E2E27]">
            {decreases.map((item) => (
              <button
                key={item.product.id}
                type="button"
                onClick={() => onOpenProduct(item.product.id)}
                className="w-full py-3 flex items-center justify-between gap-3 text-left hover:opacity-80 transition-opacity cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{item.product.name}</p>
                  <p className="text-xs text-[#5E7068] dark:text-[#91A69C] truncate">
                    {item.latestObservation?.store_name} · Antes{' '}
                    {item.previousPrice !== null
                      ? formatCurrency(item.previousPrice, item.currency)
                      : '—'}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-sm font-semibold tabular-nums">
                    {formatCurrency(item.currentPrice, item.currency)}
                  </p>
                  <PriceVariationText trend={item.trend} percentageDiff={item.percentageDiff} />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Biggest Increases */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C]">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-semibold text-[#14201B] dark:text-[#EDF3F0]">
            Maiores subidas de preço
          </h3>
          <button
            type="button"
            onClick={onViewAll}
            className="text-xs font-medium text-[#1B4332] dark:text-[#95D5B2] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
          >
            Ver tudo
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {increases.length === 0 ? (
          <p className="text-sm text-[#697A72] dark:text-[#8DA298] py-4">
            Ainda sem subidas registadas entre compras comparáveis.
          </p>
        ) : (
          <div className="divide-y divide-[#EDF1EE] dark:divide-[#1E2E27]">
            {increases.map((item) => (
              <button
                key={item.product.id}
                type="button"
                onClick={() => onOpenProduct(item.product.id)}
                className="w-full py-3 flex items-center justify-between gap-3 text-left hover:opacity-80 transition-opacity cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{item.product.name}</p>
                  <p className="text-xs text-[#5E7068] dark:text-[#91A69C] truncate">
                    {item.latestObservation?.store_name} · Antes{' '}
                    {item.previousPrice !== null
                      ? formatCurrency(item.previousPrice, item.currency)
                      : '—'}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-sm font-semibold tabular-nums">
                    {formatCurrency(item.currentPrice, item.currency)}
                  </p>
                  <PriceVariationText trend={item.trend} percentageDiff={item.percentageDiff} />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
