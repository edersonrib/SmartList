import { DEFAULT_PREFERENCES_ID, SYNC_MAX_ATTEMPTS } from '@/config/constants';
import { generateUUID, nowISO } from '@/utils/uuid';
import {
  sanitizeNonNegativeNumber,
  sanitizeNullablePositiveNumber,
  sanitizePositiveNumber,
  sanitizeText,
} from '@/utils/validation';
import { normalizeBrandName, normalizeProductName, normalizeStoreName } from '@/utils/normalize';
import { calculateLineTotal } from '@/utils/priceCalculations';
import { db } from './schema';
import type {
  Category,
  CurrencyCode,
  Favorite,
  MeasurementUnit,
  Product,
  ShoppingHistory,
  ShoppingList,
  ShoppingListItem,
  SyncEntityType,
  SyncOperationType,
  SyncQueueItem,
  UserPreferences,
} from '@/types';

/**
 * Returns true if a local record belongs to the given active user scope.
 * Guest mode (`activeUserId === null`) matches strictly `recordUserId === null`.
 * Authenticated mode matches strictly `recordUserId === activeUserId`.
 */
export function isOwnedByUser(recordUserId: string | null | undefined, activeUserId: string | null): boolean {
  const normalizedRecord = recordUserId ?? null;
  const normalizedActive = activeUserId ?? null;
  return normalizedRecord === normalizedActive;
}

/**
 * Throws if an operation attempts to access or mutate a record owned by a different user.
 */
export function assertOwnership(
  recordUserId: string | null | undefined,
  activeUserId: string | null,
  entityLabel = 'registo',
): void {
  if (!isOwnedByUser(recordUserId, activeUserId)) {
    throw new Error(`Acesso negado: este ${entityLabel} pertence a outra conta.`);
  }
}

/**
 * Generates a deterministic preferences row UUID scoped strictly to an account
 * (or the shared guest ID when in Guest Mode) so switching accounts on the same
 * device never overwrites another user's or guest's preferences.
 */
export async function getOrCreateUserPreferences(userId: string | null): Promise<UserPreferences> {
  if (userId === null) {
    const existing = await db.user_preferences.get(DEFAULT_PREFERENCES_ID);
    if (existing && existing.user_id === null) return existing;
    const timestamp = nowISO();
    const guestPrefs: UserPreferences = {
      id: DEFAULT_PREFERENCES_ID,
      user_id: null,
      language: 'pt-PT',
      currency: 'EUR',
      theme: 'light',
      default_store: 'Continente',
      created_at: timestamp,
      updated_at: timestamp,
      sync_status: 'local_only',
    };
    if (!existing) {
      await db.user_preferences.put(guestPrefs);
    }
    return guestPrefs;
  }

  const existingForUser = await db.user_preferences
    .filter((p) => p.user_id === userId)
    .first();
  if (existingForUser) return existingForUser;

  const timestamp = nowISO();
  const prefs: UserPreferences = {
    id: generateUUID(),
    user_id: userId,
    language: 'pt-PT',
    currency: 'EUR',
    theme: 'light',
    default_store: 'Continente',
    created_at: timestamp,
    updated_at: timestamp,
    sync_status: 'pending',
  };
  await db.user_preferences.put(prefs);
  await enqueueSyncOperation(
    'user_preferences',
    prefs.id,
    'UPSERT',
    prefs as unknown as Record<string, unknown>,
    userId,
  );
  return prefs;
}

/**
 * Validates that an optional categoryId is either null, a global system category,
 * or a custom category owned by the active user.
 */
async function validateCategoryAccess(
  categoryId: string | null | undefined,
  userId: string | null,
): Promise<string | null> {
  if (!categoryId) return null;
  const cat = await db.categories.get(categoryId);
  if (!cat || cat.deleted_at) return null;
  if (cat.is_system || isOwnedByUser(cat.user_id, userId)) {
    return cat.id;
  }
  return null;
}

