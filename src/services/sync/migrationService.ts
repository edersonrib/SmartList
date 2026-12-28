import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/config/supabase';
import { DEFAULT_PREFERENCES_ID } from '@/config/constants';
import { db } from '@/services/database/schema';
import { getOrCreateUserPreferences } from '@/services/database/repositories';
import { isValidUUID } from '@/utils/validation';
import { nowISO } from '@/utils/uuid';

export interface GuestDataSummary {
  categories: number;
  lists: number;
  items: number;
  products: number;
  priceObservations: number;
  favorites: number;
  history: number;
  totalRecords: number;
}

export interface MigrationResult {
  success: boolean;
  migratedCount: number;
  skippedCount: number;
  resumable: boolean;
  verifiedByTable: Record<string, number>;
  missingByTable: Record<string, number>;
  error: string | null;
}

export interface MigrationOptions {
  supabaseClient?: SupabaseClient | null;
}

const CHUNK_SIZE = 100;

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Counts local guest records (`user_id === null`) eligible for safe migration to an account.
 */
export async function inspectLocalGuestData(): Promise<GuestDataSummary> {
  const [categories, lists, items, products, obs, favorites, history] = await Promise.all([
    db.categories.filter((r) => r.user_id === null && !r.is_system && !r.deleted_at).count(),
    db.shopping_lists.filter((r) => r.user_id === null && !r.deleted_at).count(),
    db.shopping_list_items.filter((r) => r.user_id === null && !r.deleted_at).count(),
    db.products.filter((r) => r.user_id === null && !r.deleted_at).count(),
    db.product_price_history.filter((r) => r.user_id === null).count(),
    db.favorites.filter((r) => r.user_id === null && !r.deleted_at).count(),
    db.shopping_history.filter((r) => r.user_id === null).count(),
  ]);

  return {
    categories,
    lists,
    items,
    products,
    priceObservations: obs,
    favorites,
    history,
    totalRecords: categories + lists + items + products + obs + favorites + history,
  };
}

/**
 * Fetches existing persisted keys from Supabase for exact ID-by-ID verification.
 */
async function fetchPersistedValues(
  supabase: SupabaseClient,
  tableName: string,
  column: 'id' | 'idempotency_key',
  expectedValues: string[],
  authenticatedUserId: string,
): Promise<Set<string>> {
  const persisted = new Set<string>();
  if (expectedValues.length === 0) return persisted;

  for (const chunk of chunkArray(expectedValues, CHUNK_SIZE)) {
    const { data, error } = await supabase
      .from(tableName)
      .select(column)
      .eq('user_id', authenticatedUserId)
      .in(column, chunk);
    if (error) {
      throw new Error(`Falha ao verificar ${tableName}: ${error.message}`);
    }
    for (const row of (data ?? []) as unknown as Record<string, unknown>[]) {
      const val = row[column];
      if (typeof val === 'string' && val.length > 0) {
        persisted.add(val);
      }
    }
  }

  return persisted;
}

/**
 * Safe, ID-verified, resumable Guest-to-Account Migration:
 * 1. Verify authenticated user session
 * 2. Read ONLY local guest records (`user_id === null`) — never touches other accounts
 * 3. Validate UUIDs & relational ownership links before uploading
 * 4. Clone guest preferences into a dedicated per-user row (leaves DEFAULT_PREFERENCES_ID intact)
 * 5. Upload in foreign-key dependency order preserving original entity UUIDs
 * 6. Verify EVERY migrated entity by comparing expected vs. persisted IDs/idempotency_keys
 * 7. Mark ONLY individually verified local records as owned + synced (resumable on failure)
 */
