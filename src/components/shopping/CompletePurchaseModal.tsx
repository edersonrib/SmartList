import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { PORTUGUESE_SUPERMARKETS } from '@/config/constants';
import { useApp } from '@/contexts/AppContext';
import { priceHistoryService } from '@/services/database/priceHistoryService';
import { formatCurrency, toDateInputValue } from '@/utils/format';
import { calculateLineTotal } from '@/utils/priceCalculations';
import { Modal } from '@/components/common/Modal';
import type { ShoppingList, ShoppingListItem } from '@/types';

interface CompletePurchaseModalProps {
  open: boolean;
  onClose: () => void;
  list: ShoppingList;
  items: ShoppingListItem[];
}

export const CompletePurchaseModal: React.FC<CompletePurchaseModalProps> = ({
  open,
  onClose,
  list,
  items,
}) => {
  const { userId, notify, isOnline, isSupabaseReady, triggerSync } = useApp();
  const [storeSelect, setStoreSelect] = useState(
    PORTUGUESE_SUPERMARKETS.includes(list.store_name as (typeof PORTUGUESE_SUPERMARKETS)[number])
      ? list.store_name
      : 'Continente',
  );
  const [customStore, setCustomStore] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(toDateInputValue());
  const [submitting, setSubmitting] = useState(false);

  const purchasedItems = items.filter((i) => i.is_purchased);
  const priceableItems = purchasedItems.filter((i) => i.unit_price > 0);
  const totalPurchased = purchasedItems.reduce(
    (sum, i) => sum + calculateLineTotal(i.quantity, i.unit_price),
    0,
  );

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const storeName = storeSelect === 'Outro' ? customStore.trim() || 'Outro' : storeSelect;
      const result = await priceHistoryService.completePurchaseAndRecordPrices({
        shoppingListId: list.id,
        userId,
        storeName,
        purchaseDate,
      });

      const obsMsg =
        result.observationsCreated > 0
          ? `${result.observationsCreated} preço(s) registado(s) no Histórico de Preços.`
          : result.observationsSkippedDuplicate > 0
            ? 'Preços já estavam registados (sem duplicados).'
            : 'Nenhum preço unitário > 0 para arquivar.';

      notify(`Compra concluída (${formatCurrency(result.totalAmount, list.currency)}). ${obsMsg}`, 'success');
      if (userId && isOnline && isSupabaseReady) void triggerSync();
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao concluir a compra.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Concluir Compra e Registar Preços"
      description="Apenas os produtos marcados como comprados com preço superior a zero serão adicionados ao Histórico de Preços (sem duplicados)."
    >
      <form onSubmit={handleConfirm} className="space-y-4">
        <div className="p-4 rounded-xl bg-[#F4F7F5] dark:bg-[#192520] space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-[#586A62] dark:text-[#98ADA3]">Produtos comprados</span>
            <span className="font-semibold tabular-nums">
              {purchasedItems.length} de {items.length}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#586A62] dark:text-[#98ADA3]">Novos registos de preço elegíveis</span>
            <span className="font-semibold tabular-nums">{priceableItems.length}</span>
          </div>
          <div className="pt-2 border-t border-[#E2E8E5] dark:border-[#24362E] flex items-center justify-between">
            <span className="font-medium">Total da compra</span>
            <span className="font-mono text-base font-semibold text-[#1B4332] dark:text-[#95D5B2] tabular-nums">
              {formatCurrency(totalPurchased, list.currency)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="complete-store">
              Supermercado predefinido
            </label>
            <select
              id="complete-store"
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
            <label className="block text-sm font-medium mb-1.5" htmlFor="complete-date">
              Data da compra
            </label>
            <input
              id="complete-date"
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
            placeholder="Nome da loja"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm"
          />
        )}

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
            disabled={submitting || purchasedItems.length === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] text-sm font-medium text-white bg-[#1B4332] hover:bg-[#2D6A4F] disabled:opacity-50 rounded-xl cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{submitting ? 'A concluir...' : 'Confirmar Compra'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
