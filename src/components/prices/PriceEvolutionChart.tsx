import React, { useMemo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrency, formatDate, formatShortDate } from '@/utils/format';
import { getCurrencySymbol } from '@/utils/normalize';
import type { CurrencyCode, ProductPriceHistory } from '@/types';

interface PriceEvolutionChartProps {
  observations: ProductPriceHistory[];
  currency: CurrencyCode;
  averagePrice: number;
}

interface ChartPoint {
  id: string;
  dateLabel: string;
  fullDate: string;
  price: number;
  store: string;
  isPromo: boolean;
}

export const PriceEvolutionChart: React.FC<PriceEvolutionChartProps> = ({
  observations,
  currency,
  averagePrice,
}) => {
  const data = useMemo<ChartPoint[]>(() => {
    return [...observations]
      .sort((a, b) => new Date(a.purchase_date).getTime() - new Date(b.purchase_date).getTime())
      .map((obs) => ({
        id: obs.id,
        dateLabel: formatShortDate(obs.purchase_date),
        fullDate: formatDate(obs.purchase_date),
        price: obs.unit_price,
        store: obs.store_name,
        isPromo: obs.is_promotional,
      }));
  }, [observations]);

  if (data.length === 0) {
    return (
      <div className="h-[260px] flex items-center justify-center text-sm text-[#697A72] dark:text-[#8DA298]">
        Sem registos de preço no intervalo selecionado.
      </div>
    );
  }

  const prices = data.map((d) => d.price);
  const minVal = Math.min(...prices, averagePrice);
  const maxVal = Math.max(...prices, averagePrice);
  const pad = Math.max(0.15, (maxVal - minVal) * 0.18);

  const symbol = getCurrencySymbol(currency);

  return (
    <div className="w-full h-[280px] sm:h-[320px]">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 12, right: 16, left: 4, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(88,106,98,0.16)" vertical={false} />
          <XAxis
            dataKey="dateLabel"
            tick={{ fontSize: 12, fill: '#697A72' }}
            tickLine={false}
            axisLine={{ stroke: 'rgba(88,106,98,0.2)' }}
          />
          <YAxis
            domain={[Math.max(0, minVal - pad), maxVal + pad]}
            tickFormatter={(v: number) => `${v.toFixed(2)}${symbol}`}
            tick={{ fontSize: 12, fill: '#697A72' }}
            tickLine={false}
            axisLine={false}
            width={62}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const point = payload[0].payload as ChartPoint;
              return (
                <div className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#17231E] border border-[#DCE3DF] dark:border-[#2A3F35] shadow-lg text-xs space-y-1">
                  <p className="font-semibold text-[#14201B] dark:text-[#EDF3F0] tabular-nums">
                    {formatCurrency(point.price, currency)}
                    {point.isPromo ? ' (Promoção)' : ''}
                  </p>
                  <p className="text-[#586A62] dark:text-[#98ADA3]">
                    {point.store} · {point.fullDate}
                  </p>
                </div>
              );
            }}
          />
          <ReferenceLine
            y={averagePrice}
            stroke="#529376"
            strokeDasharray="4 4"
            label={{
              value: `Média ${formatCurrency(averagePrice, currency)}`,
              position: 'insideTopRight',
              fill: '#2D6A4F',
              fontSize: 11,
            }}
          />
          <Line
            type="monotone"
            dataKey="price"
            stroke="#1B4332"
            strokeWidth={2.5}
            dot={{ r: 4.5, fill: '#FFFFFF', stroke: '#1B4332', strokeWidth: 2 }}
            activeDot={{ r: 6.5, fill: '#2D6A4F', stroke: '#FFFFFF', strokeWidth: 2 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};
