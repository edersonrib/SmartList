import React, { useMemo } from 'react';
import { History } from 'lucide-react';
import { useApp } from '@/contexts/AppContext';
import { useShoppingHistory } from '@/hooks/useDatabase';
import { formatCurrency, formatDate } from '@/utils/format';
import { EmptyState } from '@/components/common/EmptyState';

export const HistoryPage: React.FC = () => {
  const { setRoute, currency } = useApp();
  const history = useShoppingHistory();

  const summary = useMemo(() => {
    const total = history.reduce((acc, h) => acc + h.total_amount, 0);
    const avg = history.length > 0 ? total / history.length : 0;
    return { total, avg, count: history.length };
  }, [history]);

  return (
    <div className="space-y-6 animate-enter">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Histórico de Compras</h2>
        <p className="mt-1 text-sm text-[#586A62] dark:text-[#98ADA3]">
          Resumo das compras concluídas e valores totais registados em euros.
        </p>
      </div>

      {history.length === 0 ? (
        <EmptyState
          icon={History}
          title="Nenhuma compra concluída"
          description="Ao concluir uma lista de compras, o resumo total e a data ficarão guardados aqui de forma persistente."
          primaryAction={{
            label: 'Ver Listas de Compras',
            onClick: () => setRoute('lists'),
          }}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C]">
              <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">Total acumulado</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {formatCurrency(summary.total, currency)}
              </p>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C]">
              <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">Média por compra</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {formatCurrency(summary.avg, currency)}
              </p>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C]">
              <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">Compras concluídas</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">{summary.count}</p>
            </div>
          </div>

          <div className="bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C] rounded-2xl overflow-hidden divide-y divide-[#EDF1EE] dark:divide-[#1E2E27]">
            {history.map((entry) => (
              <div
                key={entry.id}
                className="px-4 sm:px-5 py-4 flex items-center justify-between gap-4 hover:bg-[#F8FAF9] dark:hover:bg-[#182520] transition-colors"
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold truncate">{entry.list_name_snapshot}</h3>
                  <p className="mt-0.5 text-xs text-[#5E7068] dark:text-[#91A69C]">
                    {entry.store_name} · {entry.items_count} artigos · {formatDate(entry.completed_at)}
                  </p>
                </div>
                <span className="font-mono text-base font-semibold tabular-nums text-[#1B4332] dark:text-[#95D5B2] shrink-0">
                  {formatCurrency(entry.total_amount, entry.currency)}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
