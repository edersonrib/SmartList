export type SyncStatus = 'synced' | 'pending' | 'syncing' | 'error' | 'local_only';

export type CurrencyCode = 'EUR' | 'USD' | 'GBP' | 'BRL';

export type ShoppingListStatus = 'active' | 'completed' | 'archived';

export type MeasurementUnit =
  | 'un'
  | 'kg'
  | 'g'
  | 'L'
  | 'ml'
  | 'pack'
  | 'cx'
  | 'dz';

export type ThemePreference = 'light' | 'dark' | 'system';

export type PriceSource = 'purchase' | 'manual_observation';

export type SyncEntityType =
  | 'profiles'
  | 'shopping_lists'
  | 'shopping_list_items'
  | 'categories'
  | 'favorites'
  | 'shopping_history'
  | 'user_preferences'
  | 'products'
  | 'product_price_history';

export type SyncOperationType = 'UPSERT' | 'DELETE';

export interface BaseSyncEntity {
  id: string;
  user_id: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  sync_status: SyncStatus;
}

export interface Profile {
  id: string;
  display_name: string;
  email: string;
  created_at: string;
  updated_at: string;
  sync_status: SyncStatus;
}

export interface Category {
  id: string;
  user_id: string | null;
  name: string;
  icon: string;
  is_system: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  sync_status: SyncStatus;
}

export interface ShoppingList extends BaseSyncEntity {
  name: string;
  budget: number | null;
  currency: CurrencyCode;
  status: ShoppingListStatus;
  store_name: string;
  completed_at: string | null;
}

export interface ShoppingListItem extends BaseSyncEntity {
  shopping_list_id: string;
  product_id: string | null;
  name: string;
  brand?: string;
  quantity: number;
  unit: MeasurementUnit;
  unit_price: number;
  package_size: number | null;
  package_unit: MeasurementUnit | null;
  store_name: string;
  is_promotional: boolean;
  category_id: string | null;
  notes: string;
  is_purchased: boolean;
}

export interface Favorite extends BaseSyncEntity {
  product_name: string;
  product_id: string | null;
  category_id: string | null;
  default_quantity: number;
  default_unit: MeasurementUnit;
  default_store: string;
  last_unit_price: number | null;
}

export interface ShoppingHistory {
  id: string;
  user_id: string | null;
  shopping_list_id: string;
  list_name_snapshot: string;
  store_name: string;
  items_count: number;
  completed_at: string;
  total_amount: number;
  currency: CurrencyCode;
  created_at: string;
  updated_at: string;
  sync_status: SyncStatus;
}

export interface UserPreferences {
  id: string;
  user_id: string | null;
  language: 'pt-PT' | 'en';
  currency: CurrencyCode;
  theme: ThemePreference;
  default_store: string;
  created_at: string;
  updated_at: string;
  sync_status: SyncStatus;
}

export interface Product {
  id: string;
  user_id: string | null;
  name: string;
  normalized_name: string;
  brand: string;
  category_id: string | null;
  default_unit: MeasurementUnit;
  package_size: number | null;
  package_unit: MeasurementUnit | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  sync_status: SyncStatus;
}

export interface ProductPriceHistory {
  id: string;
  product_id: string;
  user_id: string | null;
  product_name_snapshot: string;
  brand_snapshot?: string;
  store_name: string;
  unit_price: number;
  currency: CurrencyCode;
  quantity: number;
  measurement_unit: MeasurementUnit;
  package_size: number | null;
  package_unit: MeasurementUnit | null;
  is_promotional: boolean;
  purchase_date: string;
  source: PriceSource;
  /** Deterministic key preventing duplicate observations when completing/reopening lists or retrying sync */
  idempotency_key: string;
  shopping_list_id: string | null;
  shopping_list_item_id: string | null;
  created_at: string;
  sync_status: SyncStatus;
}

export interface SyncQueueItem {
  id: string;
  entity_type: SyncEntityType;
  entity_id: string;
  operation: SyncOperationType;
  payload: Record<string, unknown>;
  user_id: string | null;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  created_at: string;
  next_retry_at: string;
  status: 'queued' | 'processing' | 'failed';
}

export interface AppMeta {
  key: string;
  value: string;
  updated_at: string;
}
