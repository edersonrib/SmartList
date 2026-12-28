import React, { useEffect, useState } from 'react';
import { CURRENCIES, MEASUREMENT_UNITS, PORTUGUESE_SUPERMARKETS } from '@/config/constants';
import { useApp } from '@/contexts/AppContext';
import { useCategories, useProducts } from '@/hooks/useDatabase';
import { priceHistoryService } from '@/services/database/priceHistoryService';
import { toDateInputValue } from '@/utils/format';
import { Modal } from '@/components/common/Modal';
import type { CurrencyCode, MeasurementUnit } from '@/types';

interface RecordPriceModalProps {
  open: boolean;
  onClose: () => void;
  defaultProductName?: string;
}

export const RecordPriceModal: React.FC<RecordPriceModalProps> = ({
  open,
  onClose,
  defaultProductName = '',
}) => {
  const { userId, currency, preferences, notify, isOnline, isSupabaseReady, triggerSync } = useApp();
  const categories = useCategories();
  const products = useProducts();

  const [productName, setProductName] = useState(defaultProductName);
  const [brand, setBrand] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [obsCurrency, setObsCurrency] = useState<CurrencyCode>(currency);
  const [quantity, setQuantity] = useState('1');
  const [measurementUnit, setMeasurementUnit] = useState<MeasurementUnit>('un');
  const [packageSize, setPackageSize] = useState('');
  const [packageUnit, setPackageUnit] = useState<MeasurementUnit>('g');
  const [storeSelect, setStoreSelect] = useState(preferences?.default_store ?? 'Continente');
  const [customStore, setCustomStore] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(toDateInputValue());
  const [isPromotional, setIsPromotional] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProductName(defaultProductName);
    setUnitPrice('');
    setObsCurrency(currency);
    setQuantity('1');
    setPurchaseDate(toDateInputValue());
    setIsPromotional(false);
    setCategoryId(categories[0]?.id ?? '');

    const matched = products.find(
      (p) => p.name.toLowerCase() === defaultProductName.toLowerCase(),
    );
    if (matched) {
      setBrand(matched.brand);
      setMeasurementUnit(matched.default_unit);
      setPackageSize(matched.package_size ? String(matched.package_size) : '');
      setPackageUnit(matched.package_unit ?? 'g');
      setCategoryId(matched.category_id ?? categories[0]?.id ?? '');
    } else {
      setBrand('');
      setPackageSize('');
    }
  }, [open, defaultProductName, products, categories, currency]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const storeName = storeSelect === 'Outro' ? customStore.trim() || 'Outro' : storeSelect;
      const priceNum = Number(unitPrice.replace(',', '.'));
      const qtyNum = Number(quantity.replace(',', '.')) || 1;
      const pkgSizeNum = packageSize.trim() ? Number(packageSize.replace(',', '.')) : null;

      await priceHistoryService.recordManualObservation({
        userId,
        productName: productName.trim(),
        brand: brand.trim(),
        categoryId: categoryId || null,
        storeName,
        unitPrice: priceNum,
        currency: obsCurrency,
        quantity: qtyNum,
        measurementUnit,
        packageSize: pkgSizeNum,
        packageUnit: pkgSizeNum ? packageUnit : null,
        isPromotional,
        purchaseDate,
      });

      notify(`Observação de preço registada para "${productName.trim()}".`, 'success');
      if (userId && isOnline && isSupabaseReady) void triggerSync();
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao registar preço.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Registar Preço Manual"
      description="Os registos históricos são imutáveis (append-only): novas observações nunca substituem preços anteriores."
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="obs-name">
              Produto
            </label>
            <input
              id="obs-name"
              type="text"
              required
              list="obs-products-list"
              maxLength={140}
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="Ex.: Azeite Virgem Extra"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm"
            />
            <datalist id="obs-products-list">
              {products.map((p) => (
                <option key={p.id} value={p.name} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="obs-brand">
              Marca (opcional)
            </label>
            <input
              id="obs-brand"
              type="text"
              maxLength={80}
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="Ex.: Gallo, Mimosa"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="obs-price">
              Preço
            </label>
            <input
              id="obs-price"
              type="text"
              inputMode="decimal"
              required
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              placeholder="0,00"
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="obs-currency">
              Moeda
            </label>
            <select
              id="obs-currency"
              value={obsCurrency}
              onChange={(e) => setObsCurrency(e.target.value as CurrencyCode)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm"
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="obs-qty">
              Quantidade
            </label>
            <input
              id="obs-qty"
              type="text"
              inputMode="decimal"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="obs-unit">
              Unidade
            </label>
            <select
              id="obs-unit"
              value={measurementUnit}
              onChange={(e) => setMeasurementUnit(e.target.value as MeasurementUnit)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm"
            >
              {MEASUREMENT_UNITS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.shortLabel}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="obs-pkg-size">
              Tam. embalagem (opcional)
            </label>
            <input
              id="obs-pkg-size"
              type="text"
              inputMode="decimal"
              value={packageSize}
              onChange={(e) => setPackageSize(e.target.value)}
              placeholder="Ex.: 750 ou 1"
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="obs-pkg-unit">
              Unidade embalagem
            </label>
            <select
              id="obs-pkg-unit"
              value={packageUnit}
              onChange={(e) => setPackageUnit(e.target.value as MeasurementUnit)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm"
            >
              {MEASUREMENT_UNITS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="obs-store">
              Supermercado
            </label>
            <select
              id="obs-store"
              value={storeSelect}
              onChange={(e) => setStoreSelect(e.target.value)}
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
            <label className="block text-sm font-medium mb-1.5" htmlFor="obs-date">
              Data da observação
            </label>
            <input
              id="obs-date"
              type="date"
              required
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm tabular-nums"
            />
          </div>
        </div>

        {storeSelect === 'Outro' && (
          <input
            type="text"
            maxLength={80}
            value={customStore}
            onChange={(e) => setCustomStore(e.target.value)}
            placeholder="Nome personalizado da loja"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm"
          />
        )}

        <label className="flex items-center gap-2.5 text-sm cursor-pointer select-none">
          <input
            type="checkbox"
            checked={isPromotional}
            onChange={(e) => setIsPromotional(e.target.checked)}
            className="w-4 h-4 rounded accent-[#1B4332]"
          />
          <span>Preço promocional observado</span>
        </label>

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
            disabled={saving || !productName.trim() || !unitPrice.trim()}
            className="px-5 py-2.5 min-h-[42px] text-sm font-medium text-white bg-[#1B4332] hover:bg-[#2D6A4F] disabled:opacity-50 rounded-xl cursor-pointer"
          >
            {saving ? 'A registar...' : 'Guardar Observação'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
