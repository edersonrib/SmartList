import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/config/supabase';
import { SYNC_RETRY_BASE_MS } from '@/config/constants';
import { db } from '@/services/database/schema';
import { nowISO } from '@/utils/uuid';
import type { SyncEntityType, SyncQueueItem, SyncStatus } from '@/types';

/**
 * Documented Conflict Resolution Strategy (Deterministic Last-Write-Wins):
 *
 * 1. Mutable entities (lists, items, products, categories, favorites, history, preferences):
 *    - Conflicts are resolved deterministically using ISO-8601 `updated_at` timestamps.
 *    - Soft deletes propagate via `deleted_at` and compete using `updated_at` so deletes
 *      never get lost and older updates never resurrect a newer deletion.
 *    - Pending local edits (`sync_status` in `pending`, `syncing`, `error`, or present in
 *      `sync_queue`) are NEVER overwritten unless the cloud record has a strictly newer
 *      timestamp (`cloudTs > localTs`). When a strictly newer cloud record wins, stale
 *      local queue operations for that entity are pruned to prevent resurrecting old state.
 * 2. Append-only entity (`product_price_history`):
 *    - Historical price observations are never updated or deleted.
 *    - Duplicates are prevented using both UUID `id` and deterministic `idempotency_key`
 *      (`onConflict: 'idempotency_key', ignoreDuplicates: true`).
 * 3. Ownership enforcement:
 *    - Queue entries and payloads are strictly validated against the active authenticated
 *      user ID; mismatched cross-user items are quarantined and never re-attributed.
 *    - Cloud pulls reject any row whose `user_id` does not match the active user
 *      (except global system categories where `is_system === true`).
 */
export const CONFLICT_RESOLUTION_STRATEGY = 'LWW_UPDATED_AT_PROTECT_PENDING_APPEND_ONLY_PRICES';

export interface SyncCycleOptions {
  /** Optional injected client used by automated Node tests. */
  supabaseClient?: SupabaseClient | null;
  /** Optional connectivity override for automated tests. */
  isOnlineOverride?: boolean;
}

export interface SyncCycleResult {
  status: 'idle' | 'synced' | 'offline' | 'unconfigured' | 'unauthenticated' | 'error';
  pushedCount: number;
  pulledCount: number;
  failedCount: number;
  rejectedCount: number;
  lastError: string | null;
  syncedAt: string | null;
}

/**
 * Foreign-key dependency order used for both pushes and pulls.
 */
export const SYNC_ORDER: SyncEntityType[] = [
  'categories',
  'products',
  'shopping_lists',
  'shopping_list_items',
  'favorites',
  'shopping_history',
  'user_preferences',
  'product_price_history',
];

const SYNC_ORDER_INDEX = new Map<SyncEntityType, number>(
  SYNC_ORDER.map((entity, idx) => [entity, idx]),
);

export function getLastSyncedMetaKey(userId: string): string {
  return `last_synced_at_${userId}`;
}

/**
 * Validates ownership and strips local-only metadata columns before uploading to Supabase.
 * NEVER re-attributes a foreign user's payload to `authenticatedUserId`.
 */
function prepareVerifiedCloudPayload(
  entityType: SyncEntityType,
  item: SyncQueueItem,
  authenticatedUserId: string,
): Record<string, unknown> {
  if (item.user_id !== authenticatedUserId) {
    throw new Error('Operação em fila pertence a outra conta e foi bloqueada.');
  }

  const clean: Record<string, unknown> = { ...item.payload };
  delete clean.sync_status;

  if (entityType === 'profiles') {
    if (clean.id !== authenticatedUserId) {
      throw new Error('Perfil em fila não corresponde à conta autenticada.');
    }
    return clean;
  }

  if (entityType === 'categories' && clean.is_system === true) {
    throw new Error('Categorias globais do sistema não podem ser alteradas pelo cliente.');
  }

  const payloadOwner = (clean.user_id ?? null) as string | null;
  if (payloadOwner !== authenticatedUserId) {
    throw new Error('Payload em fila tem proprietário inválido e foi bloqueado.');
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
  authenticatedUserId: string,
): Promise<void> {
  const table = getDexieTable(entityType);
  const existing = (await table.get(entityId)) as { user_id?: string | null; id?: string } | undefined;
  if (!existing) return;

  if (entityType === 'profiles') {
    if (existing.id !== authenticatedUserId) return;
  } else if ((existing.user_id ?? null) !== authenticatedUserId) {
    return;
  }

  await table.update(entityId, { sync_status: status } as never);
}

/**
 * Deterministic Last-Write-Wins (LWW) conflict resolution using ISO `updated_at` timestamps.
 * Never discards pending/error local edits unless cloud is strictly newer (`cloudTs > localTs`).
 */
export function shouldAcceptCloudRecord(
  localRecord: {
    user_id?: string | null;
    updated_at?: string;
    created_at?: string;
    sync_status?: SyncStatus;
  } | undefined,
  cloudRecord: { user_id?: string | null; is_system?: boolean; updated_at?: string; created_at?: string },
  authenticatedUserId: string,
  hasPendingQueueItem: boolean,
): boolean {
  // Never overwrite a local record belonging to another user (or guest local record)
  if (localRecord) {
    const localOwner = localRecord.user_id ?? null;
    const isSystemCategory = cloudRecord.is_system === true && localOwner === null;
    if (!isSystemCategory && localOwner !== authenticatedUserId) {
      return false;
    }
  }

  if (!localRecord) return true;

  const localTs = new Date(localRecord.updated_at ?? localRecord.created_at ?? 0).getTime();
  const cloudTs = new Date(cloudRecord.updated_at ?? cloudRecord.created_at ?? 0).getTime();

  const isLocalProtected =
    hasPendingQueueItem ||
    localRecord.sync_status === 'pending' ||
    localRecord.sync_status === 'syncing' ||
    localRecord.sync_status === 'error';

  if (isLocalProtected) {
    // Only a strictly newer cloud write may supersede an unsynchronized local edit
    return cloudTs > localTs;
  }

  return cloudTs >= localTs;
}

let activeSyncPromise: Promise<SyncCycleResult> | null = null;

/**
 * Dedicated Offline-First Synchronization Engine.
 */
export async function runSyncCycle(
  authenticatedUserId: string | null,
  options?: SyncCycleOptions,
): Promise<SyncCycleResult> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = executeSyncCycle(authenticatedUserId, options).finally(() => {
    activeSyncPromise = null;
  });
  return activeSyncPromise;
}

