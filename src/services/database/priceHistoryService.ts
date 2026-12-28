import { generateUUID, nowISO } from '@/utils/uuid';
import { normalizeStoreName } from '@/utils/normalize';
import { calculateLineTotal } from '@/utils/priceCalculations';
import {
  sanitizeNonNegativeNumber,
  sanitizeNullablePositiveNumber,
  sanitizePositiveNumber,
  sanitizeText,
} from '@/utils/validation';
import { db } from './schema';
import {
  enqueueSyncOperation,
  findOrCreateProduct,
  historyRepo,
  shoppingListRepo,
} from './repositories';
import type {
  CurrencyCode,
  MeasurementUnit,
  ProductPriceHistory,
} from '@/types';

/**
 * Append-only Product Price History service.
 * Guarantees historical observations are NEVER overwritten or deleted during normal app use,
 * and uses deterministic idempotency keys to avoid duplicate observations on retries or reopened lists.
 */
export const priceHistoryService = {
  /**
   * Completes a shopping list and records immutable price observations ONLY for
   * confirmed purchased items with a positive unit price.
   */
  async completePurchaseAndRecordPrices(params: {
    shoppingListId: string;
    userId: string | null;
    storeName: string;
    purchaseDate?: string;
  }): Promise<{
    observationsCreated: number;
    observationsSkippedDuplicate: number;
    totalAmount: number;
    purchasedCount: number;
  }> {
    const list = await db.shopping_lists.get(params.shoppingListId);
    if (!list || list.deleted_at) {
      throw new Error('Lista de compras não encontrada.');
    }

    const items = await db.shopping_list_items
      .where('shopping_list_id')
      .equals(params.shoppingListId)
      .filter((i) => !i.deleted_at && i.is_purchased)
      .toArray();

    const completedAt = params.purchaseDate
      ? new Date(params.purchaseDate).toISOString()
      : nowISO();
    const fallbackStore = normalizeStoreName(params.storeName || list.store_name);

    let observationsCreated = 0;
    let observationsSkippedDuplicate = 0;
    let totalAmount = 0;

    for (const item of items) {
      totalAmount += calculateLineTotal(item.quantity, item.unit_price);

      // Only record valid price observations (> 0) for confirmed purchased items
      if (!Number.isFinite(item.unit_price) || item.unit_price <= 0) {
        continue;
      }

      const idempotencyKey = `purchase:${list.id}:${item.id}`;
      const existingObs = await db.product_price_history
        .where('idempotency_key')
        .equals(idempotencyKey)
        .first();

      if (existingObs) {
        observationsSkippedDuplicate += 1;
        continue;
      }

      const product =
        (item.product_id ? await db.products.get(item.product_id) : null) ??
        (await findOrCreateProduct({
          userId: params.userId,
          name: item.name,
          categoryId: item.category_id,
          defaultUnit: item.unit,
          packageSize: item.package_size,
          packageUnit: item.package_unit,
        }));

      const itemStore =
        item.store_name && item.store_name !== 'Não especificado'
          ? normalizeStoreName(item.store_name)
          : fallbackStore;

      const observation: ProductPriceHistory = {
        id: generateUUID(),
        product_id: product.id,
        user_id: params.userId,
        product_name_snapshot: item.name,
        store_name: itemStore,
        unit_price: item.unit_price,
        currency: list.currency,
        quantity: item.quantity,
        measurement_unit: item.unit,
        package_size: item.package_size,
        package_unit: item.package_unit,
        is_promotional: item.is_promotional,
        purchase_date: completedAt,
        source: 'purchase',
        idempotency_key: idempotencyKey,
        shopping_list_id: list.id,
        shopping_list_item_id: item.id,
        created_at: nowISO(),
        sync_status: params.userId ? 'pending' : 'local_only',
      };

      await db.product_price_history.put(observation);
      await enqueueSyncOperation(
        'product_price_history',
        observation.id,
        'UPSERT',
        observation as unknown as Record<string, unknown>,
        params.userId,
      );
      observationsCreated += 1;
    }

    await shoppingListRepo.update(
      list.id,
      {
        status: 'completed',
        store_name: fallbackStore,
        completed_at: completedAt,
      },
      params.userId,
    );

    await historyRepo.recordCompletedShopping({
      userId: params.userId,
      shoppingListId: list.id,
      listName: list.name,
      storeName: fallbackStore,
      itemsCount: items.length,
      totalAmount: Math.round(totalAmount * 100) / 100,
      currency: list.currency,
      completedAt,
    });

    return {
      observationsCreated,
      observationsSkippedDuplicate,
      totalAmount: Math.round(totalAmount * 100) / 100,
      purchasedCount: items.length,
    };
  },

  /**
   * Appends a manual historical price observation directly from the "Histórico de Preços" page.
   * Never overwrites existing observations.
   */
  async recordManualObservation(input: {
    userId: string | null;
    productName: string;
    brand?: string;
    categoryId?: string | null;
    storeName: string;
    unitPrice: number;
    currency: CurrencyCode;
    quantity?: number;
    measurementUnit: MeasurementUnit;
    packageSize?: number | null;
    packageUnit?: MeasurementUnit | null;
    isPromotional?: boolean;
    purchaseDate: string;
  }): Promise<ProductPriceHistory> {
    const cleanName = sanitizeText(input.productName, 140);
    if (!cleanName) {
      throw new Error('Indique o nome do produto.');
    }

    const price = sanitizeNonNegativeNumber(input.unitPrice, 0, 99999);
    if (price <= 0) {
      throw new Error('O preço unitário deve ser superior a zero.');
    }

    const qty = sanitizePositiveNumber(input.quantity ?? 1, 1, 9999);
    const pkgSize = sanitizeNullablePositiveNumber(input.packageSize ?? null);
    const pkgUnit = pkgSize ? input.packageUnit ?? null : null;
    const storeName = normalizeStoreName(sanitizeText(input.storeName, 80));
    const purchaseDate = input.purchaseDate
      ? new Date(input.purchaseDate).toISOString()
      : nowISO();

    const product = await findOrCreateProduct({
      userId: input.userId,
      name: cleanName,
      brand: input.brand,
      categoryId: input.categoryId ?? null,
      defaultUnit: input.measurementUnit,
      packageSize: pkgSize,
      packageUnit: pkgUnit,
    });

    const id = generateUUID();
    const observation: ProductPriceHistory = {
      id,
      product_id: product.id,
      user_id: input.userId,
      product_name_snapshot: cleanName,
      store_name: storeName,
      unit_price: Math.round(price * 1000) / 1000,
      currency: input.currency || 'EUR',
      quantity: qty,
      measurement_unit: input.measurementUnit,
      package_size: pkgSize,
      package_unit: pkgUnit,
      is_promotional: Boolean(input.isPromotional),
      purchase_date: purchaseDate,
      source: 'manual_observation',
      idempotency_key: `manual:${id}`,
      shopping_list_id: null,
      shopping_list_item_id: null,
      created_at: nowISO(),
      sync_status: input.userId ? 'pending' : 'local_only',
    };

    await db.product_price_history.put(observation);
    await enqueueSyncOperation(
      'product_price_history',
      observation.id,
      'UPSERT',
      observation as unknown as Record<string, unknown>,
      input.userId,
    );

    return observation;
  },
};