/**
 * Validates that an explicit productId exists and belongs strictly to the active user.
 */
async function validateProductOwnership(
  productId: string | null | undefined,
  userId: string | null,
): Promise<Product | null> {
  if (!productId) return null;
  const product = await db.products.get(productId);
  if (!product) return null;
  if (!isOwnedByUser(product.user_id, userId)) {
    throw new Error('Acesso negado: referência de produto pertence a outra conta.');
  }
  return product;
}

/**
 * Enqueues an operation into the local persistent sync queue.
 * Strictly scoped to the authenticated userId so operations never coalesce across accounts.
 */
export async function enqueueSyncOperation(
  entityType: SyncEntityType,
  entityId: string,
  operation: SyncOperationType,
  payload: Record<string, unknown>,
  userId: string | null,
): Promise<void> {
  if (!userId) return;

  // Enforce ownership in queue payload before persistence
  const payloadUserId = (payload.user_id ?? null) as string | null;
  const isSystemCategory = entityType === 'categories' && payload.is_system === true;
  if (!isSystemCategory && entityType !== 'profiles' && payloadUserId !== userId) {
    throw new Error('Operação de sincronização rejeitada: proprietário inválido.');
  }

  const existing = await db.sync_queue
    .where('entity_id')
    .equals(entityId)
    .filter(
      (item) =>
        item.entity_type === entityType &&
        item.user_id === userId &&
        item.status !== 'processing',
    )
    .first();

  const timestamp = nowISO();
  if (existing) {
    await db.sync_queue.update(existing.id, {
      operation,
      payload,
      status: 'queued',
      attempts: 0,
      last_error: null,
      next_retry_at: timestamp,
    });
    return;
  }

  const queueItem: SyncQueueItem = {
    id: generateUUID(),
    entity_type: entityType,
    entity_id: entityId,
    operation,
    payload,
    user_id: userId,
    attempts: 0,
    max_attempts: SYNC_MAX_ATTEMPTS,
    last_error: null,
    created_at: timestamp,
    next_retry_at: timestamp,
    status: 'queued',
  };
  await db.sync_queue.put(queueItem);
}

/**
 * Finds or creates a product scoped strictly to the active user and identified by:
 * - Active user ownership (`user_id === params.userId`)
 * - Normalized product name
 * - Normalized brand
 * - Default measurement unit
 * - Package size
 * - Package unit
 */
export async function findOrCreateProduct(params: {
  userId: string | null;
  name: string;
  brand?: string;
  categoryId?: string | null;
  defaultUnit: MeasurementUnit;
  packageSize?: number | null;
  packageUnit?: MeasurementUnit | null;
}): Promise<Product> {
  const cleanName = sanitizeText(params.name, 140);
  if (!cleanName) {
    throw new Error('Nome do produto é obrigatório.');
  }
  const normalized = normalizeProductName(cleanName);
  const cleanBrand = sanitizeText(params.brand ?? '', 80);
  const normalizedBrand = normalizeBrandName(cleanBrand);
  const pkgSize = sanitizeNullablePositiveNumber(params.packageSize ?? null);
  const pkgUnit = pkgSize ? params.packageUnit ?? null : null;
  const safeCategoryId = await validateCategoryAccess(params.categoryId, params.userId);

  const candidates = await db.products
    .where('normalized_name')
    .equals(normalized)
    .filter((p) => !p.deleted_at && isOwnedByUser(p.user_id, params.userId))
    .toArray();

  const exact = candidates.find(
    (p) =>
      normalizeBrandName(p.brand) === normalizedBrand &&
      p.default_unit === params.defaultUnit &&
      (p.package_size ?? null) === pkgSize &&
      (p.package_unit ?? null) === pkgUnit,
  );

  if (exact) {
    return exact;
  }

  const timestamp = nowISO();
  const product: Product = {
    id: generateUUID(),
    user_id: params.userId,
    name: cleanName,
    normalized_name: normalized,
    brand: cleanBrand,
    category_id: safeCategoryId,
    default_unit: params.defaultUnit,
    package_size: pkgSize,
    package_unit: pkgUnit,
    created_at: timestamp,
    updated_at: timestamp,
    deleted_at: null,
    sync_status: params.userId ? 'pending' : 'local_only',
  };

  await db.products.put(product);
  await enqueueSyncOperation(
    'products',
    product.id,
    'UPSERT',
    product as unknown as Record<string, unknown>,
    params.userId,
  );
  return product;
}

