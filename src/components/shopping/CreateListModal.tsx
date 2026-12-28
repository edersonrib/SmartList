import React, { useState } from 'react';
import { PORTUGUESE_SUPERMARKETS } from '@/config/constants';
import { useApp } from '@/contexts/AppContext';
import { shoppingListRepo } from '@/services/database/repositories';
import { Modal } from '@/components/common/Modal';

interface CreateListModalProps {
  open: boolean;
  onClose: () => void;
  onCreated?: (listId: string) => void;
}

export const CreateListModal: React.FC<CreateListModalProps> = ({ open, onClose, onCreated }) => {
  const { userId, currency, preferences, notify, isOnline, isSupabaseReady, triggerSync } = useApp();
  const [name, setName] = useState('');
  const [budget, setBudget] = useState('');
  const [store, setStore] = useState(preferences?.default_store ?? 'Continente');
  const [customStore, setCustomStore] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const storeName = store === 'Outro' ? customStore.trim() || 'Outro' : store;
      const parsedBudget = budget.trim() ? Number(budget.replace(',', '.')) : null;
      const list = await shoppingListRepo.create({
        userId,
        name: name.trim(),
        budget: parsedBudget && parsedBudget > 0 ? parsedBudget : null,
        currency,
        storeName,
      });
      setName('');
      setBudget('');
      setCustomStore('');
      notify(`Lista "${list.name}" criada.`, 'success');
      if (userId && isOnline && isSupabaseReady) void triggerSync();
      onClose();
      onCreated?.(list.id);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova Lista de Compras"
      description="Defina um nome, orçamento opcional e supermercado habitual."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1.5" htmlFor="list-name">
            Nome da lista
          </label>
          <input
            id="list-name"
            type="text"
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex.: Compras da Semana"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/40"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="list-budget">
              Orçamento ({currency === 'EUR' ? '€' : currency})
            </label>
            <input
              id="list-budget"
              type="text"
              inputMode="decimal"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="Opcional — Ex.: 75,00"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/40"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="list-store">
              Supermercado
            </label>
            <select
              id="list-store"
              value={store}
              onChange={(e) => setStore(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/40"
            >
              {PORTUGUESE_SUPERMARKETS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        {store === 'Outro' && (
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="list-custom-store">
              Nome do supermercado / loja
            </label>
            <input
              id="list-custom-store"
              type="text"
              maxLength={80}
              value={customStore}
              onChange={(e) => setCustomStore(e.target.value)}
              placeholder="Ex.: Minipreço, Mercado Municipal"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9F8] dark:bg-[#1A2621] border border-[#D4DDD8] dark:border-[#283B33] text-sm focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/40"
            />
          </div>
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
            disabled={saving || !name.trim()}
            className="px-5 py-2.5 min-h-[42px] text-sm font-medium text-white bg-[#1B4332] hover:bg-[#2D6A4F] disabled:opacity-50 rounded-xl cursor-pointer transition-colors"
          >
            {saving ? 'A criar...' : 'Criar Lista'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
