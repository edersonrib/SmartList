import Dexie, { type Table } from 'dexie';
import type {
  AppMeta,
  Category,
  Favorite,
  Product,
  ProductPriceHistory,
  Profile,
  ShoppingHistory,
  ShoppingList,
  ShoppingListItem,
  SyncQueueItem,
  UserPreferences,
} from '@/types';

/**
 * Local-first IndexedDB database managed by Dexie.js.
 * Mirrors PostgreSQL schema using UUID primary keys, timestamps, soft deletion,
 * and append-only idempotent product price observations.
 */
export class SmartListDB extends Dexie {
  profiles!: Table<Profile, string>;
  categories!: Table<Category, string>;
  shopping_lists!: Table<ShoppingList, string>;
  shopping_list_items!: Table<ShoppingListItem, string>;
  favorites!: Table<Favorite, string>;
  shopping_history!: Table<ShoppingHistory, string>;
  user_preferences!: Table<UserPreferences, string>;
  products!: Table<Product, string>;
  product_price_history!: Table<ProductPriceHistory, string>;
  sync_queue!: Table<SyncQueueItem, string>;
  app_meta!: Table<AppMeta, string>;

  constructor() {
    super('SmartListLocalDB');

    this.version(1).stores({
      profiles: 'id, email, updated_at, sync_status',
      categories: 'id, user_id, name, is_system, updated_at, deleted_at, sync_status',
      shopping_lists: 'id, user_id, status, updated_at, deleted_at, sync_status',
      shopping_list_items:
        'id, shopping_list_id, product_id, user_id, category_id, is_purchased, updated_at, deleted_at, sync_status',
      favorites: 'id, user_id, product_name, category_id, updated_at, deleted_at, sync_status',
      shopping_history: 'id, user_id, shopping_list_id, completed_at, updated_at, sync_status',
      user_preferences: 'id, user_id, updated_at, sync_status',
      products: 'id, user_id, normalized_name, category_id, updated_at, deleted_at, sync_status',
      product_price_history:
        'id, product_id, user_id, store_name, purchase_date, &idempotency_key, shopping_list_id, created_at, sync_status',
      sync_queue: 'id, entity_type, entity_id, user_id, status, next_retry_at, created_at',
      app_meta: 'key',
    });
  }
}

export const db = new SmartListDB();
