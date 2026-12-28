import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_PREFERENCES_ID, SYSTEM_CATEGORIES } from '../src/config/constants';
import { db } from '../src/services/database/schema';
import { ensureDatabaseSeeded } from '../src/services/database/seed';
import {
  categoryRepo,
  favoriteRepo,
  findOrCreateProduct,
  getOrCreateUserPreferences,
  isOwnedByUser,
  preferencesRepo,
  productRepo,
  shoppingListItemRepo,
  shoppingListRepo,
} from '../src/services/database/repositories';
import { priceHistoryService } from '../src/services/database/priceHistoryService';
import {
  inspectLocalGuestData,
  migrateGuestDataToAccount,
} from '../src/services/sync/migrationService';
import {
  getPendingSyncCount,
  retryFailedSyncItems,
  runSyncCycle,
  SYNC_ORDER,
} from '../src/services/sync/syncEngine';
import {
  buildProductPriceSummary,
  buildSupermarketComparisonGroups,
  calculatePriceVariation,
} from '../src/utils/priceCalculations';
import { normalizeProductName } from '../src/utils/normalize';
import { generateUUID, nowISO } from '../src/utils/uuid';
import type { Product, ProductPriceHistory } from '../src/types';

type Row = Record<string, unknown>;

interface MockSupabaseOptions {
  activeUserId: string | null;
  dropVerifyOnceTables?: Set<string>;
  failUpsertOnceTables?: Set<string>;
}

/**
 * Lightweight in-memory Supabase mock faithful enough to verify:
 * - auth session validation
 * - FK-ordered upsert logs
 * - idempotency_key deduplication (ignoreDuplicates)
 * - partial persistence / read-back verification
 * - .eq / .or / .in filtering
 */
class MockCloudDB {
  tables = new Map<string, Row[]>();
  upsertOrder: string[] = [];
  private activeUserId: string | null;
  private dropVerifyOnceTables: Set<string>;
  private failUpsertOnceTables: Set<string>;

  constructor(options: MockSupabaseOptions) {
    this.activeUserId = options.activeUserId;
    this.dropVerifyOnceTables = options.dropVerifyOnceTables ?? new Set();
    this.failUpsertOnceTables = options.failUpsertOnceTables ?? new Set();
    for (const t of [...SYNC_ORDER, 'profiles']) {
      this.tables.set(t, []);
    }
  }

  setActiveUser(userId: string | null) {
    this.activeUserId = userId;
  }

  getRows(table: string): Row[] {
    return this.tables.get(table) ?? [];
  }

  seedRow(table: string, row: Row) {
    const arr = this.getRows(table);
    const idx = arr.findIndex((r) => r.id === row.id);
    if (idx >= 0) arr[idx] = { ...row };
    else arr.push({ ...row });
    this.tables.set(table, arr);
  }

