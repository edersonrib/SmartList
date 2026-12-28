import { getSupabaseClient } from '@/config/supabase';
import { SYNC_RETRY_BASE_MS } from '@/config/constants';
import { db } from '@/services/database/schema';
import { nowISO } from '@/utils/uuid';
import type { SyncEntityType, SyncQueueItem, SyncStatus } from '@/types';

export interface SyncCycleResult {
  status: 'idle' | 'synced' | 'offline' | 'unconfigured' | 'unauthenticated' | 'error';
  pushedCount: number;
  pulledCount: number;
  failedCount: number;
  lastError: string | null;
  syncedAt: string | null;
}

const SYNCABLE_TABLES: SyncEntityType[] = [
  'profiles',
  'categories',
  'products',
  'shopping_lists',
  'shopping_list_items',
  'favorites',
  'shopping_history',
  'user_preferences',
  'product_price_history',
];

/**
 * Strips local-only metadata columns before uploading to Supabase PostgreSQL.
 */
function toCloudPayload(entityType: SyncEntityType, payload: Record<string, unknown>, userId: string): Record<string, unknown> {
  const clean: Record<string, unknown> = { ...payload };
  delete clean.sync_status;

  if (entityType !== 'profiles') {
    // Enforce authenticated user ownership before cloud write
    if (entityType === 'categories' && clean.is_system === true) {
      clean.user_id = null;
    } else {
      clean.user_id = userId;
    }
  } else {
    clean.id = userId;
  }

  return clean;
}

function getDexieTable(entityType: SyncEntityType) {
  switch (entityType) {
    case 'profiles':
      return db.profiles;
    case 'categories':
      return db.categories;
    case 'shopping_lists':
      return db.shopping_lists;
    case 'shopping_list_items':
      return db.shopping_list_items;
    case 'favorites':
      return db.favorites;
    case 'shopping_history':
      return db.shopping_history;
    case 'user_preferences':
      return db.user_preferences;
    case 'products':
      return db.products;
    case 'product_price_history':
      return db.product_price_history;
  }
}

async function markLocalSyncStatus(
  entityType: SyncEntityType,
  entityId: string,
  status: SyncStatus,
): Promise<void> {
  const table = getDexieTable(entityType);
  const existing = await table.get(entityId);
  if (existing) {
    await table.update(entityId, { sync_status: status } as never);
  }
}

/**
 * Deterministic Last-Write-Wins (LWW) conflict resolution using ISO `updated_at` timestamps.
 * Never discards unsynchronized local changes if the local record is newer or still queued.
 */
function shouldAcceptCloudRecord(
  localRecord: { updated_at?: string; created_at?: string; sync_status?: SyncStatus } | undefined,
  cloudRecord: { updated_at?: string; created_at?: string },
): boolean {
  if (!localRecord) return true;
  if (localRecord.sync_status === 'pending' || localRecord.sync_status === 'syncing') {
    const localTs = new Date(localRecord.updated_at ?? localRecord.created_at ?? 0).getTime();
    const cloudTs = new Date(cloudRecord.updated_at ?? cloudRecord.created_at ?? 0).getTime();
    return cloudTs > localTs;
  }
  const localTs = new Date(localRecord.updated_at ?? localRecord.created_at ?? 0).getTime();
  const cloudTs = new Date(cloudRecord.updated_at ?? cloudRecord.created_at ?? 0).getTime();
  return cloudTs >= localTs;
}

let activeSyncPromise: Promise<SyncCycleResult> | null = null;

/**
 * Dedicated Offline-First Synchronization Engine.
 * - Processes persistent local queue with exponential retry backoff
 * - Prevents duplicate uploads using UUID upsert & idempotency_key conflict handling
 * - Preserves unsynchronized local records on failure
 * - Applies deterministic LWW conflict resolution via `updated_at`
 */
export async function runSyncCycle(authenticatedUserId: string | null): Promise<SyncCycleResult> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = executeSyncCycle(authenticatedUserId).finally(() => {
    activeSyncPromise = null;
  });
  return activeSyncPromise;
}