async function executeSyncCycle(
  authenticatedUserId: string | null,
  options?: SyncCycleOptions,
): Promise<SyncCycleResult> {
  const isOnline =
    options?.isOnlineOverride !== undefined
      ? options.isOnlineOverride
      : typeof navigator !== 'undefined'
        ? navigator.onLine
        : true;

  if (!isOnline) {
    return {
      status: 'offline',
      pushedCount: 0,
      pulledCount: 0,
      failedCount: 0,
      rejectedCount: 0,
      lastError: null,
      syncedAt: null,
    };
  }

  const supabase =
    options?.supabaseClient !== undefined ? options.supabaseClient : getSupabaseClient();
  if (!supabase) {
    return {
      status: 'unconfigured',
      pushedCount: 0,
      pulledCount: 0,
      failedCount: 0,
      rejectedCount: 0,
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
      rejectedCount: 0,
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
      rejectedCount: 0,
      lastError: sessionError?.message ?? 'Sessão expirada.',
      syncedAt: null,
    };
  }

  const now = Date.now();
  let pushedCount = 0;
  let pulledCount = 0;
  let failedCount = 0;
  let rejectedCount = 0;
  let lastError: string | null = null;

  // 0. Recover any stale 'processing' queue items left behind by an interrupted sync cycle
  const staleProcessing = await db.sync_queue
    .where('user_id')
    .equals(authenticatedUserId)
    .filter((item) => item.status === 'processing')
    .toArray();
  for (const stale of staleProcessing) {
    await db.sync_queue.update(stale.id, { status: 'queued' });
  }

  // 1. Push pending local queue operations strictly scoped to `authenticatedUserId`,
  //    ordered by FK dependency order first, then chronological created_at.
  const queueItems = await db.sync_queue
    .where('user_id')
    .equals(authenticatedUserId)
    .filter((item) => {
      if (item.status === 'failed' && item.attempts >= item.max_attempts) return false;
      return new Date(item.next_retry_at).getTime() <= now;
    })
    .toArray();

  queueItems.sort((a, b) => {
    const orderDiff =
      (SYNC_ORDER_INDEX.get(a.entity_type) ?? 99) -
      (SYNC_ORDER_INDEX.get(b.entity_type) ?? 99);
    if (orderDiff !== 0) return orderDiff;
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
  });

  for (const item of queueItems) {
    // Reject cross-user or tampered queue items immediately without uploading or deleting silently
    let verifiedPayload: Record<string, unknown>;
    try {
      verifiedPayload = prepareVerifiedCloudPayload(item.entity_type, item, authenticatedUserId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Item em fila rejeitado por segurança.';
      await db.sync_queue.update(item.id, {
        status: 'failed',
        attempts: item.max_attempts,
        last_error: msg,
      });
      rejectedCount += 1;
      failedCount += 1;
      lastError = msg;
      continue;
    }

    await db.sync_queue.update(item.id, { status: 'processing' });
    await markLocalSyncStatus(item.entity_type, item.entity_id, 'syncing', authenticatedUserId);

    try {
      await pushVerifiedPayload(supabase, item.entity_type, verifiedPayload);
      await markLocalSyncStatus(item.entity_type, item.entity_id, 'synced', authenticatedUserId);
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
      await markLocalSyncStatus(item.entity_type, item.entity_id, 'error', authenticatedUserId);
      failedCount += 1;
      lastError = msg;
    }
  }

  // Track any remaining active queue items for this user so pulls protect pending local edits
  const remainingQueue = await db.sync_queue
    .where('user_id')
    .equals(authenticatedUserId)
    .toArray();
  const pendingEntityKeys = new Map<string, SyncQueueItem[]>();
  for (const q of remainingQueue) {
    const k = `${q.entity_type}:${q.entity_id}`;
    const arr = pendingEntityKeys.get(k) ?? [];
    arr.push(q);
    pendingEntityKeys.set(k, arr);
  }

  // 2. Pull cloud updates in FK order using ownership-verified LWW conflict resolution
  for (const entityType of SYNC_ORDER) {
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

        const isSystemCategory = entityType === 'categories' && cloudRow.is_system === true;
        const cloudOwner = (cloudRow.user_id ?? null) as string | null;

        // Defense in depth: discard unexpected rows belonging to other users
        if (!isSystemCategory && cloudOwner !== authenticatedUserId) {
          rejectedCount += 1;
          continue;
        }

        // For append-only price history, deduplicate by both id and idempotency_key
        if (entityType === 'product_price_history') {
          const existingById = await db.product_price_history.get(id);
          const idempKey = String(cloudRow.idempotency_key ?? '');
          const existingByKey = idempKey
            ? await db.product_price_history.where('idempotency_key').equals(idempKey).first()
            : undefined;

          if (!existingById && !existingByKey) {
            await db.product_price_history.put({
              ...cloudRow,
              sync_status: 'synced',
            } as never);
            pulledCount += 1;
          }
          continue;
        }

        const localRecord = (await table.get(id)) as
          | {
              user_id?: string | null;
              updated_at?: string;
              created_at?: string;
              sync_status?: SyncStatus;
            }
          | undefined;

        const queuedForEntity = pendingEntityKeys.get(`${entityType}:${id}`) ?? [];

        if (
          shouldAcceptCloudRecord(
            localRecord,
            cloudRow as {
              user_id?: string | null;
              is_system?: boolean;
              updated_at?: string;
              created_at?: string;
            },
            authenticatedUserId,
            queuedForEntity.length > 0,
          )
        ) {
          await table.put({
            ...cloudRow,
            sync_status: 'synced',
          } as never);

          // Prune stale local queue ops superseded by a strictly newer cloud record
          if (queuedForEntity.length > 0) {
            for (const staleOp of queuedForEntity) {
              await db.sync_queue.delete(staleOp.id);
            }
            pendingEntityKeys.delete(`${entityType}:${id}`);
          }

          pulledCount += 1;
        }
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Falha ao obter dados da nuvem.';
      failedCount += 1;
    }
  }

  const syncedAt = nowISO();
  await db.app_meta.put({
    key: getLastSyncedMetaKey(authenticatedUserId),
    value: syncedAt,
    updated_at: syncedAt,
  });

  return {
    status: failedCount > 0 ? 'error' : 'synced',
    pushedCount,
    pulledCount,
    failedCount,
    rejectedCount,
    lastError,
    syncedAt,
  };
}