export const productRepo = {
  /**
   * Soft-deletes a product belonging to the active user.
   * Historical price observations in `product_price_history` are NEVER deleted.
   */
  async softDelete(id: string, userId: string | null): Promise<boolean> {
    const existing = await db.products.get(id);
    if (!existing) return false;
    assertOwnership(existing.user_id, userId, 'produto');

    const timestamp = nowISO();
    const deleted: Product = {
      ...existing,
      deleted_at: timestamp,
      updated_at: timestamp,
      sync_status: userId ? 'pending' : 'local_only',
    };
    await db.products.put(deleted);
    await enqueueSyncOperation(
      'products',
      deleted.id,
      'DELETE',
      deleted as unknown as Record<string, unknown>,
      userId,
    );
    return true;
  },
};

export const shoppingListRepo = {
  async create(input: {
    userId: string | null;
    name: string;
    budget: number | null;
    currency: CurrencyCode;
    storeName?: string;
  }): Promise<ShoppingList> {
    const timestamp = nowISO();
    const list: ShoppingList = {
      id: generateUUID(),
      user_id: input.userId,
      name: sanitizeText(input.name, 120) || 'Nova Lista',
      budget: sanitizeNullablePositiveNumber(input.budget),
      currency: input.currency || 'EUR',
      status: 'active',
      store_name: normalizeStoreName(sanitizeText(input.storeName ?? '', 80)),
      completed_at: null,
      created_at: timestamp,
      updated_at: timestamp,
      deleted_at: null,
      sync_status: input.userId ? 'pending' : 'local_only',
    };
    await db.shopping_lists.put(list);
    await enqueueSyncOperation(
      'shopping_lists',
      list.id,
      'UPSERT',
      list as unknown as Record<string, unknown>,
      input.userId,
    );
    return list;
  },

  async update(
    id: string,
    patch: Partial<
      Pick<ShoppingList, 'name' | 'budget' | 'currency' | 'status' | 'store_name' | 'completed_at'>
    >,
    userId: string | null,
  ): Promise<ShoppingList | null> {
    const existing = await db.shopping_lists.get(id);
    if (!existing || existing.deleted_at) return null;
    assertOwnership(existing.user_id, userId, 'lista');

    const updated: ShoppingList = {
      ...existing,
      ...patch,
      name: patch.name !== undefined ? sanitizeText(patch.name, 120) || existing.name : existing.name,
      budget:
        patch.budget !== undefined ? sanitizeNullablePositiveNumber(patch.budget) : existing.budget,
      store_name:
        patch.store_name !== undefined
          ? normalizeStoreName(sanitizeText(patch.store_name, 80))
          : existing.store_name,
      updated_at: nowISO(),
      sync_status: userId ? 'pending' : 'local_only',
    };
    await db.shopping_lists.put(updated);
    await enqueueSyncOperation(
      'shopping_lists',
      updated.id,
      'UPSERT',
      updated as unknown as Record<string, unknown>,
      userId,
    );
    return updated;
  },

  async softDelete(id: string, userId: string | null): Promise<void> {
    const existing = await db.shopping_lists.get(id);
    if (!existing) return;
    assertOwnership(existing.user_id, userId, 'lista');

    const timestamp = nowISO();
    const deleted: ShoppingList = {
      ...existing,
      deleted_at: timestamp,
      updated_at: timestamp,
      sync_status: userId ? 'pending' : 'local_only',
    };
    await db.shopping_lists.put(deleted);
    await enqueueSyncOperation(
      'shopping_lists',
      deleted.id,
      'DELETE',
      deleted as unknown as Record<string, unknown>,
      userId,
    );

    // Soft-delete associated items owned by the same user while preserving historical price records
    const items = await db.shopping_list_items
      .where('shopping_list_id')
      .equals(id)
      .filter((i) => !i.deleted_at && isOwnedByUser(i.user_id, userId))
      .toArray();
    for (const item of items) {
      await shoppingListItemRepo.softDelete(item.id, userId);
    }
  },
};

