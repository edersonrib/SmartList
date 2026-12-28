import React, { useState } from 'react';
import { Heart, Plus, ShoppingBasket, Trash2 } from 'lucide-react';
import { MEASUREMENT_UNITS, PORTUGUESE_SUPERMARKETS } from '@/config/constants';
import { useApp } from '@/contexts/AppContext';
import { useCategories, useFavorites, useShoppingLists } from '@/hooks/useDatabase';
import { favoriteRepo, shoppingListItemRepo } from '@/services/database/repositories';
import { formatCurrency, formatNumber } from '@/utils/format';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import type { Favorite, MeasurementUnit } from '@/types';

export const FavoritesPage: React.FC = () => {
  const { userId, currency, notify, isOnline, isSupabaseReady, triggerSync } = useApp();
  const favorites = useFavorites();
  const categories = useCategories();
  const lists = useShoppingLists();
  const activeLists = lists.filter((l) => l.status === 'active');

  const [showAddModal, setShowAddModal] = useState(false);
  const [name, setName] = useState('');
  const [qty, setQty] = useState('1');
  const [unit, setUnit] = useState<MeasurementUnit>('un');
  const [store, setStore] = useState('Continente');
  const [price, setPrice] = useState('');
  const [categoryId, setCategoryId] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await favoriteRepo.add({
      userId,
      productName: name.trim(),
      categoryId: categoryId || null,
      defaultQuantity: Number(qty.replace(',', '.')) || 1,
      defaultUnit: unit,
      defaultStore: store,
      lastUnitPrice: price ? Number(price.replace(',', '.')) : null,
    });
    setName('');
    setPrice('');
    setShowAddModal(false);
    notify('Produto guardado nos favoritos.', 'success');
    if (userId && isOnline && isSupabaseReady) void triggerSync();
  };

  const handleAddToActiveList = async (fav: Favorite) => {
    if (activeLists.length === 0) {
      notify('Crie primeiro uma lista de compras ativa para adicionar favoritos.', 'info');
      return;
    }
    const target = activeLists[0];
    await shoppingListItemRepo.add({
      userId,
      shoppingListId: target.id,
      name: fav.product_name,
      quantity: fav.default_quantity,
      unit: fav.default_unit,
      unitPrice: fav.last_unit_price ?? 0,
      storeName: fav.default_store,
      categoryId: fav.category_id,
      productId: fav.product_id,
    });
    notify(`"${fav.product_name}" adicionado à lista "${target.name}".`, 'success');
    if (userId && isOnline && isSupabaseReady) void triggerSync();
  };

  const handleDelete = async (fav: Favorite) => {
    await favoriteRepo.softDelete(fav.id, userId);
    notify(`"${fav.product_name}" removido dos favoritos.`, 'info');
    if (userId && isOnline && isSupabaseReady) void triggerSync();
  };

  return (
    <div className="space-y-6 animate-enter">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Favoritos</h2>
          <p className="mt-1 text-sm text-[#586A62] dark:text-[#98ADA3]">
            Produtos frequentes para adicionar rapidamente às suas próximas compras.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCategoryId(categories[0]?.id ?? '');
            setShowAddModal(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] text-sm font-medium text-white bg-[#1B4332] hover:bg-[#2D6A4F] rounded-xl cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Adicionar Favorito</span>
        </button>
      </div>

      {favorites.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="Ainda não tem produtos favoritos"
          description="Guarde os seus artigos essenciais a partir de qualquer lista de compras ou adicione-os aqui para reutilização rápida."
          primaryAction={{
            label: 'Adicionar Favorito',
            onClick: () => setShowAddModal(true),
          }}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {favorites.map((fav) => (
            <div
              key={fav.id}
              className="p-5 rounded-2xl bg-white dark:bg-[#141E1A] border border-[#E2E8E5] dark:border-[#22332C] flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold text-[#14201B] dark:text-[#EDF3F0] truncate">
                    {fav.product_name}
                  </h3>
                  <button
                    type="button"
                    onClick={() => void handleDelete(fav)}
                    aria-label="Remover favorito"
                    className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[#7D8E86] hover:text-[#B91C1C] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="mt-1 text-xs text-[#586A62] dark:text-[#98ADA3]">
                  {formatNumber(fav.default_quantity, 3)} {fav.default_unit} · {fav.default_store}
                </p>
              </div>

              <div className="pt-3 border-t border-[#EFF3F0] dark:border-[#1E2E27] flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-semibold tabular-nums text-[#1B4332] dark:text-[#95D5B2]">
                  {fav.last_unit_price ? formatCurrency(fav.last_unit_price, currency) : '—'}
                </span>
                <button
                  type="button"
                  onClick={() => void handleAddToActiveList(fav)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1B4332] dark:text-[#B4D3C4] bg-[#ECF3F0] dark:bg-[#1A2B24] hover:bg-[#DCEAE3] dark:hover:bg-[#233930] rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBasket className="w-3.5 h-3.5" />
                  <span>Adicionar à lista</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="Novo Produto Favorito"
      >
        <form onSubmit={handleAdd} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="fav-name">
              Nome do produto
            </label>
            <input
              id="fav-name"
              type="text"
              required
              maxLength={140}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Leite Meio-Gordo"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1.5" htmlFor="fav-qty">
                Qtd.
              </label>
              <input
                id="fav-qty"
                type="text"
                inputMode="decimal"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5" htmlFor="fav-unit">
                Unidade
              </label>
              <select
                id="fav-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value as MeasurementUnit)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm"
              >
                {MEASUREMENT_UNITS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.shortLabel}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5" htmlFor="fav-price">
                Ref. (€)
              </label>
              <input
                id="fav-price"
                type="text"
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0,00"
                className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1.5" htmlFor="fav-store">
                Supermercado
              </label>
              <select
                id="fav-store"
                value={store}
                onChange={(e) => setStore(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm"
              >
                {PORTUGUESE_SUPERMARKETS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5" htmlFor="fav-cat">
                Categoria
              </label>
              <select
                id="fav-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm"
              >
                <option value="">Sem categoria</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="px-4 py-2.5 text-sm font-medium text-[#50615A] dark:text-[#98ADA3] hover:bg-[#F0F4F2] dark:hover:bg-[#1C2A24] rounded-xl cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4332] hover:bg-[#2D6A4F] rounded-xl cursor-pointer"
            >
              Guardar Favorito
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
