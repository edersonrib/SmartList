import {
  DEFAULT_CURRENCY,
  DEFAULT_LANGUAGE,
  DEFAULT_PREFERENCES_ID,
  GUEST_USER_ID,
  SYSTEM_CATEGORIES,
} from '@/config/constants';
import { generateUUID, nowISO } from '@/utils/uuid';
import { normalizeProductName } from '@/utils/normalize';
import { db } from './schema';
import type {
  Category,
  Favorite,
  Product,
  ProductPriceHistory,
  ShoppingHistory,
  ShoppingList,
  ShoppingListItem,
  UserPreferences,
} from '@/types';

/**
 * Ensures system categories and default user preferences exist locally.
 * Completely idempotent so repeated calls never duplicate rows.
 */
export async function ensureDatabaseSeeded(): Promise<void> {
  const timestamp = nowISO();

  await db.transaction('rw', db.categories, db.user_preferences, async () => {
    const existingCats = await db.categories.toArray();
    const existingIds = new Set(existingCats.map((c) => c.id));

    const missingCats: Category[] = SYSTEM_CATEGORIES.filter((c) => !existingIds.has(c.id)).map(
      (c) => ({
        id: c.id,
        user_id: null,
        name: c.name,
        icon: c.icon,
        is_system: true,
        created_at: timestamp,
        updated_at: timestamp,
        deleted_at: null,
        sync_status: 'synced',
      }),
    );

    if (missingCats.length > 0) {
      await db.categories.bulkPut(missingCats);
    }

    const prefs = await db.user_preferences.get(DEFAULT_PREFERENCES_ID);
    if (!prefs) {
      const defaultPrefs: UserPreferences = {
        id: DEFAULT_PREFERENCES_ID,
        user_id: GUEST_USER_ID,
        language: DEFAULT_LANGUAGE,
        currency: DEFAULT_CURRENCY,
        theme: 'light',
        default_store: 'Continente',
        created_at: timestamp,
        updated_at: timestamp,
        sync_status: 'local_only',
      };
      await db.user_preferences.put(defaultPrefs);
    }
  });
}

/**
 * Optional local-only sample dataset triggered explicitly by the user from empty states.
 * Clearly labeled as user-entered historical examples (NOT live supermarket prices).
 */
