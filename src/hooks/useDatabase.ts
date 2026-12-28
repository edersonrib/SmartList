import { useLiveQuery } from 'dexie-react-hooks';
import { useApp } from '@/contexts/AppContext';
import { db } from '@/services/database/schema';
import { isOwnedByUser } from '@/services/database/repositories';
import { buildProductPriceSummary } from '@/utils/priceCalculations';
import { normalizeProductName } from '@/utils/normalize';
import type { Product, ProductPriceHistory, ProductPriceSummary } from '@/types';

/**
 * Returns global system categories plus custom categories strictly owned by the active user.
 */
export function useCategories() {
  const { userId } = useApp();
  return (
    useLiveQuery(
      () =>
        db.categories
          .filter((c) => !c.deleted_at && (c.is_system || isOwnedByUser(c.user_id, userId)))
          .sortBy('name'),
      [userId],
    ) ?? []
  );
}

/**
 * Returns non-deleted shopping lists strictly owned by the active user.
 */
export function useShoppingLists() {
  const { userId } = useApp();
  return (
    useLiveQuery(
      () =>
        db.shopping_lists
          .filter((l) => !l.deleted_at && isOwnedByUser(l.user_id, userId))
          .toArray()
          .then((arr) =>
            arr.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()),
          ),
      [userId],
    ) ?? []
  );
}

/**
 * Returns all non-deleted shopping list items belonging to active lists owned by the active user.
 */
export function useAllShoppingListItems() {
  const { userId } = useApp();
  return (
    useLiveQuery(async () => {
      const lists = await db.shopping_lists
        .filter((l) => !l.deleted_at && isOwnedByUser(l.user_id, userId))
        .toArray();
      const allowedListIds = new Set(lists.map((l) => l.id));
      if (allowedListIds.size === 0) return [];
      return db.shopping_list_items
        .filter(
          (i) =>
            !i.deleted_at &&
            isOwnedByUser(i.user_id, userId) &&
            allowedListIds.has(i.shopping_list_id),
        )
        .toArray();
    }, [userId]) ?? []
  );
}

/**
 * Returns non-deleted items for a specific list only if the parent list exists,
 * is not deleted, and belongs strictly to the active user.
 */
export function useListItems(shoppingListId: string | null) {
  const { userId } = useApp();
  return (
    useLiveQuery(async () => {
      if (!shoppingListId) return [];
      const parentList = await db.shopping_lists.get(shoppingListId);
      if (!parentList || parentList.deleted_at || !isOwnedByUser(parentList.user_id, userId)) {
        return [];
      }
      return db.shopping_list_items
        .where('shopping_list_id')
        .equals(shoppingListId)
        .filter((i) => !i.deleted_at && isOwnedByUser(i.user_id, userId))
        .toArray();
    }, [shoppingListId, userId]) ?? []
  );
}

/**
 * Returns non-deleted favorites strictly owned by the active user.
 */
export function useFavorites() {
  const { userId } = useApp();
  return (
    useLiveQuery(
      () =>
        db.favorites
          .filter((f) => !f.deleted_at && isOwnedByUser(f.user_id, userId))
          .sortBy('product_name'),
      [userId],
    ) ?? []
  );
}

/**
 * Returns shopping history records strictly owned by the active user.
 */
export function useShoppingHistory() {
  const { userId } = useApp();
  return (
    useLiveQuery(
      () =>
        db.shopping_history
          .filter((h) => isOwnedByUser(h.user_id, userId))
          .toArray()
          .then((arr) =>
            arr.sort(
              (a, b) => new Date(b.completed_at).getTime() - new Date(a.completed_at).getTime(),
            ),
          ),
      [userId],
    ) ?? []
  );
}

/**
 * Returns non-deleted products strictly owned by the active user.
 */
export function useProducts() {
  const { userId } = useApp();
  return (
    useLiveQuery(
      () =>
        db.products
          .filter((p) => !p.deleted_at && isOwnedByUser(p.user_id, userId))
          .sortBy('name'),
      [userId],
    ) ?? []
  );
}

/**
 * Returns all products (including soft-deleted ones) owned by the active user
 * solely for resolving historical price metadata.
 */
function useAllOwnedProductsIncludingArchived() {
  const { userId } = useApp();
  return (
    useLiveQuery(
      () => db.products.filter((p) => isOwnedByUser(p.user_id, userId)).toArray(),
      [userId],
    ) ?? []
  );
}

/**
 * Returns append-only price observations strictly owned by the active user.
 */
export function usePriceObservations() {
  const { userId } = useApp();
  return (
    useLiveQuery(
      () =>
        db.product_price_history
          .filter((obs) => isOwnedByUser(obs.user_id, userId))
          .toArray()
          .then((arr) =>
            arr.sort(
              (a, b) => new Date(b.purchase_date).getTime() - new Date(a.purchase_date).getTime(),
            ),
          ),
      [userId],
    ) ?? []
  );
}

/**
 * Builds price summaries scoped strictly to the active user.
 * Soft-deleted/archived products remain visible if they have historical observations
 * so deleting a product never hides past price records.
 */
export function useProductPriceSummaries(): ProductPriceSummary[] {
  const allProducts = useAllOwnedProductsIncludingArchived();
  const observations = usePriceObservations();

  const productById = new Map<string, Product>();
  for (const product of allProducts) {
    productById.set(product.id, product);
  }

  const obsByProduct = new Map<string, ProductPriceHistory[]>();
  for (const obs of observations) {
    const arr = obsByProduct.get(obs.product_id) ?? [];
    arr.push(obs);
    obsByProduct.set(obs.product_id, arr);
  }

  const summaries: ProductPriceSummary[] = [];

  for (const [productId, list] of obsByProduct.entries()) {
    if (list.length === 0) continue;

    const existing = productById.get(productId);
    const latest = list[0];
    const archivedFallback: Product = existing ?? {
      id: productId,
      user_id: latest.user_id,
      name: latest.product_name_snapshot || 'Produto arquivado',
      normalized_name: normalizeProductName(latest.product_name_snapshot || 'produto arquivado'),
      brand: latest.brand_snapshot ?? '',
      category_id: null,
      default_unit: latest.measurement_unit,
      package_size: latest.package_size,
      package_unit: latest.package_unit,
      created_at: latest.created_at,
      updated_at: latest.created_at,
      deleted_at: latest.created_at,
      sync_status: latest.sync_status,
    };

    const isArchived = !existing || Boolean(existing.deleted_at);
    const summary = buildProductPriceSummary(archivedFallback, list, {
      isProductArchived: isArchived,
    });
    if (summary) summaries.push(summary);
  }

  return summaries.sort((a, b) => {
    const ta = a.latestObservation ? new Date(a.latestObservation.purchase_date).getTime() : 0;
    const tb = b.latestObservation ? new Date(b.latestObservation.purchase_date).getTime() : 0;
    return tb - ta;
  });
}

/**
 * Returns sync queue counts strictly scoped to a specific authenticated user.
 * Guest mode (`userId === null`) always reports zero pending/failed cloud operations.
 */
export function useSyncQueueCounts(explicitUserId?: string | null) {
  const { userId: contextUserId } = useApp();
  const targetUserId = explicitUserId === undefined ? contextUserId : explicitUserId;

  return (
    useLiveQuery(async () => {
      if (!targetUserId) {
        return { pending: 0, failed: 0, total: 0 };
      }
      const items = await db.sync_queue.where('user_id').equals(targetUserId).toArray();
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
    }, [targetUserId]) ?? { pending: 0, failed: 0, total: 0 }
  );
}
