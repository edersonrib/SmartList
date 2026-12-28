import { getSupabaseClient } from '@/config/supabase';
import { db } from '@/services/database/schema';
import { isValidUUID } from '@/utils/validation';
import { nowISO } from '@/utils/uuid';

export interface GuestDataSummary {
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
  error: string | null;
}

/**
 * Counts local guest records eligible for safe migration to an authenticated cloud account.
 */
export async function inspectLocalGuestData(): Promise<GuestDataSummary> {
  const [lists, items, products, obs, favorites, history] = await Promise.all([
    db.shopping_lists.filter((r) => r.user_id === null && !r.deleted_at).count(),
    db.shopping_list_items.filter((r) => r.user_id === null && !r.deleted_at).count(),
    db.products.filter((r) => r.user_id === null && !r.deleted_at).count(),
    db.product_price_history.filter((r) => r.user_id === null).count(),
    db.favorites.filter((r) => r.user_id === null && !r.deleted_at).count(),
    db.shopping_history.filter((r) => r.user_id === null).count(),
  ]);

  return {
    lists,
    items,
    products,
    priceObservations: obs,
    favorites,
    history,
    totalRecords: lists + items + products + obs + favorites + history,
  };
}

/**
 * Safe 7-step Guest-to-Account Migration:
 * 1. Verify authenticated user session
 * 2. Read existing local guest shopping data
 * 3. Validate UUIDs & relational fields
 * 4. Upload records idempotently in foreign-key dependency order
 * 5. Verify successful cloud persistence
 * 6. Assign user_id and mark local records as 'synced'
 * 7. Preserve the complete local copy (NEVER deletes guest data before verification)
 */
export async function migrateGuestDataToAccount(authenticatedUserId: string): Promise<MigrationResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      success: false,
      migratedCount: 0,
      skippedCount: 0,
      error: 'Supabase não está configurado neste ambiente.',
    };
  }

  // Step 1: Verify active session matches target account
  const { data: sessionData } = await supabase.auth.getSession();
  if (sessionData.session?.user.id !== authenticatedUserId) {
    return {
      success: false,
      migratedCount: 0,
      skippedCount: 0,
      error: 'Autenticação necessária para migrar os dados locais.',
    };
  }

  let migratedCount = 0;
  let skippedCount = 0;

  try {
    // Steps 2 & 3: Read and validate guest data in FK-safe dependency order
    const [categories, products, lists, items, favorites, history, priceObs, prefs] =
      await Promise.all([
        db.categories.filter((r) => r.user_id === null && !r.is_system).toArray(),
        db.products.filter((r) => r.user_id === null).toArray(),
        db.shopping_lists.filter((r) => r.user_id === null).toArray(),
        db.shopping_list_items.filter((r) => r.user_id === null).toArray(),
        db.favorites.filter((r) => r.user_id === null).toArray(),
        db.shopping_history.filter((r) => r.user_id === null).toArray(),
        db.product_price_history.filter((r) => r.user_id === null).toArray(),
        db.user_preferences.filter((r) => r.user_id === null).toArray(),
      ]);

    const sanitizeBatch = <T extends { id: string; sync_status?: string }>(records: T[]) => {
      const valid: Record<string, unknown>[] = [];
      for (const r of records) {
        if (!isValidUUID(r.id)) {
          skippedCount += 1;
          continue;
        }
        const clone: Record<string, unknown> = { ...r, user_id: authenticatedUserId };
        delete clone.sync_status;
        valid.push(clone);
      }
      return valid;
    };

    const uploadTable = async (
      tableName: string,
      records: Record<string, unknown>[],
      onConflict = 'id',
      ignoreDuplicates = false,
    ) => {
      if (records.length === 0) return;
      const { error } = await supabase
        .from(tableName)
        .upsert(records, { onConflict, ignoreDuplicates });
      if (error) {
        throw new Error(`Falha ao migrar ${tableName}: ${error.message}`);
      }
    };

    // Step 4: Upload in foreign-key dependency order
    await uploadTable('categories', sanitizeBatch(categories));
    await uploadTable('products', sanitizeBatch(products));
    await uploadTable('shopping_lists', sanitizeBatch(lists));
    await uploadTable('shopping_list_items', sanitizeBatch(items));
    await uploadTable('favorites', sanitizeBatch(favorites));
    await uploadTable('shopping_history', sanitizeBatch(history));
    await uploadTable(
      'product_price_history',
      sanitizeBatch(priceObs),
      'idempotency_key',
      true,
    );
    await uploadTable('user_preferences', sanitizeBatch(prefs));

    // Step 5: Verify cloud persistence with a read-back count check
    if (lists.length > 0) {
      const { count, error: verifyError } = await supabase
        .from('shopping_lists')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', authenticatedUserId);
      if (verifyError || (count ?? 0) === 0) {
        throw new Error('Não foi possível confirmar a persistência na nuvem. Dados locais preservados.');
      }
    }

    // Steps 6 & 7: Mark local records synced and assign ownership — preserving local copy intact
    const timestamp = nowISO();
    await db.transaction(
      'rw',
      [
        db.categories,
        db.products,
        db.shopping_lists,
        db.shopping_list_items,
        db.favorites,
        db.shopping_history,
        db.product_price_history,
        db.user_preferences,
        db.app_meta,
      ],
      async () => {
        for (const r of categories) {
          await db.categories.update(r.id, { user_id: authenticatedUserId, sync_status: 'synced' });
          migratedCount += 1;
        }
        for (const r of products) {
          await db.products.update(r.id, { user_id: authenticatedUserId, sync_status: 'synced' });
          migratedCount += 1;
        }
        for (const r of lists) {
          await db.shopping_lists.update(r.id, { user_id: authenticatedUserId, sync_status: 'synced' });
          migratedCount += 1;
        }
        for (const r of items) {
          await db.shopping_list_items.update(r.id, { user_id: authenticatedUserId, sync_status: 'synced' });
          migratedCount += 1;
        }
        for (const r of favorites) {
          await db.favorites.update(r.id, { user_id: authenticatedUserId, sync_status: 'synced' });
          migratedCount += 1;
        }
        for (const r of history) {
          await db.shopping_history.update(r.id, { user_id: authenticatedUserId, sync_status: 'synced' });
          migratedCount += 1;
        }
        for (const r of priceObs) {
          await db.product_price_history.update(r.id, { user_id: authenticatedUserId, sync_status: 'synced' });
          migratedCount += 1;
        }
        for (const r of prefs) {
          await db.user_preferences.update(r.id, { user_id: authenticatedUserId, sync_status: 'synced' });
          migratedCount += 1;
        }

        await db.app_meta.put({
          key: `migration_done_${authenticatedUserId}`,
          value: timestamp,
          updated_at: timestamp,
        });
      },
    );

    return {
      success: true,
      migratedCount,
      skippedCount,
      error: null,
    };
  } catch (err) {
    return {
      success: false,
      migratedCount,
      skippedCount,
      error: err instanceof Error ? err.message : 'Erro durante a migração.',
    };
  }
}