export const shoppingListItemRepo = {
  async add(input: {
    userId: string | null;
    shoppingListId: string;
    name: string;
    brand?: string;
    quantity: number;
    unit: MeasurementUnit;
    unitPrice: number;
    packageSize?: number | null;
    packageUnit?: MeasurementUnit | null;
    storeName: string;
    isPromotional?: boolean;
    categoryId: string | null;
    notes?: string;
    isPurchased?: boolean;
    productId?: string | null;
  }): Promise<ShoppingListItem> {
    const list = await db.shopping_lists.get(input.shoppingListId);
    if (!list || list.deleted_at) {
      throw new Error('Lista de compras não encontrada.');
    }
    assertOwnership(list.user_id, input.userId, 'lista');

    const cleanName = sanitizeText(input.name, 140);
    const cleanBrand = sanitizeText(input.brand ?? '', 80);
    const qty = sanitizePositiveNumber(input.quantity, 1, 9999);
    const price = sanitizeNonNegativeNumber(input.unitPrice, 0, 99999);
    const pkgSize = sanitizeNullablePositiveNumber(input.packageSize ?? null);
    const pkgUnit = pkgSize ? input.packageUnit ?? null : null;
    const safeCategoryId = await validateCategoryAccess(input.categoryId, input.userId);

    const validatedProduct = await validateProductOwnership(input.productId, input.userId);
    const productId =
      validatedProduct?.id ??
      (
        await findOrCreateProduct({
          userId: input.userId,
          name: cleanName,
          brand: cleanBrand,
          categoryId: safeCategoryId,
          defaultUnit: input.unit,
          packageSize: pkgSize,
          packageUnit: pkgUnit,
        })
      ).id;

    const timestamp = nowISO();
    const item: ShoppingListItem = {
      id: generateUUID(),
      shopping_list_id: input.shoppingListId,
      product_id: productId,
      user_id: input.userId,
      name: cleanName,
      brand: cleanBrand,
      quantity: qty,
      unit: input.unit,
      unit_price: Math.round(price * 1000) / 1000,
      package_size: pkgSize,
      package_unit: pkgUnit,
      store_name: normalizeStoreName(sanitizeText(input.storeName, 80)),
      is_promotional: Boolean(input.isPromotional),
      category_id: safeCategoryId,
      notes: sanitizeText(input.notes ?? '', 280),
      is_purchased: Boolean(input.isPurchased),
      created_at: timestamp,
      updated_at: timestamp,
      deleted_at: null,
      sync_status: input.userId ? 'pending' : 'local_only',
    };

    await db.shopping_list_items.put(item);
    await enqueueSyncOperation(
      'shopping_list_items',
      item.id,
      'UPSERT',
      item as unknown as Record<string, unknown>,
      input.userId,
    );
    return item;
  },

  async update(
    id: string,
    patch: Partial<
      Pick<
        ShoppingListItem,
        | 'name'
        | 'brand'
        | 'quantity'
        | 'unit'
        | 'unit_price'
        | 'package_size'
        | 'package_unit'
        | 'store_name'
        | 'is_promotional'
        | 'category_id'
        | 'notes'
        | 'is_purchased'
      >
    >,
    userId: string | null,
  ): Promise<ShoppingListItem | null> {
    const existing = await db.shopping_list_items.get(id);
    if (!existing || existing.deleted_at) return null;
    assertOwnership(existing.user_id, userId, 'artigo');

    const pkgSize =
      patch.package_size !== undefined
        ? sanitizeNullablePositiveNumber(patch.package_size)
        : existing.package_size;

    const safeCategoryId =
      patch.category_id !== undefined
        ? await validateCategoryAccess(patch.category_id, userId)
        : existing.category_id;

    const updated: ShoppingListItem = {
      ...existing,
      ...patch,
      name: patch.name !== undefined ? sanitizeText(patch.name, 140) || existing.name : existing.name,
      brand:
        patch.brand !== undefined ? sanitizeText(patch.brand, 80) : existing.brand ?? '',
      quantity:
        patch.quantity !== undefined ? sanitizePositiveNumber(patch.quantity, 1) : existing.quantity,
      unit_price:
        patch.unit_price !== undefined
          ? Math.round(sanitizeNonNegativeNumber(patch.unit_price, 0) * 1000) / 1000
          : existing.unit_price,
      package_size: pkgSize,
      package_unit: pkgSize ? patch.package_unit ?? existing.package_unit : null,
      store_name:
        patch.store_name !== undefined
          ? normalizeStoreName(sanitizeText(patch.store_name, 80))
          : existing.store_name,
      category_id: safeCategoryId,
      notes: patch.notes !== undefined ? sanitizeText(patch.notes, 280) : existing.notes,
      updated_at: nowISO(),
      sync_status: userId ? 'pending' : 'local_only',
    };

    await db.shopping_list_items.put(updated);
    await enqueueSyncOperation(
      'shopping_list_items',
      updated.id,
      'UPSERT',
      updated as unknown as Record<string, unknown>,
      userId,
    );
    return updated;
  },

  async softDelete(id: string, userId: string | null): Promise<void> {
    const existing = await db.shopping_list_items.get(id);
    if (!existing) return;
    assertOwnership(existing.user_id, userId, 'artigo');

    const timestamp = nowISO();
    const deleted: ShoppingListItem = {
      ...existing,
      deleted_at: timestamp,
      updated_at: timestamp,
      sync_status: userId ? 'pending' : 'local_only',
    };
    await db.shopping_list_items.put(deleted);
    await enqueueSyncOperation(
      'shopping_list_items',
      deleted.id,
      'DELETE',
      deleted as unknown as Record<string, unknown>,
      userId,
    );
  },

  async computeListTotals(
    shoppingListId: string,
    userId: string | null,
  ): Promise<{
    totalEstimated: number;
    totalPurchased: number;
    itemsCount: number;
    purchasedCount: number;
  }> {
    const list = await db.shopping_lists.get(shoppingListId);
    if (!list || list.deleted_at || !isOwnedByUser(list.user_id, userId)) {
      return { totalEstimated: 0, totalPurchased: 0, itemsCount: 0, purchasedCount: 0 };
    }

    const items = await db.shopping_list_items
      .where('shopping_list_id')
      .equals(shoppingListId)
      .filter((i) => !i.deleted_at && isOwnedByUser(i.user_id, userId))
      .toArray();

    let totalEstimated = 0;
    let totalPurchased = 0;
    let purchasedCount = 0;

    for (const item of items) {
      const lineTotal = calculateLineTotal(item.quantity, item.unit_price);
      totalEstimated += lineTotal;
      if (item.is_purchased) {
        totalPurchased += lineTotal;
        purchasedCount += 1;
      }
    }

    return {
      totalEstimated: Math.round(totalEstimated * 100) / 100,
      totalPurchased: Math.round(totalPurchased * 100) / 100,
      itemsCount: items.length,
      purchasedCount,
    };
  },
};