export async function migrateGuestDataToAccount(
  authenticatedUserId: string,
  options?: MigrationOptions,
): Promise<MigrationResult> {
  const supabase =
    options?.supabaseClient !== undefined ? options.supabaseClient : getSupabaseClient();
  const emptyResult: MigrationResult = {
    success: false,
    migratedCount: 0,
    skippedCount: 0,
    resumable: false,
    verifiedByTable: {},
    missingByTable: {},
    error: null,
  };

  if (!supabase) {
    return { ...emptyResult, error: 'Supabase não está configurado neste ambiente.' };
  }

  // Step 1: Verify active session matches target account
  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  if (sessionErr || sessionData.session?.user.id !== authenticatedUserId) {
    return {
      ...emptyResult,
      error: sessionErr?.message ?? 'Autenticação necessária para migrar os dados locais.',
    };
  }

  let migratedCount = 0;
  let skippedCount = 0;
  const verifiedByTable: Record<string, number> = {};
  const missingByTable: Record<string, number> = {};

  try {
    // Step 2: Read strictly guest-owned records
    const [categories, products, lists, items, favorites, history, priceObs, guestPrefs] =
      await Promise.all([
        db.categories.filter((r) => r.user_id === null && !r.is_system).toArray(),
        db.products.filter((r) => r.user_id === null).toArray(),
        db.shopping_lists.filter((r) => r.user_id === null).toArray(),
        db.shopping_list_items.filter((r) => r.user_id === null).toArray(),
        db.favorites.filter((r) => r.user_id === null).toArray(),
        db.shopping_history.filter((r) => r.user_id === null).toArray(),
        db.product_price_history.filter((r) => r.user_id === null).toArray(),
        db.user_preferences.get(DEFAULT_PREFERENCES_ID),
      ]);

    // Step 3: Validate UUIDs & relational integrity against guest sets + existing user cloud rows
    const validCatIds = new Set<string>();
    const validProdIds = new Set<string>();
    const validListIds = new Set<string>();

    const systemCats = await db.categories.filter((c) => c.is_system).toArray();
    for (const c of systemCats) validCatIds.add(c.id);

    const existingUserCats = await db.categories
      .filter((c) => c.user_id === authenticatedUserId)
      .toArray();
    for (const c of existingUserCats) validCatIds.add(c.id);

    const existingUserProds = await db.products
      .filter((p) => p.user_id === authenticatedUserId)
      .toArray();
    for (const p of existingUserProds) validProdIds.add(p.id);

    const existingUserLists = await db.shopping_lists
      .filter((l) => l.user_id === authenticatedUserId)
      .toArray();
    for (const l of existingUserLists) validListIds.add(l.id);

    const toCloudRow = <T extends { id: string }>(record: T, extra?: Record<string, unknown>) => {
      const clone: Record<string, unknown> = {
        ...record,
        user_id: authenticatedUserId,
        ...extra,
      };
      delete clone.sync_status;
      return clone;
    };

    const catRecords = categories.filter((c) => {
      if (!isValidUUID(c.id)) {
        skippedCount += 1;
        return false;
      }
      validCatIds.add(c.id);
      return true;
    });

    const prodRecords = products.filter((p) => {
      if (!isValidUUID(p.id)) {
        skippedCount += 1;
        return false;
      }
      validProdIds.add(p.id);
      return true;
    });

    const listRecords = lists.filter((l) => {
      if (!isValidUUID(l.id)) {
        skippedCount += 1;
        return false;
      }
      validListIds.add(l.id);
      return true;
    });

    const itemRecords = items.filter((i) => {
      if (!isValidUUID(i.id) || !isValidUUID(i.shopping_list_id)) {
        skippedCount += 1;
        return false;
      }
      if (!validListIds.has(i.shopping_list_id)) {
        skippedCount += 1;
        return false;
      }
      return true;
    });

    const favRecords = favorites.filter((f) => {
      if (!isValidUUID(f.id)) {
        skippedCount += 1;
        return false;
      }
      return true;
    });

    const histRecords = history.filter((h) => {
      if (!isValidUUID(h.id)) {
        skippedCount += 1;
        return false;
      }
      return true;
    });

    const obsRecords = priceObs.filter((o) => {
      if (!isValidUUID(o.id) || !isValidUUID(o.product_id) || !o.idempotency_key) {
        skippedCount += 1;
        return false;
      }
      if (!validProdIds.has(o.product_id)) {
        skippedCount += 1;
        return false;
      }
      return true;
    });

    // Step 4: Prepare dedicated authenticated preferences row without touching DEFAULT_PREFERENCES_ID
    let targetPrefsRow: Record<string, unknown> | null = null;
    let targetPrefsId: string | null = null;
    if (guestPrefs && guestPrefs.user_id === null) {
      const userPrefs = await getOrCreateUserPreferences(authenticatedUserId);
      targetPrefsId = userPrefs.id;
      const mergedPrefs = {
        ...userPrefs,
        language: guestPrefs.language,
        currency: guestPrefs.currency,
        theme: guestPrefs.theme,
        default_store: guestPrefs.default_store,
        updated_at: nowISO(),
      };
      targetPrefsRow = toCloudRow(mergedPrefs);
    }

    // Helper: upload in FK order, then verify exact persisted IDs/keys, then mark verified rows only
    const migrateEntity = async <T extends { id: string }>(
      tableName: string,
      records: T[],
      payloadBuilder: (r: T) => Record<string, unknown>,
      optionsArg: {
        onConflict?: 'id' | 'idempotency_key';
        ignoreDuplicates?: boolean;
        verifyColumn?: 'id' | 'idempotency_key';
        getVerifyKey?: (r: T) => string;
        markLocal: (verified: T[]) => Promise<void>;
      },
    ) => {
      if (records.length === 0) {
        verifiedByTable[tableName] = 0;
        missingByTable[tableName] = 0;
        return;
      }

      const payloads = records.map(payloadBuilder);
      for (const chunk of chunkArray(payloads, CHUNK_SIZE)) {
        const { error } = await supabase.from(tableName).upsert(chunk, {
          onConflict: optionsArg.onConflict ?? 'id',
          ignoreDuplicates: optionsArg.ignoreDuplicates ?? false,
        });
        if (error) {
          throw new Error(`Falha ao migrar ${tableName}: ${error.message}`);
        }
      }

      const verifyCol = optionsArg.verifyColumn ?? 'id';
      const getKey = optionsArg.getVerifyKey ?? ((r: T) => r.id);
      const expectedKeys = records.map(getKey);
      const persistedKeys = await fetchPersistedValues(
        supabase,
        tableName,
        verifyCol,
        expectedKeys,
        authenticatedUserId,
      );

      const verifiedRecords = records.filter((r) => persistedKeys.has(getKey(r)));
      const missingCount = records.length - verifiedRecords.length;

      verifiedByTable[tableName] = verifiedRecords.length;
      missingByTable[tableName] = missingCount;

      if (verifiedRecords.length > 0) {
        await optionsArg.markLocal(verifiedRecords);
        migratedCount += verifiedRecords.length;
      }
    };

    // Step 5 & 6 & 7: FK-ordered upload + ID-by-ID verification + safe incremental local marking
    await migrateEntity('categories', catRecords, (r) => toCloudRow(r), {
      markLocal: async (verified) => {
        for (const r of verified) {
          await db.categories.update(r.id, { user_id: authenticatedUserId, sync_status: 'synced' });
        }
      },
    });

    await migrateEntity(
      'products',
      prodRecords,
      (r) =>
        toCloudRow(r, {
          category_id: r.category_id && validCatIds.has(r.category_id) ? r.category_id : null,
        }),
      {
        markLocal: async (verified) => {
          for (const r of verified) {
            await db.products.update(r.id, { user_id: authenticatedUserId, sync_status: 'synced' });
          }
        },
      },
    );

    await migrateEntity('shopping_lists', listRecords, (r) => toCloudRow(r), {
      markLocal: async (verified) => {
        for (const r of verified) {
          await db.shopping_lists.update(r.id, {
            user_id: authenticatedUserId,
            sync_status: 'synced',
          });
        }
      },
    });

    await migrateEntity(
      'shopping_list_items',
      itemRecords,
      (r) =>
        toCloudRow(r, {
          category_id: r.category_id && validCatIds.has(r.category_id) ? r.category_id : null,
          product_id: r.product_id && validProdIds.has(r.product_id) ? r.product_id : null,
        }),
      {
        markLocal: async (verified) => {
          for (const r of verified) {
            await db.shopping_list_items.update(r.id, {
              user_id: authenticatedUserId,
              sync_status: 'synced',
            });
          }
        },
      },
    );

    await migrateEntity(
      'favorites',
      favRecords,
      (r) =>
        toCloudRow(r, {
          category_id: r.category_id && validCatIds.has(r.category_id) ? r.category_id : null,
          product_id: r.product_id && validProdIds.has(r.product_id) ? r.product_id : null,
        }),
      {
        markLocal: async (verified) => {
          for (const r of verified) {
            await db.favorites.update(r.id, {
              user_id: authenticatedUserId,
              sync_status: 'synced',
            });
          }
        },
      },
    );

    await migrateEntity('shopping_history', histRecords, (r) => toCloudRow(r), {
      markLocal: async (verified) => {
        for (const r of verified) {
          await db.shopping_history.update(r.id, {
            user_id: authenticatedUserId,
            sync_status: 'synced',
          });
        }
      },
    });

    await migrateEntity(
      'product_price_history',
      obsRecords,
      (r) =>
        toCloudRow(r, {
          shopping_list_id:
            r.shopping_list_id && validListIds.has(r.shopping_list_id)
              ? r.shopping_list_id
              : null,
        }),
      {
        onConflict: 'idempotency_key',
        ignoreDuplicates: true,
        verifyColumn: 'idempotency_key',
        getVerifyKey: (r) => r.idempotency_key,
        markLocal: async (verified) => {
          for (const r of verified) {
            await db.product_price_history.update(r.id, {
              user_id: authenticatedUserId,
              sync_status: 'synced',
            });
          }
        },
      },
    );

    if (targetPrefsRow && targetPrefsId) {
      const { error } = await supabase
        .from('user_preferences')
        .upsert(targetPrefsRow, { onConflict: 'id' });
      if (error) {
        throw new Error(`Falha ao migrar user_preferences: ${error.message}`);
      }
      const persistedPrefs = await fetchPersistedValues(
        supabase,
        'user_preferences',
        'id',
        [targetPrefsId],
        authenticatedUserId,
      );
      if (persistedPrefs.has(targetPrefsId)) {
        await db.user_preferences.update(targetPrefsId, {
          language: targetPrefsRow.language as 'pt-PT' | 'en',
          currency: targetPrefsRow.currency as 'EUR' | 'USD' | 'GBP' | 'BRL',
          theme: targetPrefsRow.theme as 'light' | 'dark' | 'system',
          default_store: String(targetPrefsRow.default_store ?? 'Continente'),
          updated_at: String(targetPrefsRow.updated_at ?? nowISO()),
          sync_status: 'synced',
        });
        verifiedByTable.user_preferences = 1;
        missingByTable.user_preferences = 0;
        migratedCount += 1;
      } else {
        verifiedByTable.user_preferences = 0;
        missingByTable.user_preferences = 1;
      }
    }

    const totalMissing = Object.values(missingByTable).reduce((acc, n) => acc + n, 0);
    if (totalMissing > 0) {
      return {
        success: false,
        migratedCount,
        skippedCount,
        resumable: true,
        verifiedByTable,
        missingByTable,
        error: `${totalMissing} registo(s) não foram confirmados na nuvem e permanecem locais para retoma segura.`,
      };
    }

    const timestamp = nowISO();
    await db.app_meta.put({
      key: `migration_done_${authenticatedUserId}`,
      value: timestamp,
      updated_at: timestamp,
    });

    return {
      success: true,
      migratedCount,
      skippedCount,
      resumable: false,
      verifiedByTable,
      missingByTable,
      error: null,
    };
  } catch (err) {
    return {
      success: false,
      migratedCount,
      skippedCount,
      resumable: true,
      verifiedByTable,
      missingByTable,
      error: err instanceof Error ? err.message : 'Erro durante a migração.',
    };
  }
}
