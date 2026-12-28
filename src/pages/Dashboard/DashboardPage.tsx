import React, { useMemo, useState } from 'react';
import { ChevronRight, Plus, ShoppingBasket, TrendingUp } from 'lucide-react';
import { useApp } from '@/contexts/AppContext';
import {
  useAllShoppingListItems,
  usePriceObservations,
  useProductPriceSummaries,
  useShoppingHistory,
  useShoppingLists,
} from '@/hooks/useDatabase';
import { loadSampleShoppingData } from '@/services/database/seed';
import { calculateLineTotal } from '@/utils/priceCalculations';
import { formatCurrency, formatDate } from '@/utils/format';
import { OverviewMetrics } from '@/components/dashboard/OverviewMetrics';
import { RecentPriceMovers } from '@/components/dashboard/RecentPriceMovers';
import { EmptyState } from '@/components/common/EmptyState';
import { PWAInstallBanner } from '@/components/common/PWAInstallBanner';

interface DashboardPageProps {
  onCreateList: () => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ onCreateList }) => {
  const { setRoute, setSelectedListId, setSelectedProductId, currency, userId, notify } = useApp();
  const lists = useShoppingLists();
  const allItems = useAllShoppingListItems();
  const history = useShoppingHistory();
  const observations = usePriceObservations();
  const summaries = useProductPriceSummaries();
  const [loadingSample, setLoadingSample] = useState(false);

  const activeLists = useMemo(() => lists.filter((l) => l.status === 'active'), [lists]);

  const metrics = useMemo(() => {
    const activeIds = new Set(activeLists.map((l) => l.id));
    let totalEstimated = 0;
    for (const item of allItems) {
      if (activeIds.has(item.shopping_list_id)) {
        totalEstimated += calculateLineTotal(item.quantity, item.unit_price);
      }
    }

    const thirtyDaysAgo = Date.now() - 30 * 86400000;
    let monthlySpend = 0;
    for (const h of history) {
      if (new Date(h.completed_at).getTime() >= thirtyDaysAgo) {
        monthlySpend += h.total_amount;
      }
    }

    return {
      activeListsCount: activeLists.length,
      totalEstimated: Math.round(totalEstimated * 100) / 100,
      monthlySpend: Math.round(monthlySpend * 100) / 100,
      trackedProductsCount: summaries.length,
    };
  }, [activeLists, allItems, history, summaries.length]);

  const listStatsMap = useMemo(() => {
    const map = new Map<string, { count: number; done: number; total: number }>();
    for (const item of allItems) {
      const entry = map.get(item.shopping_list_id) ?? { count: 0, done: 0, total: 0 };
      entry.count += 1;
      if (item.is_purchased) entry.done += 1;
      entry.total += calculateLineTotal(item.quantity, item.unit_price);
      map.set(item.shopping_list_id, entry);
    }
    return map;
  }, [allItems]);

  const handleLoadSample = async () => {
    setLoadingSample(true);
    try {
      const inserted = await loadSampleShoppingData(userId);
      if (inserted) {
        notify('Dados de exemplo locais carregados (preços registados manualmente, não são preços em tempo real).', 'success');
      } else {
        notify('Os dados de exemplo já estão carregados.', 'info');
      }
    } finally {
      setLoadingSample(false);
    }
  };

  const isEmpty = lists.length === 0 && observations.length === 0;

  return (
    <div className="space-y-6 animate-enter">
      {/* Editorial greeting */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#14201B] dark:text-[#EDF3F0]">
            O seu companheiro inteligente de compras
          </h2>
          <p className="mt-1.5 text-sm text-[#586A62] dark:text-[#98ADA3] max-w-2xl">
            Planeie listas com orçamento controlado em euros e acompanhe a evolução histórica real dos preços que regista em cada supermercado.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setRoute('prices')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-sm font-medium text-[#1B4332] dark:text-[#B4D3C4] bg-white dark:bg-[#141E1A] border border-[#DCE3DF] dark:border-[#24362E] hover:bg-[#F0F4F2] dark:hover:bg-[#1B2C25] rounded-xl cursor-pointer whitespace-nowrap"
          >
            <TrendingUp className="w-4 h-4" />
            <span>Histórico de Preços</span>
          </button>
        </div>
      </div>

      <PWAInstallBanner />

      <OverviewMetrics
        activeListsCount={metrics.activeListsCount}
        totalEstimated={metrics.totalEstimated}
        monthlySpend={metrics.monthlySpend}
        trackedProductsCount={metrics.trackedProductsCount}
        currency={currency}
      />

      {isEmpty ? (
        <EmptyState
          icon={ShoppingBasket}
          title="Bem-vindo ao Smart List"
          description="Comece por criar a sua primeira lista de compras ou carregue exemplos locais para explorar gráficos de evolução de preços e comparação entre supermercados portugueses."
          primaryAction={{ label: 'Criar Primeira Lista', onClick: onCreateList }}
          secondaryAction={{
            label: loadingSample ? 'A carregar...' : 'Explorar com Exemplos Locais',
            onClick: () => void handleLoadSample(),
          }}
        />
      ) : (
        <>
          {/* Active lists section */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#14201B] dark:text-[#EDF3F0]">
                Listas ativas
              </h3>
              <button
                type="button"
                onClick={() => setRoute('lists')}
                className="text-xs font-medium text-[#1B4332] dark:text-[#95D5B2] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                Gerir listas
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {activeLists.length === 0 ? (
              <div className="p-6 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-sm text-[#586A62] dark:text-[#98ADA3]">
                  Não tem nenhuma lista ativa neste momento.
                </p>
                <button
                  type="button"
                  onClick={onCreateList}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#2D6A4F] rounded-xl cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nova Lista</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {activeLists.slice(0, 3).map((list) => {
                  const st = listStatsMap.get(list.id) ?? { count: 0, done: 0, total: 0 };
                  return (
                    <button
                      key={list.id}
                      type="button"
                      onClick={() => {
                        setSelectedListId(list.id);
                        setRoute('lists');
                      }}
                      className="text-left p-5 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C] hover:border-[#2D6A4F]/50 transition-colors cursor-pointer space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-semibold text-[#14201B] dark:text-[#EDF3F0] truncate">
                          {list.name}
                        </h4>
                        <ChevronRight className="w-4 h-4 text-[#7D8E86] shrink-0 mt-0.5" />
                      </div>
                      <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">
                        {list.store_name} · {st.done}/{st.count} comprados · {formatDate(list.updated_at)}
                      </p>
                      <div className="pt-2 border-t border-[#EFF3F0] dark:border-[#1E2E27] flex items-baseline justify-between">
                        <span className="text-xs text-[#586A62] dark:text-[#98ADA3]">Total estimado</span>
                        <span className="font-mono text-base font-semibold tabular-nums text-[#1B4332] dark:text-[#95D5B2]">
                          {formatCurrency(st.total, list.currency)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Price movers */}
          <RecentPriceMovers
            summaries={summaries}
            onOpenProduct={(id) => {
              setSelectedProductId(id);
              setRoute('prices');
            }}
            onViewAll={() => setRoute('prices')}
          />

          {/* Recent price observations */}
          {observations.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-base font-semibold text-[#14201B] dark:text-[#EDF3F0]">
                Últimas observações de preço registadas
              </h3>
              <div className="bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C] rounded-2xl overflow-hidden divide-y divide-[#EDF1EE] dark:divide-[#1E2E27]">
                {observations.slice(0, 5).map((obs) => (
                  <div
                    key={obs.id}
                    className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{obs.product_name_snapshot}</p>
                      <p className="text-xs text-[#5E7068] dark:text-[#91A69C] truncate">
                        {obs.store_name} · {formatDate(obs.purchase_date)}
                        {obs.is_promotional ? ' · Promoção' : ''}
                      </p>
                    </div>
                    <span className="font-mono font-semibold tabular-nums shrink-0">
                      {formatCurrency(obs.unit_price, obs.currency)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