  asClient(): SupabaseClient {
    const self = this;

    const client = {
      auth: {
        getSession: async () => ({
          data: {
            session: self.activeUserId ? { user: { id: self.activeUserId } } : null,
          },
          error: null,
        }),
      },
      from(tableName: string) {
        return {
          upsert: async (
            input: Row | Row[],
            opts?: { onConflict?: string; ignoreDuplicates?: boolean },
          ) => {
            self.upsertOrder.push(tableName);

            if (self.failUpsertOnceTables.has(tableName)) {
              self.failUpsertOnceTables.delete(tableName);
              return { error: { message: `Simulated transient failure on ${tableName}` } };
            }

            const rows = Array.isArray(input) ? input : [input];
            const store = self.getRows(tableName);
            const conflictCol = opts?.onConflict ?? 'id';
            const ignoreDup = Boolean(opts?.ignoreDuplicates);

            for (const rawRow of rows) {
              const row = { ...rawRow };
              const existingIdx = store.findIndex((r) => r[conflictCol] === row[conflictCol]);
              if (existingIdx >= 0) {
                if (!ignoreDup) {
                  store[existingIdx] = row;
                }
              } else {
                store.push(row);
              }
            }
            self.tables.set(tableName, store);
            return { error: null };
          },
          select(columns?: string) {
            const filters: Array<(row: Row) => boolean> = [];
            let simulateDropVerify = false;

            const execute = async () => {
              let rows = self.getRows(tableName).filter((r) => filters.every((fn) => fn(r)));
              if (simulateDropVerify && rows.length > 0) {
                // Simulate one unpersisted row on first read-back check
                rows = rows.slice(0, rows.length - 1);
              }
              if (columns && columns !== '*') {
                const cols = columns.split(',').map((c) => c.trim());
                rows = rows.map((r) => {
                  const projected: Row = {};
                  for (const c of cols) projected[c] = r[c];
                  return projected;
                });
              }
              return { data: rows, error: null };
            };

            const builder = {
              eq(col: string, val: unknown) {
                filters.push((r) => (r[col] ?? null) === val);
                return builder;
              },
              in(col: string, vals: unknown[]) {
                const set = new Set(vals);
                filters.push((r) => set.has(r[col]));
                if (self.dropVerifyOnceTables.has(tableName)) {
                  self.dropVerifyOnceTables.delete(tableName);
                  simulateDropVerify = true;
                }
                return builder;
              },
              or(expr: string) {
                // Supports simple "user_id.eq.<id>,is_system.eq.true"
                const parts = expr.split(',');
                filters.push((r) =>
                  parts.some((p) => {
                    const [col, op, val] = p.split('.');
                    if (op !== 'eq') return false;
                    if (val === 'true') return r[col] === true;
                    if (val === 'false') return r[col] === false;
                    return r[col] === val;
                  }),
                );
                return builder;
              },
              then<TResult1 = { data: Row[]; error: null }>(
                onfulfilled?: ((value: { data: Row[]; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
              ) {
                return execute().then(onfulfilled);
              },
            };

            return builder;
          },
        };
      },
    };

    return client as unknown as SupabaseClient;
  }
}

async function resetDb() {
  await Promise.all([
    db.profiles.clear(),
    db.categories.clear(),
    db.shopping_lists.clear(),
    db.shopping_list_items.clear(),
    db.favorites.clear(),
    db.shopping_history.clear(),
    db.user_preferences.clear(),
    db.products.clear(),
    db.product_price_history.clear(),
    db.sync_queue.clear(),
    db.app_meta.clear(),
  ]);
  await ensureDatabaseSeeded();
}

async function main() {
  const USER_A = '11111111-1111-4111-8111-111111111111';
  const USER_B = '22222222-2222-4222-8222-222222222222';
  const catMercearia = SYSTEM_CATEGORIES[4].id;

  const results: Array<{ id: string; name: string; status: 'PASS' | 'FAIL'; detail?: string }> = [];

  async function runScenario(id: string, name: string, fn: () => Promise<void>) {
    try {
      await fn();
      results.push({ id, name, status: 'PASS' });
      console.log(`[PASS] ${id}: ${name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      results.push({ id, name, status: 'FAIL', detail: msg });
      console.error(`[FAIL] ${id}: ${name} -> ${msg}`);
    }
  }

  // SCENARIO A: Guest mode creates lists, items, products, price history, preferences
  await resetDb();
  const cloud = new MockCloudDB({ activeUserId: null });
  let guestListId = '';
  let guestProductId = '';

  await runScenario('A', 'Modo convidado cria listas, produtos, preços e preferências locais', async () => {
    const guestPrefs = await getOrCreateUserPreferences(null);
    assert.equal(guestPrefs.id, DEFAULT_PREFERENCES_ID);
    assert.equal(guestPrefs.user_id, null);
    await preferencesRepo.update(guestPrefs.id, { theme: 'dark', default_store: 'Lidl' }, null);

    const list = await shoppingListRepo.create({
      userId: null,
      name: 'Compras Convidado',
      budget: 50,
      currency: 'EUR',
      storeName: 'Lidl',
    });
    guestListId = list.id;
    assert.equal(list.user_id, null);
    assert.equal(list.sync_status, 'local_only');

    const item = await shoppingListItemRepo.add({
      userId: null,
      shoppingListId: list.id,
      name: 'Azeite Virgem Extra',
      brand: 'Gallo',
      quantity: 1,
      unit: 'un',
      unitPrice: 8.49,
      packageSize: 750,
      packageUnit: 'ml',
      storeName: 'Lidl',
      categoryId: catMercearia,
    });
    assert.equal(item.user_id, null);
    assert.equal(item.brand, 'Gallo');
    assert.ok(item.product_id);
    guestProductId = item.product_id!;

    const obs = await priceHistoryService.recordManualObservation({
      userId: null,
      productName: 'Azeite Virgem Extra',
      brand: 'Gallo',
      categoryId: catMercearia,
      storeName: 'Continente',
      unitPrice: 8.99,
      currency: 'EUR',
      quantity: 1,
      measurementUnit: 'un',
      packageSize: 750,
      packageUnit: 'ml',
      purchaseDate: '2026-12-01',
    });
    assert.equal(obs.user_id, null);
    assert.equal(obs.brand_snapshot, 'Gallo');
    assert.equal(obs.product_id, guestProductId);

    const summary = await inspectLocalGuestData();
    assert.equal(summary.lists, 1);
    assert.equal(summary.items, 1);
    assert.equal(summary.products, 1);
    assert.equal(summary.priceObservations, 1);
    assert.equal((await getPendingSyncCount(null)).queued, 0);
  });

  // SCENARIO B: Guest-to-Account Migration with partial failure verification & safe resume
  await runScenario('B', 'Migração convidado→conta verifica IDs, preserva prefs guest e é retomável', async () => {
    cloud.setActiveUser(USER_A);

    // Add a second guest price observation so partial read-back drop triggers resumability
    await priceHistoryService.recordManualObservation({
      userId: null,
      productName: 'Azeite Virgem Extra',
      brand: 'Gallo',
      categoryId: catMercearia,
      storeName: 'Mercadona',
      unitPrice: 7.99,
      currency: 'EUR',
      quantity: 1,
      measurementUnit: 'un',
      packageSize: 750,
      packageUnit: 'ml',
      purchaseDate: '2026-12-05',
    });

    const partialCloud = new MockCloudDB({
      activeUserId: USER_A,
      dropVerifyOnceTables: new Set(['product_price_history']),
    });

    // First attempt: 1 price observation fails verification -> remains local/guest (resumable)
    const firstAttempt = await migrateGuestDataToAccount(USER_A, {
      supabaseClient: partialCloud.asClient(),
    });
    assert.equal(firstAttempt.success, false);
    assert.equal(firstAttempt.resumable, true);
    assert.equal(firstAttempt.missingByTable.product_price_history, 1);
    assert.equal(firstAttempt.verifiedByTable.shopping_lists, 1);

    const guestPrefsAfterFirst = await db.user_preferences.get(DEFAULT_PREFERENCES_ID);
    assert.equal(guestPrefsAfterFirst?.user_id, null, 'Guest DEFAULT_PREFERENCES_ID must remain user_id=null');
    assert.equal(guestPrefsAfterFirst?.theme, 'dark');

    // Second attempt (resume): completes remaining observation cleanly without duplicates
    const secondAttempt = await migrateGuestDataToAccount(USER_A, {
      supabaseClient: partialCloud.asClient(),
    });
    assert.equal(secondAttempt.success, true);
    assert.equal(secondAttempt.resumable, false);
    assert.equal(partialCloud.getRows('shopping_lists').length, 1);
    assert.equal(partialCloud.getRows('product_price_history').length, 2);

    // Ensure User A received their own dedicated preferences row (not DEFAULT_PREFERENCES_ID)
    const userAPrefs = await db.user_preferences.filter((p) => p.user_id === USER_A).first();
    assert.ok(userAPrefs);
    assert.notEqual(userAPrefs!.id, DEFAULT_PREFERENCES_ID);
    assert.equal(userAPrefs!.theme, 'dark');

    // Migrated list preserved its original UUID
    const migratedList = await db.shopping_lists.get(guestListId);
    assert.equal(migratedList?.user_id, USER_A);
    assert.equal(migratedList?.sync_status, 'synced');

    // Ensure cloud reference for USER_A has the migrated records for later sync tests
    for (const t of SYNC_ORDER) {
      for (const r of partialCloud.getRows(t)) {
        cloud.seedRow(t, r);
      }
    }
  });

  // SCENARIO C: Logout User A preserves local data -> Login User B isolates preferences
  await runScenario('C', 'Logout preserva dados de A e login de B isola preferências', async () => {
    // Records belonging to A remain in IndexedDB after logout
    const userAListsAfterLogout = await db.shopping_lists
      .filter((l) => isOwnedByUser(l.user_id, USER_A))
      .toArray();
    assert.equal(userAListsAfterLogout.length, 1);

    // User B logs in and creates their own preferences & list
    const userBPrefs = await getOrCreateUserPreferences(USER_B);
    assert.equal(userBPrefs.user_id, USER_B);
    assert.notEqual(userBPrefs.id, DEFAULT_PREFERENCES_ID);
    await preferencesRepo.update(userBPrefs.id, { theme: 'light', currency: 'USD' }, USER_B);

    const userAPrefsCheck = await db.user_preferences.filter((p) => p.user_id === USER_A).first();
    assert.equal(userAPrefsCheck?.theme, 'dark', 'User B preferences must not affect User A');

    const userBCat = await categoryRepo.createCustom({ userId: USER_B, name: 'Biológicos B' });
    const userBList = await shoppingListRepo.create({
      userId: USER_B,
      name: 'Lista Privada B',
      budget: 100,
      currency: 'EUR',
      storeName: 'Auchan',
    });
    assert.equal(userBCat.user_id, USER_B);
    assert.equal(userBList.user_id, USER_B);
  });

  // SCENARIO D: User B cannot see, mutate, delete, or reference User A's records
  await runScenario('D', 'Utilizador B não vê nem altera dados privados de A', async () => {
    const visibleToB = await db.shopping_lists
      .filter((l) => !l.deleted_at && isOwnedByUser(l.user_id, USER_B))
      .toArray();
    assert.equal(visibleToB.length, 1);
    assert.equal(visibleToB[0].name, 'Lista Privada B');

    const obsVisibleToB = await db.product_price_history
      .filter((o) => isOwnedByUser(o.user_id, USER_B))
      .toArray();
    assert.equal(obsVisibleToB.length, 0);

    // Ownership checks block cross-user mutations & product references
    await assert.rejects(() =>
      shoppingListRepo.update(guestListId, { name: 'Hackeado' }, USER_B),
    );
    await assert.rejects(() => shoppingListRepo.softDelete(guestListId, USER_B));
    await assert.rejects(() =>
      productRepo.softDelete(guestProductId, USER_B),
    );
    // Manual observation by User B creates/matches User B's own product, NEVER User A's product
    const obsB = await priceHistoryService.recordManualObservation({
      userId: USER_B,
      productName: 'Azeite Virgem Extra',
      brand: 'Gallo',
      storeName: 'Lidl',
      unitPrice: 5,
      currency: 'EUR',
      quantity: 1,
      measurementUnit: 'un',
      packageSize: 750,
      packageUnit: 'ml',
      purchaseDate: '2026-12-06',
    });
    assert.notEqual(obsB.product_id, guestProductId, 'User B observation must never link to User A product');

    // Favorites created by B cannot link to A's product
    await assert.rejects(() =>
      favoriteRepo.add({
        userId: USER_B,
        productName: 'Azeite Virgem Extra',
        categoryId: catMercearia,
        defaultQuantity: 1,
        defaultUnit: 'un',
        defaultStore: 'Lidl',
        lastUnitPrice: 8,
        productId: guestProductId,
      }),
    );

    // System categories stay readable for B
    const catsB = await db.categories
      .filter((c) => !c.deleted_at && (c.is_system || isOwnedByUser(c.user_id, USER_B)))
      .toArray();
    assert.ok(catsB.some((c) => c.is_system));
    assert.ok(catsB.some((c) => c.name === 'Biológicos B'));
  });

  // SCENARIO E: Returning to Guest Mode hides ALL authenticated records
  await runScenario('E', 'Regresso ao modo convidado oculta todos os registos autenticados', async () => {
    const guestLists = await db.shopping_lists
      .filter((l) => !l.deleted_at && isOwnedByUser(l.user_id, null))
      .toArray();
    const guestProducts = await db.products
      .filter((p) => !p.deleted_at && isOwnedByUser(p.user_id, null))
      .toArray();
    const guestObs = await db.product_price_history
      .filter((o) => isOwnedByUser(o.user_id, null))
      .toArray();
    const guestCats = await db.categories
      .filter((c) => !c.deleted_at && (c.is_system || isOwnedByUser(c.user_id, null)))
      .toArray();

    assert.equal(guestLists.length, 0);
    assert.equal(guestProducts.length, 0);
    assert.equal(guestObs.length, 0);
    assert.equal(guestCats.length, SYSTEM_CATEGORIES.length);
  });

  // SCENARIO F: Same product name + different brand do NOT match
  await runScenario('F', 'Produtos com mesmo nome e marcas distintas não são fundidos', async () => {
    const prodGallo = await findOrCreateProduct({
      userId: USER_B,
      name: 'Azeite Virgem Extra',
      brand: 'Gallo',
      defaultUnit: 'un',
      packageSize: 750,
      packageUnit: 'ml',
    });
    const prodOliveira = await findOrCreateProduct({
      userId: USER_B,
      name: 'Azeite Virgem Extra',
      brand: 'Oliveira da Serra',
      defaultUnit: 'un',
      packageSize: 750,
      packageUnit: 'ml',
    });
    const prodGalloAgain = await findOrCreateProduct({
      userId: USER_B,
      name: 'azeite virgem extra',
      brand: 'GALLO',
      defaultUnit: 'un',
      packageSize: 750,
      packageUnit: 'ml',
    });

    assert.notEqual(prodGallo.id, prodOliveira.id);
    assert.equal(prodGallo.id, prodGalloAgain.id);
    assert.notEqual(prodGallo.id, guestProductId, 'User B product must never reuse User A product');
  });

  // SCENARIO G: EUR vs USD are never directly compared
  await runScenario('G', 'EUR e USD nunca são comparados diretamente sem conversão', async () => {
    const crossCurrencyDiff = calculatePriceVariation(10, 8, {
      currentCurrency: 'USD',
      previousCurrency: 'EUR',
    });
    assert.equal(crossCurrencyDiff.absoluteDiff, null);
    assert.equal(crossCurrencyDiff.percentageDiff, null);
    assert.equal(crossCurrencyDiff.trend, 'initial');

    const prod: Product = {
      id: generateUUID(),
      user_id: USER_B,
      name: 'Café Teste',
      normalized_name: normalizeProductName('Café Teste'),
      brand: 'Delta',
      category_id: catMercearia,
      default_unit: 'un',
      package_size: 250,
      package_unit: 'g',
      created_at: nowISO(),
      updated_at: nowISO(),
      deleted_at: null,
      sync_status: 'local_only',
    };
    const obsList: ProductPriceHistory[] = [
      {
        id: generateUUID(),
        product_id: prod.id,
        user_id: USER_B,
        product_name_snapshot: prod.name,
        brand_snapshot: 'Delta',
        store_name: 'Continente',
        unit_price: 4.0,
        currency: 'EUR',
        quantity: 1,
        measurement_unit: 'un',
        package_size: 250,
        package_unit: 'g',
        is_promotional: false,
        purchase_date: '2026-12-01T10:00:00.000Z',
        source: 'manual_observation',
        idempotency_key: 'g-1',
        shopping_list_id: null,
        shopping_list_item_id: null,
        created_at: '2026-12-01T10:00:00.000Z',
        sync_status: 'local_only',
      },
      {
        id: generateUUID(),
        product_id: prod.id,
        user_id: USER_B,
        product_name_snapshot: prod.name,
        brand_snapshot: 'Delta',
        store_name: 'Online US',
        unit_price: 5.5,
        currency: 'USD',
        quantity: 1,
        measurement_unit: 'un',
        package_size: 250,
        package_unit: 'g',
        is_promotional: false,
        purchase_date: '2026-12-02T10:00:00.000Z',
        source: 'manual_observation',
        idempotency_key: 'g-2',
        shopping_list_id: null,
        shopping_list_item_id: null,
        created_at: '2026-12-02T10:00:00.000Z',
        sync_status: 'local_only',
      },
    ];

    const groups = buildSupermarketComparisonGroups(obsList);
    assert.equal(groups.length, 2);
    assert.deepEqual(
      new Set(groups.map((g) => g.currency)),
      new Set(['EUR', 'USD']),
    );
    const summary = buildProductPriceSummary(prod, obsList)!;
    assert.equal(summary.hasIncomparableObservations, true);
    assert.ok(summary.incomparableReasons.some((r) => r.includes('Moedas diferentes')));
    assert.equal(summary.comparableObservationCount, 1);
  });

  // SCENARIO H: Different package sizes stay separated & zero/invalid prices excluded
  await runScenario('H', 'Tamanhos distintos ficam separados e preços zero são excluídos dos rankings', async () => {
    const prodId = generateUUID();
    const obsList: ProductPriceHistory[] = [
      {
        id: generateUUID(),
        product_id: prodId,
        user_id: USER_B,
        product_name_snapshot: 'Arroz',
        brand_snapshot: 'Cigala',
        store_name: 'Lidl',
        unit_price: 1.5,
        currency: 'EUR',
        quantity: 1,
        measurement_unit: 'un',
        package_size: 1,
        package_unit: 'kg',
        is_promotional: false,
        purchase_date: '2026-12-01T10:00:00.000Z',
        source: 'manual_observation',
        idempotency_key: 'h-1',
        shopping_list_id: null,
        shopping_list_item_id: null,
        created_at: '2026-12-01T10:00:00.000Z',
        sync_status: 'local_only',
      },
      {
        id: generateUUID(),
        product_id: prodId,
        user_id: USER_B,
        product_name_snapshot: 'Arroz',
        brand_snapshot: 'Cigala',
        store_name: 'Continente',
        unit_price: 0,
        currency: 'EUR',
        quantity: 1,
        measurement_unit: 'un',
        package_size: 1,
        package_unit: 'kg',
        is_promotional: false,
        purchase_date: '2026-12-02T10:00:00.000Z',
        source: 'manual_observation',
        idempotency_key: 'h-2',
        shopping_list_id: null,
        shopping_list_item_id: null,
        created_at: '2026-12-02T10:00:00.000Z',
        sync_status: 'local_only',
      },
      {
        id: generateUUID(),
        product_id: prodId,
        user_id: USER_B,
        product_name_snapshot: 'Arroz',
        brand_snapshot: 'Cigala',
        store_name: 'Pingo Doce',
        unit_price: 1.0,
        currency: 'EUR',
        quantity: 1,
        measurement_unit: 'un',
        package_size: 500,
        package_unit: 'g',
        is_promotional: false,
        purchase_date: '2026-12-03T10:00:00.000Z',
        source: 'manual_observation',
        idempotency_key: 'h-3',
        shopping_list_id: null,
        shopping_list_item_id: null,
        created_at: '2026-12-03T10:00:00.000Z',
        sync_status: 'local_only',
      },
    ];

    const groups = buildSupermarketComparisonGroups(obsList);
    assert.equal(groups.length, 2);

    const group1kg = groups.find((g) => g.packageSize === 1)!;
    assert.equal(group1kg.excludedZeroCount, 1);
    assert.equal(group1kg.rows.length, 1);
    assert.equal(group1kg.rows[0].storeName, 'Lidl');
    assert.equal(group1kg.rows[0].isCheapest, false, 'Single valid store must not be flagged cheapest');
    assert.equal(group1kg.rows[0].isMostExpensive, false);

    const group500g = groups.find((g) => g.packageSize === 500)!;
    assert.equal(group500g.rows.length, 1);
    assert.equal(group500g.rows[0].normalizedPrice?.value, 2);
    assert.equal(group500g.rows[0].normalizedPrice?.baseUnit, 'kg');
  });

  // SCENARIO I: Soft-deleting a product preserves historical price observations & summary
  await runScenario('I', 'Eliminar produto (soft delete) preserva histórico de preços e resumo arquivado', async () => {
    const obsBefore = await db.product_price_history
      .filter((o) => o.product_id === guestProductId && isOwnedByUser(o.user_id, USER_A))
      .toArray();
    assert.ok(obsBefore.length >= 2);

    await productRepo.softDelete(guestProductId, USER_A);
    const prodAfter = await db.products.get(guestProductId);
    assert.ok(prodAfter?.deleted_at);

    const obsAfter = await db.product_price_history
      .filter((o) => o.product_id === guestProductId && isOwnedByUser(o.user_id, USER_A))
      .toArray();
    assert.equal(obsAfter.length, obsBefore.length);

    const summary = buildProductPriceSummary(prodAfter!, obsAfter, { isProductArchived: true })!;
    assert.equal(summary.isProductArchived, true);
    assert.equal(summary.observationCount, obsAfter.length);
  });

  // SCENARIO J: Offline edits queue, stale processing resets, FK push order & LWW protects newer pending edit
  await runScenario('J', 'Sync offline→online respeita ordem FK, recupera processing e protege edição local pendente', async () => {
    cloud.setActiveUser(USER_A);
    cloud.upsertOrder = [];

    // 1. Offline edit returns 'offline' without losing queue
    const offlineList = await shoppingListRepo.create({
      userId: USER_A,
      name: 'Lista Offline A',
      budget: 40,
      currency: 'EUR',
      storeName: 'Continente',
    });
    const offlineItem = await shoppingListItemRepo.add({
      userId: USER_A,
      shoppingListId: offlineList.id,
      name: 'Leite Offline',
      brand: 'Mimosa',
      quantity: 2,
      unit: 'L',
      unitPrice: 0.9,
      packageSize: 1,
      packageUnit: 'L',
      storeName: 'Continente',
      categoryId: catMercearia,
    });
    const offRes = await runSyncCycle(USER_A, {
      supabaseClient: cloud.asClient(),
      isOnlineOverride: false,
    });
    assert.equal(offRes.status, 'offline');

    // Simulate a stale 'processing' item left by an interrupted cycle
    const listQueueItem = await db.sync_queue
      .where('entity_id')
      .equals(offlineList.id)
      .first();
    assert.ok(listQueueItem);
    await db.sync_queue.update(listQueueItem!.id, { status: 'processing' });

    // Seed an OLDER cloud version of offlineList to prove local pending edit wins LWW
    cloud.seedRow('shopping_lists', {
      id: offlineList.id,
      user_id: USER_A,
      name: 'Versão Antiga Cloud',
      budget: 10,
      currency: 'EUR',
      status: 'active',
      store_name: 'Continente',
      completed_at: null,
      created_at: '2020-01-01T00:00:00.000Z',
      updated_at: '2020-01-01T00:00:00.000Z',
      deleted_at: null,
    });

    // Sync comes back online -> pushes in FK order (products -> shopping_lists -> shopping_list_items)
    const onlineRes = await runSyncCycle(USER_A, {
      supabaseClient: cloud.asClient(),
      isOnlineOverride: true,
    });
    assert.equal(onlineRes.status, 'synced');
    assert.ok(onlineRes.pushedCount >= 3);

    const prodIdx = cloud.upsertOrder.indexOf('products');
    const listIdx = cloud.upsertOrder.indexOf('shopping_lists');
    const itemIdx = cloud.upsertOrder.indexOf('shopping_list_items');
    assert.ok(prodIdx >= 0 && listIdx > prodIdx && itemIdx > listIdx, `Expected FK order, got ${cloud.upsertOrder.join(',')}`);

    const localListAfter = await db.shopping_lists.get(offlineList.id);
    assert.equal(localListAfter?.name, 'Lista Offline A');
    assert.equal(localListAfter?.sync_status, 'synced');

    // Now test strictly newer local pending edit vs slightly older cloud row
    await shoppingListRepo.update(offlineList.id, { name: 'Edição Local Mais Recente' }, USER_A);
    const localTs = (await db.shopping_lists.get(offlineList.id))!.updated_at;
    const olderCloudTs = new Date(new Date(localTs).getTime() - 60000).toISOString();
    cloud.seedRow('shopping_lists', {
      id: offlineList.id,
      user_id: USER_A,
      name: 'Cloud Desatualizada',
      budget: 40,
      currency: 'EUR',
      status: 'active',
      store_name: 'Continente',
      completed_at: null,
      created_at: offlineList.created_at,
      updated_at: olderCloudTs,
      deleted_at: null,
    });

    await runSyncCycle(USER_A, { supabaseClient: cloud.asClient(), isOnlineOverride: true });
    assert.equal((await db.shopping_lists.get(offlineList.id))?.name, 'Edição Local Mais Recente');

    // Soft-delete item exists and syncs cleanly
    await shoppingListItemRepo.softDelete(offlineItem.id, USER_A);
    await runSyncCycle(USER_A, { supabaseClient: cloud.asClient(), isOnlineOverride: true });
    const cloudItem = cloud.getRows('shopping_list_items').find((r) => r.id === offlineItem.id);
    assert.ok(cloudItem?.deleted_at);
  });

  // SCENARIO K: Interrupted sync does not duplicate append-only price observations
  await runScenario('K', 'Sync interrompido e repetido não duplica observações de preço', async () => {
    cloud.setActiveUser(USER_A);
    const obsCountBeforeCloud = cloud.getRows('product_price_history').length;
    const obsCountBeforeLocal = await db.product_price_history
      .filter((o) => isOwnedByUser(o.user_id, USER_A))
      .count();

    const newObs = await priceHistoryService.recordManualObservation({
      userId: USER_A,
      productName: 'Arroz Agulha',
      brand: 'Cigala',
      categoryId: catMercearia,
      storeName: 'Pingo Doce',
      unitPrice: 1.49,
      currency: 'EUR',
      quantity: 1,
      measurementUnit: 'kg',
      packageSize: 1,
      packageUnit: 'kg',
      purchaseDate: '2026-12-10',
    });

    // Simulate cloud failing after receiving price observation on a second sync retry
    const retryCloud = new MockCloudDB({
      activeUserId: USER_A,
      failUpsertOnceTables: new Set(['product_price_history']),
    });
    for (const t of SYNC_ORDER) {
      for (const r of cloud.getRows(t)) retryCloud.seedRow(t, r);
    }

    const failedSync = await runSyncCycle(USER_A, {
      supabaseClient: retryCloud.asClient(),
      isOnlineOverride: true,
    });
    assert.equal(failedSync.status, 'error');
    assert.ok((await getPendingSyncCount(USER_A)).queued >= 1);

    // Retry sync -> succeeds and writes exactly ONE record despite retrying
    const recoveredSync = await runSyncCycle(USER_A, {
      supabaseClient: retryCloud.asClient(),
      isOnlineOverride: true,
    });
    assert.equal(recoveredSync.status, 'synced');

    // Push a duplicate payload with the exact same idempotency_key manually
    await db.sync_queue.put({
      id: generateUUID(),
      entity_type: 'product_price_history',
      entity_id: newObs.id,
      operation: 'UPSERT',
      payload: { ...newObs, id: generateUUID() },
      user_id: USER_A,
      attempts: 0,
      max_attempts: 5,
      last_error: null,
      created_at: nowISO(),
      next_retry_at: new Date(0).toISOString(),
      status: 'queued',
    });

    await runSyncCycle(USER_A, {
      supabaseClient: retryCloud.asClient(),
      isOnlineOverride: true,
    });

    const obsCountAfterCloud = retryCloud.getRows('product_price_history').length;
    const obsCountAfterLocal = await db.product_price_history
      .filter((o) => isOwnedByUser(o.user_id, USER_A))
      .count();

    assert.equal(obsCountAfterCloud, obsCountBeforeCloud + 1);
    assert.equal(obsCountAfterLocal, obsCountBeforeLocal + 1);
  });

  // EXTRA SECURITY SCENARIO: Cross-user queue rejection & retryFailedSyncItems isolation
  await runScenario('SEC', 'Fila rejeita payload de outra conta e retryFailedSyncItems é isolado por utilizador', async () => {
    const failedBId = generateUUID();
    await db.sync_queue.put({
      id: failedBId,
      entity_type: 'shopping_lists',
      entity_id: generateUUID(),
      operation: 'UPSERT',
      payload: { id: generateUUID(), user_id: USER_B, name: 'B List' },
      user_id: USER_B,
      attempts: 5,
      max_attempts: 5,
      last_error: 'network',
      created_at: nowISO(),
      next_retry_at: nowISO(),
      status: 'failed',
    });

    const tamperedAId = generateUUID();
    await db.sync_queue.put({
      id: tamperedAId,
      entity_type: 'shopping_lists',
      entity_id: generateUUID(),
      operation: 'UPSERT',
      payload: { id: generateUUID(), user_id: USER_B, name: 'Tampered' },
      user_id: USER_A,
      attempts: 0,
      max_attempts: 5,
      last_error: null,
      created_at: new Date(0).toISOString(),
      next_retry_at: new Date(0).toISOString(),
      status: 'queued',
    });

    cloud.setActiveUser(USER_A);
    const res = await retryFailedSyncItems(USER_A, {
      supabaseClient: cloud.asClient(),
      isOnlineOverride: true,
    });

    assert.equal(res.rejectedCount, 1);
    assert.equal((await db.sync_queue.get(tamperedAId))?.status, 'failed');
    assert.equal(
      (await db.sync_queue.get(failedBId))?.status,
      'failed',
      'User A retry must NEVER touch User B failed queue items',
    );
    assert.equal((await db.sync_queue.get(failedBId))?.attempts, 5);
  });

  const failed = results.filter((r) => r.status === 'FAIL');
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} scenarios passed.`);
  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
