-- Smart List — Migration 002: Product Catalog & Append-Only Price History Schema

-- 1. products
CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  normalized_name text NOT NULL,
  brand text NOT NULL DEFAULT '',
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  default_unit text NOT NULL DEFAULT 'un' CHECK (default_unit IN ('un', 'kg', 'g', 'L', 'ml', 'pack', 'cx', 'dz')),
  package_size numeric(12, 3) CHECK (package_size IS NULL OR package_size > 0),
  package_unit text CHECK (package_unit IS NULL OR package_unit IN ('un', 'kg', 'g', 'L', 'ml', 'pack', 'cx', 'dz')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_products_user_id ON public.products(user_id);
CREATE INDEX IF NOT EXISTS idx_products_normalized_name ON public.products(user_id, normalized_name);

CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Add foreign key links from items and favorites to products
ALTER TABLE public.shopping_list_items
  DROP CONSTRAINT IF EXISTS fk_items_product_id,
  ADD CONSTRAINT fk_items_product_id
    FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE SET NULL;

ALTER TABLE public.favorites
  DROP CONSTRAINT IF EXISTS fk_favorites_product_id,
  ADD CONSTRAINT fk_favorites_product_id
    FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE SET NULL;

-- 2. product_price_history (APPEND-ONLY)
CREATE TABLE IF NOT EXISTS public.product_price_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_name_snapshot text NOT NULL,
  store_name text NOT NULL CHECK (char_length(trim(store_name)) > 0),
  unit_price numeric(12, 3) NOT NULL CHECK (unit_price > 0),
  currency text NOT NULL DEFAULT 'EUR' CHECK (currency IN ('EUR', 'USD', 'GBP', 'BRL')),
  quantity numeric(12, 3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  measurement_unit text NOT NULL DEFAULT 'un' CHECK (measurement_unit IN ('un', 'kg', 'g', 'L', 'ml', 'pack', 'cx', 'dz')),
  package_size numeric(12, 3) CHECK (package_size IS NULL OR package_size > 0),
  package_unit text CHECK (package_unit IS NULL OR package_unit IN ('un', 'kg', 'g', 'L', 'ml', 'pack', 'cx', 'dz')),
  is_promotional boolean NOT NULL DEFAULT false,
  purchase_date timestamptz NOT NULL DEFAULT timezone('utc', now()),
  source text NOT NULL DEFAULT 'purchase' CHECK (source IN ('purchase', 'manual_observation')),
  idempotency_key text NOT NULL UNIQUE,
  shopping_list_id uuid REFERENCES public.shopping_lists(id) ON DELETE SET NULL,
  shopping_list_item_id uuid REFERENCES public.shopping_list_items(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_price_history_user_id ON public.product_price_history(user_id);
CREATE INDEX IF NOT EXISTS idx_price_history_product_date ON public.product_price_history(product_id, purchase_date DESC);
CREATE INDEX IF NOT EXISTS idx_price_history_store ON public.product_price_history(user_id, store_name);
CREATE INDEX IF NOT EXISTS idx_price_history_purchase_date ON public.product_price_history(purchase_date DESC);