export const favoriteRepo = {
  async add(input: {
    userId: string | null;
    productName: string;
    categoryId: string | null;
    defaultQuantity: number;
    defaultUnit: MeasurementUnit;
    defaultStore?: string;
    lastUnitPrice?: number | null;
    productId?: string | null;
  }): Promise<Favorite> {
    const cleanName = sanitizeText(input.productName, 140);
    const safeCategoryId = await validateCategoryAccess(input.categoryId, input.userId);
    const validatedProduct = await validateProductOwnership(input.productId, input.userId);

    const existing = await db.favorites
      .filter(
        (f) =>
          !f.deleted_at &&
          isOwnedByUser(f.user_id, input.userId) &&
          normalizeProductName(f.product_name) === normalizeProductName(cleanName),
      )
      .first();

    const timestamp = nowISO();
    if (existing) {
      const updated: Favorite = {
        ...existing,
        product_id: validatedProduct?.id ?? existing.product_id,
        default_quantity: sanitizePositiveNumber(input.defaultQuantity, 1),
        default_unit: input.defaultUnit,
        default_store: normalizeStoreName(input.defaultStore ?? existing.default_store),
        last_unit_price: input.lastUnitPrice ?? existing.last_unit_price,
        category_id: safeCategoryId ?? existing.category_id,
        updated_at: timestamp,
        sync_status: input.userId ? 'pending' : 'local_only',
      };
      await db.favorites.put(updated);
      await enqueueSyncOperation(
        'favorites',
        updated.id,
        'UPSERT',
        updated as unknown as Record<string, unknown>,
        input.userId,
      );
      return updated;
    }

    const fav: Favorite = {
      id: generateUUID(),
      user_id: input.userId,
      product_name: cleanName,
      product_id: validatedProduct?.id ?? null,
      category_id: safeCategoryId,
      default_quantity: sanitizePositiveNumber(input.defaultQuantity, 1),
      default_unit: input.defaultUnit,
      default_store: normalizeStoreName(input.defaultStore ?? 'Continente'),
      last_unit_price: sanitizeNullablePositiveNumber(input.lastUnitPrice ?? null),
      created_at: timestamp,
      updated_at: timestamp,
      deleted_at: null,
      sync_status: input.userId ? 'pending' : 'local_only',
    };
    await db.favorites.put(fav);
    await enqueueSyncOperation(
      'favorites',
      fav.id,
      'UPSERT',
      fav as unknown as Record<string, unknown>,
      input.userId,
    );
    return fav;
  },

  async softDelete(id: string, userId: string | null): Promise<void> {
    const existing = await db.favorites.get(id);
    if (!existing) return;
    assertOwnership(existing.user_id, userId, 'favorito');

    const timestamp = nowISO();
    const deleted: Favorite = {
      ...existing,
      deleted_at: timestamp,
      updated_at: timestamp,
      sync_status: userId ? 'pending' : 'local_only',
    };
    await db.favorites.put(deleted);
    await enqueueSyncOperation(
      'favorites',
      deleted.id,
      'DELETE',
      deleted as unknown as Record<string, unknown>,
      userId,
    );
  },
};

