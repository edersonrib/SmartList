import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/services/database/schema';
import { buildProductPriceSummary } from '@/utils/priceCalculations';
import type { ProductPriceSummary } from '@/types';

export function useCategories() {
  return (
    useLiveQuery(
      () =>
        db.categories
          .filter((c) => !c.deleted_at)
          .sortBy('name'),
      [],
    ) ?? []
  );
}

export function useShoppingLists() {
  return (
    useLiveQuery(
      () =>
        db.shopping_lists
          .filter((l) => !l.deleted_at)
          .reverse()
          .sortBy('updated_at')
          .then((arr) => arr.reverse()),
      [],
    ) ?? []
  );
}

export function useAllShoppingListItems() {
  return (
    useLiveQuery(
      () => db.shopping_list_items.filter((i) => !i.deleted_at).toArray(),
      [],
    ) ?? []
  );
}

export function useListItems(shoppingListId: string | null) {
  return (
    useLiveQuery(
      () => {
        if (!shoppingListId) return [];
        return db.shopping_list_items
          .where('shopping_list_id')
          .equals(shoppingListId)
          .filter((i) => !i.deleted_at)
          .toArray();
      },
      [shoppingListId],
    ) ?? []
  );
}

export function useFavorites() {
  return (
    useLiveQuery(
      () =>
        db.favorites
          .filter((f) => !f.deleted_at)
          .sortBy('product_name'),
      [],
    ) ?? []
  );
}

export function useShoppingHistory() {
  return (
    useLiveQuery(
      () =>
        db.shopping_history
          .orderBy('completed_at')
          .reverse()
          .toArray(),
      [],
    ) ?? []
  );
}

export function useProducts() {
  return (
    useLiveQuery(
      () =>
        db.products
          .filter((p) => !p.deleted_at)
          .sortBy('name'),
      [],
    ) ?? []
  );
}

export function usePriceObservations() {
  return (
    useLiveQuery(
      () =>
        db.product_price_history
          .orderBy('purchase_date')
          .reverse()
          .toArray(),
      [],
    ) ?? []
  );
}

export function useProductPriceSummaries(): ProductPriceSummary[] {
  const products = useProducts();
  const observations = usePriceObservations();

  const obsByProduct = new Map<string, typeof observations>();
  for (const obs of observations) {
    const arr = obsByProduct.get(obs.product_id) ?? [];
    arr.push(obs);
    obsByProduct.set(obs.product_id, arr);
  }

  const summaries: ProductPriceSummary[] = [];
  for (const product of products) {
    const list = obsByProduct.get(product.id) ?? [];
    const summary = buildProductPriceSummary(product, list);
    if (summary) summaries.push(summary);
  }

  return summaries.sort((a, b) => {
    const ta = a.latestObservation ? new Date(a.latestObservation.purchase_date).getTime() : 0;
    const tb = b.latestObservation ? new Date(b.latestObservation.purchase_date).getTime() : 0;
    return tb - ta;
  });
}

export function useSyncQueueCounts() {
  return (
    useLiveQuery(async () => {
      const items = await db.sync_queue.toArray();
      let pending = 0;
      let failed = 0;
      for (const item of items) {
        if (item.status === 'failed' && item.attempts >= item.max_attempts) {
          failed += 1;
        } else {
          pending += 1;
        }
      }
      return { pending, failed, total: pending + failed };
    }, []) ?? { pending: 0, failed: 0, total: 0 }
  );
}
