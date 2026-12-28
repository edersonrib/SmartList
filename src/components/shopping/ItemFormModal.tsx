import React, { useEffect, useState } from 'react';
import { MEASUREMENT_UNITS, PORTUGUESE_SUPERMARKETS } from '@/config/constants';
import { useApp } from '@/contexts/AppContext';
import { useCategories, useProducts } from '@/hooks/useDatabase';
import { shoppingListItemRepo } from '@/services/database/repositories';
import { calculateLineTotal } from '@/utils/priceCalculations';
import { formatCurrency } from '@/utils/format';
import { Modal } from '@/components/common/Modal';
import type { CurrencyCode, MeasurementUnit, ShoppingListItem } from '@/types';

interface ItemFormModalProps {
  open: boolean;
  onClose: () => void;
  shoppingListId: string;
  currency: CurrencyCode;
  defaultStoreName: string;
  editingItem?: ShoppingListItem | null;
}

export const ItemFormModal: React.FC<ItemFormModalProps> = ({
  open,
  onClose,
  shoppingListId,
  currency,
  defaultStoreName,
  editingItem,
}) => {
  const { userId, notify, isOnline, isSupabaseReady, triggerSync } = useApp();
  const categories = useCategories();
  const products = useProducts();

  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState<MeasurementUnit>('un');
  const [unitPrice, setUnitPrice] = useState('');
  const [packageSize, setPackageSize] = useState('');
  const [packageUnit, setPackageUnit] = useState<MeasurementUnit>('g');
  const [storeSelect, setStoreSelect] = useState('Continente');
  const [customStore, setCustomStore] = useState('');
  const [isPromotional, setIsPromotional] = useState(false);
  const [categoryId, setCategoryId] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      setName(editingItem.name);
      setBrand(editingItem.brand ?? '');
      setQuantity(String(editingItem.quantity));
      setUnit(editingItem.unit);
      setUnitPrice(editingItem.unit_price > 0 ? String(editingItem.unit_price) : '');
      setPackageSize(editingItem.package_size ? String(editingItem.package_size) : '');
      setPackageUnit(editingItem.package_unit ?? 'g');
      const isPreset = PORTUGUESE_SUPERMARKETS.includes(
        editingItem.store_name as (typeof PORTUGUESE_SUPERMARKETS)[number],
      );
      if (isPreset && editingItem.store_name !== 'Outro') {
        setStoreSelect(editingItem.store_name);
        setCustomStore('');
      } else {
        setStoreSelect('Outro');
        setCustomStore(editingItem.store_name === 'Não especificado' ? '' : editingItem.store_name);
      }
      setIsPromotional(editingItem.is_promotional);
      setCategoryId(editingItem.category_id ?? categories[0]?.id ?? '');
      setNotes(editingItem.notes);
    } else {
      setName('');
      setBrand('');
      setQuantity('1');
      setUnit('un');
      setUnitPrice('');
      setPackageSize('');
      setPackageUnit('g');
      const isPreset = PORTUGUESE_SUPERMARKETS.includes(
        defaultStoreName as (typeof PORTUGUESE_SUPERMARKETS)[number],
      );
      if (isPreset && defaultStoreName !== 'Outro') {
        setStoreSelect(defaultStoreName);
        setCustomStore('');
      } else {
        setStoreSelect('Continente');
        setCustomStore('');
      }
      setIsPromotional(false);
      setCategoryId(categories[0]?.id ?? '');
      setNotes('');
    }
  }, [open, editingItem, defaultStoreName, categories]);

  const parsedQty = Number(quantity.replace(',', '.')) || 0;
  const parsedPrice = Number(unitPrice.replace(',', '.')) || 0;
  const previewTotal = calculateLineTotal(parsedQty, parsedPrice);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const storeName = storeSelect === 'Outro' ? customStore.trim() || 'Outro' : storeSelect;
      const pkgSizeNum = packageSize.trim() ? Number(packageSize.replace(',', '.')) : null;

      if (editingItem) {
        await shoppingListItemRepo.update(
          editingItem.id,
          {
            name: name.trim(),
            brand: brand.trim(),
            quantity: parsedQty > 0 ? parsedQty : 1,
            unit,
            unit_price: parsedPrice >= 0 ? parsedPrice : 0,
            package_size: pkgSizeNum && pkgSizeNum > 0 ? pkgSizeNum : null,
            package_unit: pkgSizeNum && pkgSizeNum > 0 ? packageUnit : null,
            store_name: storeName,
            is_promotional: isPromotional,
            category_id: categoryId || null,
            notes: notes.trim(),
          },
          userId,
        );
        notify('Produto atualizado.', 'success');
      } else {
        await shoppingListItemRepo.add({
          userId,
          shoppingListId,
          name: name.trim(),
          brand: brand.trim(),
          quantity: parsedQty > 0 ? parsedQty : 1,
          unit,
          unitPrice: parsedPrice >= 0 ? parsedPrice : 0,
          packageSize: pkgSizeNum && pkgSizeNum > 0 ? pkgSizeNum : null,
          packageUnit: pkgSizeNum && pkgSizeNum > 0 ? packageUnit : null,
          storeName,
          isPromotional,
          categoryId: categoryId || null,
          notes: notes.trim(),
        });
        notify(`"${name.trim()}" adicionado à lista.`, 'success');
      }

      if (userId && isOnline && isSupabaseReady) void triggerSync();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingItem ? 'Editar Produto' : 'Adicionar Produto'}
      description="O total da linha é calculado automaticamente (Quantidade × Preço unitário)."
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium mb-1.5" htmlFor="item-name">
              Nome do produto
            </label>
            <input
              id="item-name"
              type="text"
              list="smart-list-products"
              required
              maxLength={140}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Azeite Virgem Extra"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/40"
            />
            <datalist id="smart-list-products">
              {products.map((p) => (
                <option key={p.id} value={p.name} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="item-brand">
              Marca (opcional)
            </label>
            <input
              id="item-brand"
              type="text"
              maxLength={80}
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="Ex.: Gallo"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/40"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="item-qty">
              Quantidade
            </label>
            <input
              id="item-qty"
              type="text"
              inputMode="decimal"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/40"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="item-unit">
              Unidade
            </label>
            <select
              id="item-unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value as MeasurementUnit)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/40"
            >
              {MEASUREMENT_UNITS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.shortLabel}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="item-price">
              Preço unit. (€)
            </label>
            <input
              id="item-price"
              type="text"
              inputMode="decimal"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              placeholder="0,00"
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/40"
            />
          </div>
        </div>

        {/* Live line total preview */}
        <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-[#ECF3F0] dark:bg-[#1A2B24] text-sm">
          <span className="text-[#3C5148] dark:text-[#A9C2B6]">Total estimado da linha</span>
          <span className="font-mono font-semibold text-[#1B4332] dark:text-[#B7E4C7] tabular-nums">
            {formatCurrency(previewTotal, currency)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="item-category">
              Categoria
            </label>
            <select
              id="item-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/40"
            >
              <option value="">Sem categoria</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="item-store">
              Supermercado
            </label>
            <select
              id="item-store"
              value={storeSelect}
              onChange={(e) => setStoreSelect(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/40"
            >
              {PORTUGUESE_SUPERMARKETS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        {storeSelect === 'Outro' && (
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="item-custom-store">
              Nome personalizado da loja
            </label>
            <input
              id="item-custom-store"
              type="text"
              maxLength={80}
              value={customStore}
              onChange={(e) => setCustomStore(e.target.value)}
              placeholder="Ex.: Mercado da Vila"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/40"
            />
          </div>
        )}

        {/* Package dimensions for accurate €/kg or €/L normalization */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="item-pkg-size">
              Tam. embalagem (opcional)
            </label>
            <input
              id="item-pkg-size"
              type="text"
              inputMode="decimal"
              value={packageSize}
              onChange={(e) => setPackageSize(e.target.value)}
              placeholder="Ex.: 750 ou 1"
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/40"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="item-pkg-unit">
              Unidade embalagem
            </label>
            <select
              id="item-pkg-unit"
              value={packageUnit}
              onChange={(e) => setPackageUnit(e.target.value as MeasurementUnit)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/40"
            >
              {MEASUREMENT_UNITS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm cursor-pointer select-none">
          <input
            type="checkbox"
            checked={isPromotional}
            onChange={(e) => setIsPromotional(e.target.checked)}
            className="w-4 h-4 rounded accent-[#1B4332]"
          />
          <span>Preço promocional / em desconto</span>
        </label>

        <div>
          <label className="block text-sm font-medium mb-1.5" htmlFor="item-notes">
            Notas (opcional)
          </label>
          <input
            id="item-notes"
            type="text"
            maxLength={280}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex.: Preferir marca própria ou biológico"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/40"
          />
        </div>

        <div className="pt-2 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 min-h-[42px] text-sm font-medium text-[#50615A] dark:text-[#98ADA3] hover:bg-[#F0F4F2] dark:hover:bg-[#1C2A24] rounded-xl cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="px-5 py-2.5 min-h-[42px] text-sm font-medium text-white bg-[#1B4332] hover:bg-[#2D6A4F] disabled:opacity-50 rounded-xl cursor-pointer transition-colors"
          >
            {saving ? 'A guardar...' : editingItem ? 'Guardar Alterações' : 'Adicionar'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