export const categoryRepo = {
  async createCustom(input: { userId: string | null; name: string; icon?: string }): Promise<Category> {
    const timestamp = nowISO();
    const cat: Category = {
      id: generateUUID(),
      user_id: input.userId,
      name: sanitizeText(input.name, 60),
      icon: sanitizeText(input.icon ?? 'Tag', 30) || 'Tag',
      is_system: false,
      created_at: timestamp,
      updated_at: timestamp,
      deleted_at: null,
      sync_status: input.userId ? 'pending' : 'local_only',
    };
    await db.categories.put(cat);
    await enqueueSyncOperation(
      'categories',
      cat.id,
      'UPSERT',
      cat as unknown as Record<string, unknown>,
      input.userId,
    );
    return cat;
  },

  async softDeleteCustom(id: string, userId: string | null): Promise<void> {
    const existing = await db.categories.get(id);
    if (!existing) return;
    if (existing.is_system) {
      throw new Error('Categorias de sistema não podem ser eliminadas.');
    }
    assertOwnership(existing.user_id, userId, 'categoria');

    const timestamp = nowISO();
    const deleted: Category = {
      ...existing,
      deleted_at: timestamp,
      updated_at: timestamp,
      sync_status: userId ? 'pending' : 'local_only',
    };
    await db.categories.put(deleted);
    await enqueueSyncOperation(
      'categories',
      deleted.id,
      'DELETE',
      deleted as unknown as Record<string, unknown>,
      userId,
    );
  },
};

