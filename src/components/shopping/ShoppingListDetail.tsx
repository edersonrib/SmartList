import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Heart,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useApp } from '@/contexts/AppContext';
import { useCategories, useListItems } from '@/hooks/useDatabase';
import {
  favoriteRepo,
  shoppingListItemRepo,
  shoppingListRepo,
} from '@/services/database/repositories';
import { calculateLineTotal } from '@/utils/priceCalculations';
import { formatCurrency, formatNumber } from '@/utils/format';
import { computeNormalizedPrice, getCurrencySymbol } from '@/utils/normalize';
import { ItemFormModal } from './ItemFormModal';
import { CompletePurchaseModal } from './CompletePurchaseModal';
import { EmptyState } from '@/components/common/EmptyState';
import type { ShoppingList, ShoppingListItem } from '@/types';

interface ShoppingListDetailProps {
  list: ShoppingList;
  onBack: () => void;
}

export const ShoppingListDetail: React.FC<ShoppingListDetailProps> = ({ list, onBack }) => {
  const { userId, notify, isOnline, isSupabaseReady, triggerSync } = useApp();
  const items = useListItems(list.id);
  const categories = useCategories();
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const [showItemModal, setShowItemModal] = useState(false);
  const [editingItem, setEditingItem] = useState<ShoppingListItem | null>(null);
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'pending' | 'purchased'>('all');

  const totals = useMemo(() => {
    let estimated = 0;
    let purchased = 0;
    let purchasedCount = 0;
    for (const item of items) {
      const line = calculateLineTotal(item.quantity, item.unit_price);
      estimated += line;
      if (item.is_purchased) {
        purchased += line;
        purchasedCount += 1;
      }
    }
    return {
      estimated: Math.round(estimated * 100) / 100,
      purchased: Math.round(purchased * 100) / 100,
      purchasedCount,
      remaining: list.budget ? Math.round((list.budget - estimated) * 100) / 100 : null,
      overBudget: list.budget ? estimated > list.budget : false,
    };
  }, [items, list.budget]);

  const filteredItems = useMemo(() => {
    const base =
      filterMode === 'all'
        ? items
        : filterMode === 'purchased'
          ? items.filter((i) => i.is_purchased)
          : items.filter((i) => !i.is_purchased);
    return [...base].sort((a, b) => Number(a.is_purchased) - Number(b.is_purchased));
  }, [items, filterMode]);

  const handleTogglePurchased = async (item: ShoppingListItem) => {
    await shoppingListItemRepo.update(item.id, { is_purchased: !item.is_purchased }, userId);
    if (userId && isOnline && isSupabaseReady) void triggerSync();
  };

  const handleDeleteItem = async (item: ShoppingListItem) => {
    await shoppingListItemRepo.softDelete(item.id, userId);
    notify(`"${item.name}" removido da lista.`, 'info');
    if (userId && isOnline && isSupabaseReady) void triggerSync();
  };

  const handleSaveFavorite = async (item: ShoppingListItem) => {
    await favoriteRepo.add({
      userId,
      productName: item.name,
      categoryId: item.category_id,
      defaultQuantity: item.quantity,
      defaultUnit: item.unit,
      defaultStore: item.store_name,
      lastUnitPrice: item.unit_price > 0 ? item.unit_price : null,
      productId: item.product_id,
    });
    notify(`"${item.name}" guardado nos Favoritos.`, 'success');
    if (userId && isOnline && isSupabaseReady) void triggerSync();
  };

  const handleReopenList = async () => {
    await shoppingListRepo.update(list.id, { status: 'active' }, userId);
    notify('Lista reaberta. O histórico de preços anterior permanece preservado.', 'info');
    if (userId && isOnline && isSupabaseReady) void triggerSync();
  };

  const symbol = getCurrencySymbol(list.currency);
  const budgetPct = list.budget ? Math.min(100, Math.round((totals.estimated / list.budget) * 100)) : 0;

  return (
    <div className="space-y-6 animate-enter">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Voltar às listas"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C] text-[#50615A] dark:text-[#98ADA3] hover:text-[#1B4332] dark:hover:text-[#D8F3DC] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[#14201B] dark:text-[#EDF3F0]">
              {list.name}
            </h2>
            <p className="mt-0.5 text-xs text-[#586A62] dark:text-[#98ADA3]">
              {list.store_name} · {list.status === 'completed' ? 'Concluída' : 'Ativa'} ·{' '}
              {totals.purchasedCount}/{items.length} comprados
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingItem(null);
              setShowItemModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-sm font-medium text-[#1B4332] dark:text-[#B4D3C4] bg-[#ECF3F0] dark:bg-[#1A2B24] hover:bg-[#DCEAE3] dark:hover:bg-[#233930] rounded-xl cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Adicionar Produto</span>
          </button>

          {list.status === 'completed' ? (
            <button
              type="button"
              onClick={() => void handleReopenList()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-sm font-medium text-white bg-[#1B4332] hover:bg-[#2D6A4F] rounded-xl cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reabrir Lista</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowCompleteModal(true)}
              disabled={totals.purchasedCount === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-sm font-medium text-white bg-[#1B4332] hover:bg-[#2D6A4F] disabled:opacity-45 rounded-xl cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Concluir Compra</span>
            </button>
          )}
        </div>
      </div>

      {/* Budget and totals strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C]">
          <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">Total estimado</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums">
            {formatCurrency(totals.estimated, list.currency)}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C]">
          <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">No carrinho</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-[#1B4332] dark:text-[#95D5B2] tabular-nums">
            {formatCurrency(totals.purchased, list.currency)}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C]">
          <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">Orçamento</p>
          <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums">
            {list.budget ? formatCurrency(list.budget, list.currency) : '—'}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C]">
          <p className="text-xs text-[#586A62] dark:text-[#98ADA3]">
            {totals.overBudget ? 'Acima do orçamento' : 'Margem disponível'}
          </p>
          <p
            className={`mt-1.5 font-mono text-xl font-semibold tabular-nums ${
              totals.overBudget
                ? 'text-[#B91C1C] dark:text-[#F87171]'
                : 'text-[#14201B] dark:text-[#EDF3F0]'
            }`}
          >
            {totals.remaining !== null
              ? formatCurrency(Math.abs(totals.remaining), list.currency)
              : '—'}
          </p>
        </div>
      </div>

      {list.budget && (
        <div className="space-y-1.5">
          <div className="h-2 w-full rounded-full bg-[#E6ECE9] dark:bg-[#1F2F28] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                totals.overBudget ? 'bg-[#B91C1C]' : 'bg-[#2D6A4F]'
              }`}
              style={{ width: `${budgetPct}%` }}
            />
          </div>
          <p className="text-xs text-[#586A62] dark:text-[#98ADA3] tabular-nums">
            {budgetPct}% do orçamento utilizado
          </p>
        </div>
      )}

      {/* Segmented filter tabs */}
      {items.length > 0 && (
        <div className="inline-flex items-center gap-1 p-1 bg-[#E9EFEC] dark:bg-[#17231E] rounded-xl">
          {[
            { id: 'all', label: `Todos (${items.length})` },
            { id: 'pending', label: `Por comprar (${items.length - totals.purchasedCount})` },
            { id: 'purchased', label: `Comprados (${totals.purchasedCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id as typeof filterMode)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                filterMode === tab.id
                  ? 'bg-white dark:bg-[#22342C] text-[#14201B] dark:text-[#EDF3F0] shadow-sm'
                  : 'text-[#55675F] dark:text-[#92A79D] hover:text-[#14201B] dark:hover:text-[#EDF3F0]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* Items table / list */}
      {items.length === 0 ? (
        <EmptyState
          icon={Plus}
          title="Esta lista ainda está vazia"
          description="Adicione produtos com quantidade, preço unitário e supermercado para acompanhar automaticamente o orçamento."
          primaryAction={{
            label: 'Adicionar Primeiro Produto',
            onClick: () => {
              setEditingItem(null);
              setShowItemModal(true);
            },
          }}
        />
      ) : (
        <div className="bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C] rounded-2xl overflow-hidden divide-y divide-[#EDF1EE] dark:divide-[#1E2E27]">
          {filteredItems.map((item) => {
            const lineTotal = calculateLineTotal(item.quantity, item.unit_price);
            const norm = computeNormalizedPrice(
              item.unit_price,
              item.unit,
              item.package_size,
              item.package_unit,
              symbol,
            );
            const catName = item.category_id ? categoryMap.get(item.category_id) : null;

            return (
              <div
                key={item.id}
                className="flex items-start sm:items-center gap-3 px-4 sm:px-5 py-3.5 hover:bg-[#F8FAF9] dark:hover:bg-[#182520] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => void handleTogglePurchased(item)}
                  aria-label={item.is_purchased ? 'Marcar como por comprar' : 'Marcar como comprado'}
                  className={`mt-0.5 sm:mt-0 w-6 h-6 min-w-[24px] rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                    item.is_purchased
                      ? 'bg-[#1B4332] border-[#1B4332] text-white'
                      : 'border-[#BFCBC5] dark:border-[#365044] hover:border-[#1B4332]'
                  }`}
                >
                  {item.is_purchased && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                </button>

                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span
                      className={`text-sm font-medium ${
                        item.is_purchased
                          ? 'line-through text-[#6D7E76] dark:text-[#789085]'
                          : 'text-[#14201B] dark:text-[#EDF3F0]'
                      }`}
                    >
                      {item.name}
                    </span>
                    {item.is_promotional && (
                      <span className="text-xs font-medium text-[#15803D] dark:text-[#4ADE80]">
                        · Promoção
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[#5E7068] dark:text-[#91A69C] truncate">
                    {item.brand ? `${item.brand} · ` : ''}
                    {formatNumber(item.quantity, 3)} {item.unit} × {formatCurrency(item.unit_price, list.currency)}
                    {item.package_size && item.package_unit
                      ? ` (${item.package_size} ${item.package_unit})`
                      : ''}
                    {' · '}
                    {item.store_name}
                    {catName ? ` · ${catName}` : ''}
                    {norm && item.unit_price > 0 && (norm.baseUnit === 'kg' || norm.baseUnit === 'L')
                      ? ` · ${formatCurrency(norm.value, list.currency)}/${norm.baseUnit}`
                      : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-sm font-semibold tabular-nums text-[#14201B] dark:text-[#EDF3F0] mr-1">
                    {formatCurrency(lineTotal, list.currency)}
                  </span>

                  <button
                    type="button"
                    onClick={() => void handleSaveFavorite(item)}
                    aria-label="Guardar nos favoritos"
                    className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-[#667870] hover:text-[#1B4332] hover:bg-[#ECF3F0] dark:hover:bg-[#1E2E27] cursor-pointer"
                  >
                    <Heart className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingItem(item);
                      setShowItemModal(true);
                    }}
                    aria-label="Editar produto"
                    className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-[#667870] hover:text-[#1B4332] hover:bg-[#ECF3F0] dark:hover:bg-[#1E2E27] cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteItem(item)}
                    aria-label="Remover produto"
                    className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-[#667870] hover:text-[#B91C1C] hover:bg-[#FEE2E2]/60 dark:hover:bg-[#450A0A]/40 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ItemFormModal
        open={showItemModal}
        onClose={() => {
          setShowItemModal(false);
          setEditingItem(null);
        }}
        shoppingListId={list.id}
        currency={list.currency}
        defaultStoreName={list.store_name}
        editingItem={editingItem}
      />

      <CompletePurchaseModal
        open={showCompleteModal}
        onClose={() => setShowCompleteModal(false)}
        list={list}
        items={items}
      />
    </div>
  );
};