async function pushVerifiedPayload(
  supabase: SupabaseClient,
  entityType: SyncEntityType,
  payload: Record<string, unknown>,
): Promise<void> {
  // Append-only price history uses idempotency_key conflict handling to prevent duplicates
  if (entityType === 'product_price_history') {
    const { error } = await supabase
      .from('product_price_history')
      .upsert(payload, { onConflict: 'idempotency_key', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    return;
  }

  // Soft deletes are propagated as UPSERT with deleted_at timestamp so other devices converge
  const { error } = await supabase.from(entityType).upsert(payload, { onConflict: 'id' });
  if (error) throw new Error(error.message);
}

/**
 * Returns pending/failed sync queue counts strictly scoped to `userId`.
 */
export async function getPendingSyncCount(
  userId: string | null,
): Promise<{ queued: number; failed: number }> {
  if (!userId) return { queued: 0, failed: 0 };
  const all = await db.sync_queue.where('user_id').equals(userId).toArray();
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

/**
 * Resets failed queue entries belonging STRICTLY to `userId` and triggers a sync cycle.
 * Never touches failed queue items owned by other accounts on the same device.
 */
export async function retryFailedSyncItems(
  userId: string | null,
  options?: SyncCycleOptions,
): Promise<SyncCycleResult> {
  if (!userId) {
    return {
      status: 'unauthenticated',
      pushedCount: 0,
      pulledCount: 0,
      failedCount: 0,
      rejectedCount: 0,
      lastError: null,
      syncedAt: null,
    };
  }

  const failedItems = await db.sync_queue
    .where('user_id')
    .equals(userId)
    .filter((i) => i.status === 'failed')
    .toArray();

  const timestamp = nowISO();
  for (const item of failedItems) {
    // Only retry items whose payload still matches the authenticated owner
    const payloadOwner = (item.payload?.user_id ?? null) as string | null;
    if (item.entity_type !== 'profiles' && payloadOwner !== userId) {
      continue;
    }
    await db.sync_queue.update(item.id, {
      status: 'queued',
      attempts: 0,
      last_error: null,
      next_retry_at: timestamp,
    });
  }

  return runSyncCycle(userId, options);
}
