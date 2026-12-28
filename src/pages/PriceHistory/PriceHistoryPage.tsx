import React, { useMemo, useState } from 'react';
import { Plus, Search, TrendingUp } from 'lucide-react';
import { DATE_RANGE_OPTIONS } from '@/config/constants';
import { useApp } from '@/contexts/AppContext';
import { usePriceObservations, useProductPriceSummaries } from '@/hooks/useDatabase';
import { loadSampleShoppingData } from '@/services/database/seed';
import { buildSupermarketComparisonGroups } from '@/utils/priceCalculations';
import { formatCurrency, formatDate } from '@/utils/format';
import { normalizeProductName } from '@/utils/normalize';
import { PriceEvolutionChart } from '@/components/prices/PriceEvolutionChart';
import { SupermarketCompareTable } from '@/components/prices/SupermarketCompareTable';
import { RecordPriceModal } from '@/components/prices/RecordPriceModal';
import { PriceVariationText } from '@/components/common/PriceVariationText';
import { EmptyState } from '@/components/common/EmptyState';
import { RecentPriceMovers } from '@/components/dashboard/RecentPriceMovers';

export const PriceHistoryPage: React.FC = () => {
  const { selectedProductId, setSelectedProductId, currency, userId, notify } = useApp();
  const summaries = useProductPriceSummaries();
  const allObservations = usePriceObservations();

  const [searchQuery, setSearchQuery] = useState('');
  const [dateRange, setDateRange] = useState<'30d' | '90d' | '180d' | '365d' | 'all'>('all');
  const [showRecordModal, setShowRecordModal] = useState(false);

  const filteredSummaries = useMemo(() => {
    const q = normalizeProductName(searchQuery);
    if (!q) return summaries;
    return summaries.filter(
      (s) =>
        s.product.normalized_name.includes(q) ||
        normalizeProductName(s.product.brand).includes(q),
    );
  }, [summaries, searchQuery]);

  const activeSummary = useMemo(() => {
    if (selectedProductId) {
      const found = summaries.find((s) => s.product.id === selectedProductId);
      if (found) return found;
    }
    return filteredSummaries[0] ?? null;
  }, [selectedProductId, summaries, filteredSummaries]);

  const activeObservations = useMemo(() => {
    if (!activeSummary) return [];
    const rangeDef = DATE_RANGE_OPTIONS.find((r) => r.id === dateRange);
    const cutoff = rangeDef?.days ? Date.now() - rangeDef.days * 86400000 : 0;

    return allObservations.filter(
      (obs) =>
        obs.product_id === activeSummary.product.id &&
        new Date(obs.purchase_date).getTime() >= cutoff,
    );
  }, [activeSummary, allObservations, dateRange]);

  const productBrandById = useMemo(
    () => new Map(summaries.map((s) => [s.product.id, s.product.brand])),
    [summaries],
  );

  const comparisonGroups = useMemo(
    () => buildSupermarketComparisonGroups(activeObservations, { productBrandById }),
    [activeObservations, productBrandById],
  );

  const primaryGroup = comparisonGroups[0] ?? null;
  const chartObservations = useMemo(() => {
    const base = primaryGroup?.observations ?? activeObservations;
    return base.filter((o) => Number.isFinite(o.unit_price) && o.unit_price > 0);
  }, [primaryGroup, activeObservations]);
  const chartCurrency = primaryGroup?.currency ?? activeSummary?.currency ?? currency;
  const chartAvg = useMemo(() => {
    if (chartObservations.length === 0) return 0;
    return chartObservations.reduce((s, o) => s + o.unit_price, 0) / chartObservations.length;
  }, [chartObservations]);

  return (
    <div className="space-y-6 animate-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Histórico de Preços</h2>
          <p className="mt-1 text-sm text-[#586A62] dark:text-[#98ADA3]">
            Registos históricos introduzidos por si em compras ou observações manuais (não representa preços em tempo real dos supermercados).
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowRecordModal(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] text-sm font-medium text-white bg-[#1B4332] hover:bg-[#2D6A4F] rounded-xl cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Registar Preço</span>
        </button>
      </div>

      {summaries.length === 0 ? (
        <EmptyState
          icon={TrendingUp}
          title="Sem histórico de preços registado"
          description="Sempre que concluir uma compra ou registar uma observação manual, poderá visualizar a evolução de preços, variações percentuais e a comparação entre supermercados."
          primaryAction={{
            label: 'Registar Primeiro Preço',
            onClick: () => setShowRecordModal(true),
          }}
          secondaryAction={{
            label: 'Carregar Exemplos Locais',
            onClick: () => {
              void loadSampleShoppingData(userId).then((ok) => {
                if (ok) notify('Histórico de exemplo carregado localmente.', 'success');
              });
            },
          }}
        />
      ) : (
        <>
          {/* Movers summary */}
          <RecentPriceMovers
            summaries={summaries}
            onOpenProduct={(id) => setSelectedProductId(id)}
            onViewAll={() => {
              const first = summaries[0];
              if (first) setSelectedProductId(first.product.id);
            }}
          />

          {/* Search + Product picker + Detail analytics */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left column: searchable product list */}
            <div className="lg:col-span-4 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[#697A72] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Pesquisar produto ou marca..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-[#141E1A] border border-[#D8E0DC] dark:border-[#24362E] text-sm focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/35"
                />
              </div>

              <div className="bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C] rounded-2xl overflow-hidden divide-y divide-[#EDF1EE] dark:divide-[#1E2E27] max-h-[540px] overflow-y-auto">
                {filteredSummaries.length === 0 ? (
                  <p className="p-5 text-sm text-[#697A72] dark:text-[#8DA298] text-center">
                    Nenhum produto encontrado.
                  </p>
                ) : (
                  filteredSummaries.map((s) => {
                    const selected = activeSummary?.product.id === s.product.id;
                    return (
                      <button
                        key={s.product.id}
                        type="button"
                        onClick={() => setSelectedProductId(s.product.id)}
                        className={`w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#ECF3F0] dark:bg-[#1A2B24]'
                            : 'hover:bg-[#F7FAF8] dark:hover:bg-[#182520]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate text-[#14201B] dark:text-[#EDF3F0]">
                            {s.product.name}
                            {s.isProductArchived ? ' (arquivado)' : ''}
                          </p>
                          <p className="text-xs text-[#5E7068] dark:text-[#91A69C] truncate">
                            {s.product.brand ? `${s.product.brand} · ` : ''}
                            {s.lowestStore} mín. · {s.observationCount} reg.
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono text-sm font-semibold tabular-nums">
                            {formatCurrency(s.currentPrice, s.currency)}
                          </p>
                          <PriceVariationText trend={s.trend} percentageDiff={s.percentageDiff} />
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right column: evolution chart + KPIs + supermarket comparison */}
            <div className="lg:col-span-8 space-y-5">
              {activeSummary && (
                <>
                  <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C] space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-bold text-[#14201B] dark:text-[#EDF3F0]">
                          {activeSummary.product.name}
                          {activeSummary.isProductArchived && (
                            <span className="ml-2 text-xs font-normal text-[#697A72] dark:text-[#8DA298]">
                              Produto arquivado (histórico preservado)
                            </span>
                          )}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#586A62] dark:text-[#98ADA3]">
                          {activeSummary.product.brand ? `${activeSummary.product.brand} · ` : ''}
                          {activeSummary.product.default_unit}
                          {activeSummary.product.package_size && activeSummary.product.package_unit
                            ? ` (${activeSummary.product.package_size} ${activeSummary.product.package_unit})`
                            : ''}
                          {' · '}
                          {activeSummary.observationCount} observações ({activeSummary.comparableObservationCount} comparáveis)
                        </p>
                      </div>

                      <div className="inline-flex items-center gap-1 p-1 bg-[#EFF3F1] dark:bg-[#192621] rounded-xl self-start">
                        {DATE_RANGE_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setDateRange(opt.id)}
                            className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                              dateRange === opt.id
                                ? 'bg-white dark:bg-[#24372E] text-[#14201B] dark:text-[#EDF3F0] shadow-sm'
                                : 'text-[#55675F] dark:text-[#92A79D]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Product KPI summary grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                      <div className="p-3.5 rounded-xl bg-[#F5F8F6] dark:bg-[#192520]">
                        <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">Preço atual</p>
                        <p className="mt-1 font-mono text-base font-semibold tabular-nums">
                          {formatCurrency(activeSummary.currentPrice, activeSummary.currency)}
                        </p>
                        <div className="mt-0.5">
                          <PriceVariationText
                            trend={activeSummary.trend}
                            percentageDiff={activeSummary.percentageDiff}
                          />
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#F5F8F6] dark:bg-[#192520]">
                        <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">Anterior</p>
                        <p className="mt-1 font-mono text-base font-semibold tabular-nums">
                          {activeSummary.previousPrice !== null
                            ? formatCurrency(activeSummary.previousPrice, activeSummary.currency)
                            : '—'}
                        </p>
                        <p className="mt-0.5 text-xs text-[#697A72] dark:text-[#8DA298] tabular-nums">
                          {activeSummary.absoluteDiff !== null
                            ? `${activeSummary.absoluteDiff > 0 ? '+' : ''}${formatCurrency(activeSummary.absoluteDiff, activeSummary.currency)}`
                            : 'Sem comparação'}
                        </p>
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#F5F8F6] dark:bg-[#192520]">
                        <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">Mínimo histórico</p>
                        <p className="mt-1 font-mono text-base font-semibold text-[#15803D] dark:text-[#4ADE80] tabular-nums">
                          {formatCurrency(activeSummary.lowestPrice, activeSummary.currency)}
                        </p>
                        <p className="mt-0.5 text-xs text-[#697A72] dark:text-[#8DA298] truncate">
                          {activeSummary.lowestStore}
                        </p>
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#F5F8F6] dark:bg-[#192520]">
                        <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">Média / Máximo</p>
                        <p className="mt-1 font-mono text-base font-semibold tabular-nums">
                          {formatCurrency(activeSummary.averagePrice, activeSummary.currency)}
                        </p>
                        <p className="mt-0.5 text-xs text-[#697A72] dark:text-[#8DA298] truncate tabular-nums">
                          Máx. {formatCurrency(activeSummary.highestPrice, activeSummary.currency)} ({activeSummary.highestStore})
                        </p>
                      </div>
                    </div>

                    {activeSummary.hasIncomparableObservations &&
                      activeSummary.incomparableReasons.length > 0 && (
                        <div className="p-3.5 rounded-xl bg-[#F5F8F6] dark:bg-[#192520] text-xs text-[#50615A] dark:text-[#A3B8AE] space-y-1">
                          <p className="font-medium text-[#14201B] dark:text-[#EDF3F0]">
                            Nota de comparabilidade
                          </p>
                          {activeSummary.incomparableReasons.map((reason) => (
                            <p key={reason}>{reason}</p>
                          ))}
                        </div>
                      )}

                    {/* Interactive Line Chart */}
                    <PriceEvolutionChart
                      observations={chartObservations}
                      currency={chartCurrency}
                      averagePrice={chartAvg}
                    />
                  </div>

                  {/* Supermarket comparisons strictly grouped by product, brand, currency, unit & package size */}
                  {comparisonGroups.map((group) => (
                    <SupermarketCompareTable
                      key={group.key}
                      rows={group.rows}
                      currency={group.currency}
                      groupLabel={group.label}
                      excludedZeroCount={group.excludedZeroCount}
                    />
                  ))}

                  {/* Append-only chronological observation log */}
                  <div className="space-y-2.5">
                    <h4 className="text-sm font-semibold text-[#14201B] dark:text-[#EDF3F0]">
                      Registos históricos ({activeObservations.length})
                    </h4>
                    <div className="bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C] rounded-2xl overflow-hidden divide-y divide-[#EDF1EE] dark:divide-[#1E2E27]">
                      {activeObservations.map((obs) => (
                        <div
                          key={obs.id}
                          className="px-4 py-3 flex items-center justify-between gap-3 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="font-medium truncate">
                              {obs.store_name}
                              {obs.is_promotional ? ' · Promoção' : ''}
                            </p>
                            <p className="text-xs text-[#5E7068] dark:text-[#91A69C]">
                              {formatDate(obs.purchase_date)} ·{' '}
                              {obs.source === 'purchase' ? 'Compra concluída' : 'Registo manual'} ·{' '}
                              {obs.quantity} {obs.measurement_unit}
                            </p>
                          </div>
                          <span className="font-mono font-semibold tabular-nums shrink-0">
                            {formatCurrency(obs.unit_price, obs.currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}

      <RecordPriceModal
        open={showRecordModal}
        onClose={() => setShowRecordModal(false)}
        defaultProductName={activeSummary?.product.name ?? ''}
      />
    </div>
  );
};