export const preferencesRepo = {
  async update(
    id: string,
    patch: Partial<Pick<UserPreferences, 'currency' | 'language' | 'theme' | 'default_store'>>,
    userId: string | null,
  ): Promise<UserPreferences> {
    const existing = await db.user_preferences.get(id);
    if (existing) {
      assertOwnership(existing.user_id, userId, 'preferência');
    }

    const timestamp = nowISO();
    const updated: UserPreferences = {
      id: existing?.id ?? id,
      user_id: userId,
      language: patch.language ?? existing?.language ?? 'pt-PT',
      currency: patch.currency ?? existing?.currency ?? 'EUR',
      theme: patch.theme ?? existing?.theme ?? 'light',
      default_store:
        patch.default_store !== undefined
          ? normalizeStoreName(patch.default_store)
          : existing?.default_store ?? 'Continente',
      created_at: existing?.created_at ?? timestamp,
      updated_at: timestamp,
      sync_status: userId ? 'pending' : 'local_only',
    };
    await db.user_preferences.put(updated);
    await enqueueSyncOperation(
      'user_preferences',
      updated.id,
      'UPSERT',
      updated as unknown as Record<string, unknown>,
      userId,
    );
    return updated;
  },
};

export const historyRepo = {
  async recordCompletedShopping(input: {
    userId: string | null;
    shoppingListId: string;
    listName: string;
    storeName: string;
    itemsCount: number;
    totalAmount: number;
    currency: CurrencyCode;
    completedAt: string;
  }): Promise<ShoppingHistory> {
    const existing = await db.shopping_history
      .where('shopping_list_id')
      .equals(input.shoppingListId)
      .filter((h) => isOwnedByUser(h.user_id, input.userId))
      .first();

    const timestamp = nowISO();
    if (existing) {
      const updated: ShoppingHistory = {
        ...existing,
        total_amount: Math.round(input.totalAmount * 100) / 100,
        items_count: input.itemsCount,
        store_name: normalizeStoreName(input.storeName),
        completed_at: input.completedAt,
        updated_at: timestamp,
        sync_status: input.userId ? 'pending' : 'local_only',
      };
      await db.shopping_history.put(updated);
      await enqueueSyncOperation(
        'shopping_history',
        updated.id,
        'UPSERT',
        updated as unknown as Record<string, unknown>,
        input.userId,
      );
      return updated;
    }

    const record: ShoppingHistory = {
      id: generateUUID(),
      user_id: input.userId,
      shopping_list_id: input.shoppingListId,
      list_name_snapshot: sanitizeText(input.listName, 120),
      store_name: normalizeStoreName(input.storeName),
      items_count: input.itemsCount,
      completed_at: input.completedAt,
      total_amount: Math.round(input.totalAmount * 100) / 100,
      currency: input.currency,
      created_at: timestamp,
      updated_at: timestamp,
      sync_status: input.userId ? 'pending' : 'local_only',
    };
    await db.shopping_history.put(record);
    await enqueueSyncOperation(
      'shopping_history',
      record.id,
      'UPSERT',
      record as unknown as Record<string, unknown>,
      input.userId,
    );
    return record;
  },
};