export async function loadSampleShoppingData(userId: string | null): Promise<boolean> {
  const scopeKey = userId ?? 'guest';
  const metaKey = `sample_data_loaded_${scopeKey}`;
  const flag = await db.app_meta.get(metaKey);
  const existingLists = await db.shopping_lists
    .filter((l) => !l.deleted_at && (l.user_id ?? null) === (userId ?? null))
    .count();
  if (flag?.value === 'true' && existingLists > 0) {
    return false;
  }

  const now = new Date();
  const daysAgo = (days: number) => {
    const d = new Date(now.getTime() - days * 86400000);
    return d.toISOString();
  };

  const catFrutas = SYSTEM_CATEGORIES[0].id;
  const catTalho = SYSTEM_CATEGORIES[1].id;
  const catLacticinios = SYSTEM_CATEGORIES[2].id;
  const catPadaria = SYSTEM_CATEGORIES[3].id;
  const catMercearia = SYSTEM_CATEGORIES[4].id;
  const catBebidas = SYSTEM_CATEGORIES[5].id;

  const syncStatus = userId ? 'pending' : 'local_only';

  const productDefs: {
    key: string;
    name: string;
    brand: string;
    cat: string;
    unit: Product['default_unit'];
    pkgSize: number | null;
    pkgUnit: Product['package_unit'];
    history: { days: number; store: string; price: number; promo?: boolean }[];
  }[] = [
    {
      key: 'azeite',
      name: 'Azeite Virgem Extra',
      brand: 'Gallo',
      cat: catMercearia,
      unit: 'un',
      pkgSize: 750,
      pkgUnit: 'ml',
      history: [
        { days: 145, store: 'Continente', price: 8.99 },
        { days: 112, store: 'Pingo Doce', price: 9.49 },
        { days: 78, store: 'Lidl', price: 8.19, promo: true },
        { days: 42, store: 'Auchan', price: 8.75 },
        { days: 18, store: 'Mercadona', price: 7.89 },
        { days: 5, store: 'Continente', price: 8.49 },
      ],
    },
    {
      key: 'leite',
      name: 'Leite Meio-Gordo',
      brand: 'Mimosa',
      cat: catLacticinios,
      unit: 'L',
      pkgSize: 1,
      pkgUnit: 'L',
      history: [
        { days: 130, store: 'Continente', price: 0.99 },
        { days: 95, store: 'Pingo Doce', price: 0.95 },
        { days: 64, store: 'Lidl', price: 0.89 },
        { days: 35, store: 'Mercadona', price: 0.88 },
        { days: 12, store: 'Auchan', price: 0.94 },
        { days: 3, store: 'Lidl', price: 0.85, promo: true },
      ],
    },
    {
      key: 'cafe',
      name: 'Café Torrado Moído',
      brand: 'Delta',
      cat: catBebidas,
      unit: 'un',
      pkgSize: 250,
      pkgUnit: 'g',
      history: [
        { days: 150, store: 'Pingo Doce', price: 3.19 },
        { days: 105, store: 'Continente', price: 3.49 },
        { days: 70, store: 'Intermarché', price: 3.59 },
        { days: 38, store: 'Auchan', price: 3.79 },
        { days: 9, store: 'Continente', price: 3.99 },
      ],
    },
    {
      key: 'peito_frango',
      name: 'Peito de Frango',
      brand: 'Fresco',
      cat: catTalho,
      unit: 'kg',
      pkgSize: 1,
      pkgUnit: 'kg',
      history: [
        { days: 120, store: 'Continente', price: 6.99 },
        { days: 85, store: 'Lidl', price: 6.49 },
        { days: 50, store: 'Pingo Doce', price: 6.29, promo: true },
        { days: 22, store: 'Mercadona', price: 6.35 },
        { days: 6, store: 'Pingo Doce', price: 5.99, promo: true },
      ],
    },
    {
      key: 'arroz',
      name: 'Arroz Agulha',
      brand: 'Cigala',
      cat: catMercearia,
      unit: 'kg',
      pkgSize: 1,
      pkgUnit: 'kg',
      history: [
        { days: 140, store: 'Auchan', price: 1.59 },
        { days: 90, store: 'Continente', price: 1.65 },
        { days: 45, store: 'Lidl', price: 1.49 },
        { days: 14, store: 'Intermarché', price: 1.55 },
      ],
    },
    {
      key: 'banana',
      name: 'Banana Madeira',
      brand: 'Nacional',
      cat: catFrutas,
      unit: 'kg',
      pkgSize: 1,
      pkgUnit: 'kg',
      history: [
        { days: 100, store: 'Continente', price: 1.89 },
        { days: 60, store: 'Pingo Doce', price: 1.99 },
        { days: 28, store: 'Mercadona', price: 1.79 },
        { days: 4, store: 'Continente', price: 2.09 },
      ],
    },
    {
      key: 'ovos',
      name: 'Ovos Solo Classe M',
      brand: 'Quinta',
      cat: catLacticinios,
      unit: 'dz',
      pkgSize: 12,
      pkgUnit: 'un',
      history: [
        { days: 115, store: 'Lidl', price: 2.29 },
        { days: 75, store: 'Continente', price: 2.49 },
        { days: 30, store: 'Pingo Doce', price: 2.39 },
        { days: 7, store: 'Mercadona', price: 2.19 },
      ],
    },
  ];

  const products: Product[] = [];
  const observations: ProductPriceHistory[] = [];
  const productMap = new Map<string, Product>();

  for (const def of productDefs) {
    const product: Product = {
      id: generateUUID(),
      user_id: userId,
      name: def.name,
      normalized_name: normalizeProductName(def.name),
      brand: def.brand,
      category_id: def.cat,
      default_unit: def.unit,
      package_size: def.pkgSize,
      package_unit: def.pkgUnit,
      created_at: daysAgo(160),
      updated_at: daysAgo(2),
      deleted_at: null,
      sync_status: syncStatus,
    };
    products.push(product);
    productMap.set(def.key, product);

    for (const h of def.history) {
      const obsDate = daysAgo(h.days);
      observations.push({
        id: generateUUID(),
        product_id: product.id,
        user_id: userId,
        product_name_snapshot: product.name,
        brand_snapshot: product.brand,
        store_name: h.store,
        unit_price: h.price,
        currency: 'EUR',
        quantity: 1,
        measurement_unit: product.default_unit,
        package_size: product.package_size,
        package_unit: product.package_unit,
        is_promotional: Boolean(h.promo),
        purchase_date: obsDate,
        source: 'purchase',
        idempotency_key: `sample:${product.id}:${h.days}:${h.store}`,
        shopping_list_id: null,
        shopping_list_item_id: null,
        created_at: obsDate,
        sync_status: syncStatus,
      });
    }
  }

  const activeListId = generateUUID();
  const completedListId = generateUUID();

  const lists: ShoppingList[] = [
    {
      id: activeListId,
      user_id: userId,
      name: 'Compras Semanais',
      budget: 85,
      currency: 'EUR',
      status: 'active',
      store_name: 'Continente',
      completed_at: null,
      created_at: daysAgo(2),
      updated_at: daysAgo(0),
      deleted_at: null,
      sync_status: syncStatus,
    },
    {
      id: completedListId,
      user_id: userId,
      name: 'Reposição Mensal',
      budget: 60,
      currency: 'EUR',
      status: 'completed',
      store_name: 'Lidl',
      completed_at: daysAgo(5),
      created_at: daysAgo(7),
      updated_at: daysAgo(5),
      deleted_at: null,
      sync_status: syncStatus,
    },
  ];

  const items: ShoppingListItem[] = [
    {
      id: generateUUID(),
      shopping_list_id: activeListId,
      product_id: productMap.get('azeite')!.id,
      user_id: userId,
      name: 'Azeite Virgem Extra',
      brand: 'Gallo',
      quantity: 1,
      unit: 'un',
      unit_price: 8.49,
      package_size: 750,
      package_unit: 'ml',
      store_name: 'Continente',
      is_promotional: false,
      category_id: catMercearia,
      notes: 'Garrafa vidro 750ml',
      is_purchased: true,
      created_at: daysAgo(2),
      updated_at: daysAgo(0),
      deleted_at: null,
      sync_status: syncStatus,
    },
    {
      id: generateUUID(),
      shopping_list_id: activeListId,
      product_id: productMap.get('leite')!.id,
      user_id: userId,
      name: 'Leite Meio-Gordo',
      brand: 'Mimosa',
      quantity: 6,
      unit: 'L',
      unit_price: 0.85,
      package_size: 1,
      package_unit: 'L',
      store_name: 'Lidl',
      is_promotional: true,
      category_id: catLacticinios,
      notes: 'Promoção semanal',
      is_purchased: true,
      created_at: daysAgo(2),
      updated_at: daysAgo(0),
      deleted_at: null,
      sync_status: syncStatus,
    },
    {
      id: generateUUID(),
      shopping_list_id: activeListId,
      product_id: productMap.get('peito_frango')!.id,
      user_id: userId,
      name: 'Peito de Frango',
      brand: 'Fresco',
      quantity: 1.5,
      unit: 'kg',
      unit_price: 5.99,
      package_size: 1,
      package_unit: 'kg',
      store_name: 'Pingo Doce',
      is_promotional: true,
      category_id: catTalho,
      notes: 'Talho',
      is_purchased: false,
      created_at: daysAgo(2),
      updated_at: daysAgo(0),
      deleted_at: null,
      sync_status: syncStatus,
    },
    {
      id: generateUUID(),
      shopping_list_id: activeListId,
      product_id: productMap.get('cafe')!.id,
      user_id: userId,
      name: 'Café Torrado Moído',
      brand: 'Delta',
      quantity: 2,
      unit: 'un',
      unit_price: 3.99,
      package_size: 250,
      package_unit: 'g',
      store_name: 'Continente',
      is_promotional: false,
      category_id: catBebidas,
      notes: 'Lote Chávena',
      is_purchased: false,
      created_at: daysAgo(1),
      updated_at: daysAgo(0),
      deleted_at: null,
      sync_status: syncStatus,
    },
    {
      id: generateUUID(),
      shopping_list_id: activeListId,
      product_id: productMap.get('banana')!.id,
      user_id: userId,
      name: 'Banana Madeira',
      brand: 'Nacional',
      quantity: 1.2,
      unit: 'kg',
      unit_price: 2.09,
      package_size: 1,
      package_unit: 'kg',
      store_name: 'Continente',
      is_promotional: false,
      category_id: catFrutas,
      notes: 'Pouco maduras',
      is_purchased: false,
      created_at: daysAgo(1),
      updated_at: daysAgo(0),
      deleted_at: null,
      sync_status: syncStatus,
    },
    {
      id: generateUUID(),
      shopping_list_id: activeListId,
      product_id: null,
      user_id: userId,
      name: 'Pão Alentejano',
      quantity: 1,
      unit: 'un',
      unit_price: 1.95,
      package_size: 500,
      package_unit: 'g',
      store_name: 'Padaria local',
      is_promotional: false,
      category_id: catPadaria,
      notes: 'Fatiado',
      is_purchased: false,
      created_at: daysAgo(1),
      updated_at: daysAgo(0),
      deleted_at: null,
      sync_status: syncStatus,
    },
    {
      id: generateUUID(),
      shopping_list_id: completedListId,
      product_id: productMap.get('arroz')!.id,
      user_id: userId,
      name: 'Arroz Agulha',
      brand: 'Cigala',
      quantity: 3,
      unit: 'kg',
      unit_price: 1.49,
      package_size: 1,
      package_unit: 'kg',
      store_name: 'Lidl',
      is_promotional: false,
      category_id: catMercearia,
      notes: '',
      is_purchased: true,
      created_at: daysAgo(7),
      updated_at: daysAgo(5),
      deleted_at: null,
      sync_status: syncStatus,
    },
    {
      id: generateUUID(),
      shopping_list_id: completedListId,
      product_id: productMap.get('ovos')!.id,
      user_id: userId,
      name: 'Ovos Solo Classe M',
      brand: 'Quinta',
      quantity: 2,
      unit: 'dz',
      unit_price: 2.19,
      package_size: 12,
      package_unit: 'un',
      store_name: 'Mercadona',
      is_promotional: false,
      category_id: catLacticinios,
      notes: '',
      is_purchased: true,
      created_at: daysAgo(7),
      updated_at: daysAgo(5),
      deleted_at: null,
      sync_status: syncStatus,
    },
  ];

  const favorites: Favorite[] = [
    {
      id: generateUUID(),
      user_id: userId,
      product_name: 'Leite Meio-Gordo',
      product_id: productMap.get('leite')!.id,
      category_id: catLacticinios,
      default_quantity: 6,
      default_unit: 'L',
      default_store: 'Lidl',
      last_unit_price: 0.85,
      created_at: daysAgo(30),
      updated_at: daysAgo(3),
      deleted_at: null,
      sync_status: syncStatus,
    },
    {
      id: generateUUID(),
      user_id: userId,
      product_name: 'Azeite Virgem Extra',
      product_id: productMap.get('azeite')!.id,
      category_id: catMercearia,
      default_quantity: 1,
      default_unit: 'un',
      default_store: 'Mercadona',
      last_unit_price: 7.89,
      created_at: daysAgo(30),
      updated_at: daysAgo(5),
      deleted_at: null,
      sync_status: syncStatus,
    },
    {
      id: generateUUID(),
      user_id: userId,
      product_name: 'Café Torrado Moído',
      product_id: productMap.get('cafe')!.id,
      category_id: catBebidas,
      default_quantity: 2,
      default_unit: 'un',
      default_store: 'Continente',
      last_unit_price: 3.99,
      created_at: daysAgo(20),
      updated_at: daysAgo(9),
      deleted_at: null,
      sync_status: syncStatus,
    },
    {
      id: generateUUID(),
      user_id: userId,
      product_name: 'Peito de Frango',
      product_id: productMap.get('peito_frango')!.id,
      category_id: catTalho,
      default_quantity: 1.5,
      default_unit: 'kg',
      default_store: 'Pingo Doce',
      last_unit_price: 5.99,
      created_at: daysAgo(15),
      updated_at: daysAgo(6),
      deleted_at: null,
      sync_status: syncStatus,
    },
  ];

  const history: ShoppingHistory[] = [
    {
      id: generateUUID(),
      user_id: userId,
      shopping_list_id: completedListId,
      list_name_snapshot: 'Reposição Mensal',
      store_name: 'Lidl',
      items_count: 2,
      completed_at: daysAgo(5),
      total_amount: 8.85,
      currency: 'EUR',
      created_at: daysAgo(5),
      updated_at: daysAgo(5),
      sync_status: syncStatus,
    },
    {
      id: generateUUID(),
      user_id: userId,
      shopping_list_id: generateUUID(),
      list_name_snapshot: 'Compras da Semana',
      store_name: 'Mercadona',
      items_count: 14,
      completed_at: daysAgo(19),
      total_amount: 64.32,
      currency: 'EUR',
      created_at: daysAgo(19),
      updated_at: daysAgo(19),
      sync_status: syncStatus,
    },
    {
      id: generateUUID(),
      user_id: userId,
      shopping_list_id: generateUUID(),
      list_name_snapshot: 'Mercearia e Frescos',
      store_name: 'Pingo Doce',
      items_count: 11,
      completed_at: daysAgo(34),
      total_amount: 51.8,
      currency: 'EUR',
      created_at: daysAgo(34),
      updated_at: daysAgo(34),
      sync_status: syncStatus,
    },
  ];

  await db.transaction(
    'rw',
    [
      db.products,
      db.product_price_history,
      db.shopping_lists,
      db.shopping_list_items,
      db.favorites,
      db.shopping_history,
      db.app_meta,
    ],
    async () => {
      await db.products.bulkPut(products);
      await db.product_price_history.bulkPut(observations);
      await db.shopping_lists.bulkPut(lists);
      await db.shopping_list_items.bulkPut(items);
      await db.favorites.bulkPut(favorites);
      await db.shopping_history.bulkPut(history);
      await db.app_meta.put({
        key: metaKey,
        value: 'true',
        updated_at: nowISO(),
      });
    },
  );

  return true;
}
