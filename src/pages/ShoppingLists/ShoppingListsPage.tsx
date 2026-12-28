import React, { useMemo, useState } from 'react';
import { ChevronRight, Plus, ShoppingBasket, Trash2 } from 'lucide-react';
import { useApp } from '@/contexts/AppContext';
import { useAllShoppingListItems, useShoppingLists } from '@/hooks/useDatabase';
import { shoppingListRepo } from '@/services/database/repositories';
import { loadSampleShoppingData } from '@/services/database/seed';
import { calculateLineTotal } from '@/utils/priceCalculations';
import { formatCurrency, formatDate } from '@/utils/format';
import { ShoppingListDetail } from '@/components/shopping/ShoppingListDetail';
import { EmptyState } from '@/components/common/EmptyState';

interface ShoppingListsPageProps {
  onCreateList: () => void;
}

export const ShoppingListsPage: React.FC<ShoppingListsPageProps> = ({ onCreateList }) => {
  const { selectedListId, setSelectedListId, userId, notify, isOnline, isSupabaseReady, triggerSync } =
    useApp();
  const lists = useShoppingLists();
  const allItems = useAllShoppingListItems();
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed'>('all');

  const selectedList = useMemo(
    () => lists.find((l) => l.id === selectedListId) ?? null,
    [lists, selectedListId],
  );

  const statsMap = useMemo(() => {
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

  const filteredLists = useMemo(() => {
    if (statusFilter === 'all') return lists;
    return lists.filter((l) => l.status === statusFilter);
  }, [lists, statusFilter]);

  if (selectedList) {
    return (
      <ShoppingListDetail
        list={selectedList}
        onBack={() => setSelectedListId(null)}
      />
    );
  }

  const handleDeleteList = async (id: string, name: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await shoppingListRepo.softDelete(id, userId);
    notify(`Lista "${name}" eliminada.`, 'info');
    if (userId && isOnline && isSupabaseReady) void triggerSync();
  };

  return (
    <div className="space-y-6 animate-enter">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Listas de Compras</h2>
          <p className="mt-1 text-sm text-[#586A62] dark:text-[#98ADA3]">
            Todas as listas são guardadas localmente em IndexedDB e funcionam sem internet.
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateList}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] text-sm font-medium text-white bg-[#1B4332] hover:bg-[#2D6A4F] rounded-xl cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Criar Lista</span>
        </button>
      </div>

      {lists.length > 0 && (
        <div className="inline-flex items-center gap-1 p-1 bg-[#E9EFEC] dark:bg-[#17231E] rounded-xl">
          {[
            { id: 'all', label: `Todas (${lists.length})` },
            { id: 'active', label: `Ativas (${lists.filter((l) => l.status === 'active').length})` },
            { id: 'completed', label: `Concluídas (${lists.filter((l) => l.status === 'completed').length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as typeof statusFilter)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white dark:bg-[#22342C] text-[#14201B] dark:text-[#EDF3F0] shadow-sm'
                  : 'text-[#55675F] dark:text-[#92A79D]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {lists.length === 0 ? (
        <EmptyState
          icon={ShoppingBasket}
          title="Ainda não tem listas de compras"
          description="Crie a sua primeira lista para gerir artigos, preços unitários, promoções e orçamento em euros."
          primaryAction={{ label: 'Criar Lista', onClick: onCreateList }}
          secondaryAction={{
            label: 'Carregar Exemplos Locais',
            onClick: () => {
              void loadSampleShoppingData(userId).then((ok) => {
                if (ok) notify('Listas de exemplo carregadas localmente.', 'success');
              });
            },
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredLists.map((list) => {
            const st = statsMap.get(list.id) ?? { count: 0, done: 0, total: 0 };
            const progress = st.count > 0 ? Math.round((st.done / st.count) * 100) : 0;

            return (
              <div
                key={list.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedListId(list.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedListId(list.id);
                  }
                }}
                className="group p-5 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C] hover:border-[#2D6A4F]/50 transition-colors cursor-pointer flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-[#14201B] dark:text-[#EDF3F0] truncate">
                        {list.name}
                      </h3>
                      <p className="mt-1 text-xs text-[#586A62] dark:text-[#98ADA3]">
                        {list.store_name} · {list.status === 'completed' ? 'Concluída' : 'Ativa'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => void handleDeleteList(list.id, list.name, e)}
                      aria-label={`Eliminar lista ${list.name}`}
                      className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-[#7D8E86] hover:text-[#B91C1C] hover:bg-[#FEE2E2]/60 dark:hover:bg-[#450A0A]/40 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="mt-4 space-y-1.5">
                    <div className="h-1.5 w-full rounded-full bg-[#E6ECE9] dark:bg-[#1E2E27] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#2D6A4F] transition-all duration-300"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <p className="text-xs text-[#697A72] dark:text-[#8DA298] tabular-nums">
                      {st.done}/{st.count} produtos comprados · Atualizada {formatDate(list.updated_at)}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#EFF3F0] dark:border-[#1E2E27] flex items-center justify-between">
                  <div>
                    <p className="font-mono text-base font-semibold tabular-nums text-[#1B4332] dark:text-[#95D5B2]">
                      {formatCurrency(st.total, list.currency)}
                    </p>
                    {list.budget && (
                      <p className="text-xs text-[#697A72] dark:text-[#8DA298] tabular-nums">
                        de {formatCurrency(list.budget, list.currency)}
                      </p>
                    )}
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#7D8E86] group-hover:text-[#1B4332] dark:group-hover:text-[#95D5B2] transition-colors" />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
