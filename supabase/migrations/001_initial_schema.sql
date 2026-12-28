-- Smart List — Migration 001: Initial Core Schema
-- PostgreSQL / Supabase compatible with UUID primary keys, timestamps, and soft deletes.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Automatic updated_at trigger function
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- 1. profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT '',
  email text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Automatically provision profile row when a new auth user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
    NEW.email
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. categories (nullable user_id for global system categories)
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  icon text NOT NULL DEFAULT 'Tag',
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_categories_user_id ON public.categories(user_id);
CREATE INDEX IF NOT EXISTS idx_categories_is_system ON public.categories(is_system);

CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Seed Portuguese system categories (idempotent)
INSERT INTO public.categories (id, user_id, name, icon, is_system) VALUES
  ('00000000-0000-4000-8000-000000000001', NULL, 'Frutas e Legumes', 'Apple', true),
  ('00000000-0000-4000-8000-000000000002', NULL, 'Talho e Peixaria', 'Beef', true),
  ('00000000-0000-4000-8000-000000000003', NULL, 'Lacticínios e Ovos', 'Milk', true),
  ('00000000-0000-4000-8000-000000000004', NULL, 'Padaria e Pastelaria', 'Croissant', true),
  ('00000000-0000-4000-8000-000000000005', NULL, 'Mercearia', 'Package', true),
  ('00000000-0000-4000-8000-000000000006', NULL, 'Bebidas', 'Coffee', true),
  ('00000000-0000-4000-8000-000000000007', NULL, 'Congelados', 'Snowflake', true),
  ('00000000-0000-4000-8000-000000000008', NULL, 'Higiene e Limpeza', 'SprayCan', true),
  ('00000000-0000-4000-8000-000000000009', NULL, 'Outros', 'ShoppingBag', true)
ON CONFLICT (id) DO NOTHING;

-- 3. shopping_lists
CREATE TABLE IF NOT EXISTS public.shopping_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  budget numeric(12, 2) CHECK (budget IS NULL OR budget > 0),
  currency text NOT NULL DEFAULT 'EUR' CHECK (currency IN ('EUR', 'USD', 'GBP', 'BRL')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
  store_name text NOT NULL DEFAULT 'Não especificado',
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_shopping_lists_user_id ON public.shopping_lists(user_id);
CREATE INDEX IF NOT EXISTS idx_shopping_lists_status ON public.shopping_lists(status);
CREATE INDEX IF NOT EXISTS idx_shopping_lists_updated_at ON public.shopping_lists(updated_at);

CREATE TRIGGER trg_shopping_lists_updated_at
  BEFORE UPDATE ON public.shopping_lists
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 4. shopping_list_items
CREATE TABLE IF NOT EXISTS public.shopping_list_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shopping_list_id uuid NOT NULL REFERENCES public.shopping_lists(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id uuid,
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  quantity numeric(12, 3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit text NOT NULL DEFAULT 'un' CHECK (unit IN ('un', 'kg', 'g', 'L', 'ml', 'pack', 'cx', 'dz')),
  unit_price numeric(12, 3) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  package_size numeric(12, 3) CHECK (package_size IS NULL OR package_size > 0),
  package_unit text CHECK (package_unit IS NULL OR package_unit IN ('un', 'kg', 'g', 'L', 'ml', 'pack', 'cx', 'dz')),
  store_name text NOT NULL DEFAULT 'Não especificado',
  is_promotional boolean NOT NULL DEFAULT false,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '',
  is_purchased boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_shopping_list_items_list_id ON public.shopping_list_items(shopping_list_id);
CREATE INDEX IF NOT EXISTS idx_shopping_list_items_user_id ON public.shopping_list_items(user_id);
CREATE INDEX IF NOT EXISTS idx_shopping_list_items_category_id ON public.shopping_list_items(category_id);

CREATE TRIGGER trg_shopping_list_items_updated_at
  BEFORE UPDATE ON public.shopping_list_items
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 5. favorites
CREATE TABLE IF NOT EXISTS public.favorites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id uuid,
  product_name text NOT NULL CHECK (char_length(trim(product_name)) > 0),
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  default_quantity numeric(12, 3) NOT NULL DEFAULT 1 CHECK (default_quantity > 0),
  default_unit text NOT NULL DEFAULT 'un' CHECK (default_unit IN ('un', 'kg', 'g', 'L', 'ml', 'pack', 'cx', 'dz')),
  default_store text NOT NULL DEFAULT 'Continente',
  last_unit_price numeric(12, 3) CHECK (last_unit_price IS NULL OR last_unit_price >= 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_favorites_user_id ON public.favorites(user_id);

CREATE TRIGGER trg_favorites_updated_at
  BEFORE UPDATE ON public.favorites
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 6. shopping_history
CREATE TABLE IF NOT EXISTS public.shopping_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shopping_list_id uuid NOT NULL UNIQUE REFERENCES public.shopping_lists(id) ON DELETE CASCADE,
  list_name_snapshot text NOT NULL,
  store_name text NOT NULL DEFAULT 'Não especificado',
  items_count integer NOT NULL DEFAULT 0 CHECK (items_count >= 0),
  completed_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  total_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  currency text NOT NULL DEFAULT 'EUR' CHECK (currency IN ('EUR', 'USD', 'GBP', 'BRL')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_shopping_history_user_id ON public.shopping_history(user_id);
CREATE INDEX IF NOT EXISTS idx_shopping_history_completed_at ON public.shopping_history(completed_at DESC);

CREATE TRIGGER trg_shopping_history_updated_at
  BEFORE UPDATE ON public.shopping_history
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 7. user_preferences
CREATE TABLE IF NOT EXISTS public.user_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  language text NOT NULL DEFAULT 'pt-PT' CHECK (language IN ('pt-PT', 'en')),
  currency text NOT NULL DEFAULT 'EUR' CHECK (currency IN ('EUR', 'USD', 'GBP', 'BRL')),
  theme text NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark', 'system')),
  default_store text NOT NULL DEFAULT 'Continente',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_user_preferences_user_id ON public.user_preferences(user_id);

CREATE TRIGGER trg_user_preferences_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