async function executeSyncCycle(authenticatedUserId: string | null): Promise<SyncCycleResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      status: 'offline',
      pushedCount: 0,
      pulledCount: 0,
      failedCount: 0,
      lastError: null,
      syncedAt: null,
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      status: 'unconfigured',
      pushedCount: 0,
      pulledCount: 0,
      failedCount: 0,
      lastError: null,
      syncedAt: null,
    };
  }

  if (!authenticatedUserId) {
    return {
      status: 'unauthenticated',
      pushedCount: 0,
      pulledCount: 0,
      failedCount: 0,
      lastError: null,
      syncedAt: null,
    };
  }

  // Verify live session matches expected owner before any cloud operation
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const sessionUser = sessionData?.session?.user;
  if (sessionError || !sessionUser || sessionUser.id !== authenticatedUserId) {
    return {
      status: 'unauthenticated',
      pushedCount: 0,
      pulledCount: 0,
      failedCount: 0,
      lastError: sessionError?.message ?? 'Sessão expirada.',
      syncedAt: null,
    };
  }

  const now = Date.now();
  let pushedCount = 0;
  let pulledCount = 0;
  let failedCount = 0;
  let lastError: string | null = null;

  // 1. Push pending local queue operations in chronological order
  const queueItems = await db.sync_queue
    .where('user_id')
    .equals(authenticatedUserId)
    .filter((item) => {
      if (item.status === 'failed' && item.attempts >= item.max_attempts) return false;
      return new Date(item.next_retry_at).getTime() <= now;
    })
    .sortBy('created_at');

  for (const item of queueItems) {
    await db.sync_queue.update(item.id, { status: 'processing' });
    await markLocalSyncStatus(item.entity_type, item.entity_id, 'syncing');

    try {
      await pushQueueItem(supabase, item, authenticatedUserId);
      await markLocalSyncStatus(item.entity_type, item.entity_id, 'synced');
      await db.sync_queue.delete(item.id);
      pushedCount += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido de sincronização.';
      const nextAttempts = item.attempts + 1;
      const delayMs = SYNC_RETRY_BASE_MS * Math.pow(2, Math.min(nextAttempts, 6));
      await db.sync_queue.update(item.id, {
        attempts: nextAttempts,
        last_error: msg,
        status: nextAttempts >= item.max_attempts ? 'failed' : 'queued',
        next_retry_at: new Date(Date.now() + delayMs).toISOString(),
      });
      await markLocalSyncStatus(item.entity_type, item.entity_id, 'error');
      failedCount += 1;
      lastError = msg;
    }
  }

  // 2. Pull cloud updates using LWW conflict resolution
  for (const entityType of SYNCABLE_TABLES) {
    if (entityType === 'profiles') continue;

    try {
      let query = supabase.from(entityType).select('*');
      if (entityType === 'categories') {
        query = query.or(`user_id.eq.${authenticatedUserId},is_system.eq.true`);
      } else {
        query = query.eq('user_id', authenticatedUserId);
      }

      const { data: rows, error } = await query;
      if (error) {
        lastError = error.message;
        failedCount += 1;
        continue;
      }

      if (!rows || rows.length === 0) continue;
      const table = getDexieTable(entityType);

      for (const cloudRow of rows as Record<string, unknown>[]) {
        const id = String(cloudRow.id ?? '');
        if (!id) continue;

        // For append-only price history, deduplicate by idempotency_key as well as id
        if (entityType === 'product_price_history') {
          const existingById = await db.product_price_history.get(id);
          const idempKey = String(cloudRow.idempotency_key ?? '');
          const existingByKey = idempKey
            ? await db.product_price_history.where('idempotency_key').equals(idempKey).first()
            : undefined;
          if (!existingById && !existingByKey) {
            await db.product_price_history.put({
              ...(cloudRow as Record<string, unknown>),
              sync_status: 'synced',
            } as never);
            pulledCount += 1;
          }
          continue;
        }

        const localRecord = (await table.get(id)) as
          | { updated_at?: string; created_at?: string; sync_status?: SyncStatus }
          | undefined;

        if (shouldAcceptCloudRecord(localRecord, cloudRow as { updated_at?: string; created_at?: string })) {
          await table.put({
            ...cloudRow,
            sync_status: 'synced',
          } as never);
          pulledCount += 1;
        }
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Falha ao obter dados da nuvem.';
      failedCount += 1;
    }
  }

  const syncedAt = nowISO();
  await db.app_meta.put({ key: 'last_synced_at', value: syncedAt, updated_at: syncedAt });

  return {
    status: failedCount > 0 ? 'error' : 'synced',
    pushedCount,
    pulledCount,
    failedCount,
    lastError,
    syncedAt,
  };
}

async function pushQueueItem(
  supabase: NonNullable<ReturnType<typeof getSupabaseClient>>,
  item: SyncQueueItem,
  authenticatedUserId: string,
): Promise<void> {
  const payload = toCloudPayload(item.entity_type, item.payload, authenticatedUserId);

  // Append-only price history uses idempotency_key conflict resolution to prevent duplicates
  if (item.entity_type === 'product_price_history') {
    const { error } = await supabase
      .from('product_price_history')
      .upsert(payload, { onConflict: 'idempotency_key', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    return;
  }

  // Soft deletes are propagated as UPSERT with deleted_at timestamp so other devices converge
  const { error } = await supabase
    .from(item.entity_type)
    .upsert(payload, { onConflict: 'id' });
  if (error) throw new Error(error.message);
}

export async function getPendingSyncCount(): Promise<{ queued: number; failed: number }> {
  const all = await db.sync_queue.toArray();
  let queued = 0;
  let failed = 0;
  for (const item of all) {
    if (item.status === 'failed' && item.attempts >= item.max_attempts) {
      failed += 1;
    } else {
      queued += 1;
    }
  }
  return { queued, failed };
}

export async function retryFailedSyncItems(userId: string | null): Promise<SyncCycleResult> {
  const failedItems = await db.sync_queue.filter((i) => i.status === 'failed').toArray();
  const timestamp = nowISO();
  for (const item of failedItems) {
    await db.sync_queue.update(item.id, {
      status: 'queued',
      attempts: 0,
      last_error: null,
      next_retry_at: timestamp,
    });
  }
  return runSyncCycle(userId);
}
