-- =============================================================================
-- SMART LIST — MIGRATION 004: CORRECTIVE DATA INTEGRITY & SECURITY HARDENING
-- =============================================================================
-- Safe additive migration preserving all existing rows and earlier migrations
-- (001_initial_schema.sql, 002_price_tracking_schema.sql, 003_rls_policies.sql).
--
-- Fixes addressed:
-- 1. Adds optional brand tracking on shopping_list_items and product_price_history.
-- 2. Changes product_price_history.product_id FK from ON DELETE CASCADE to
--    ON DELETE RESTRICT so deleting a product can never wipe historical prices.
-- 3. Adds structural BEFORE UPDATE OR DELETE trigger enforcing append-only
--    immutability on product_price_history even for privileged roles.
-- 4. Adds same-owner referential integrity triggers preventing cross-user links
--    on shopping_list_items, favorites, and product_price_history.
-- 5. Tightens RLS on shopping_list_items to verify parent list and optional
--    product ownership belong to auth.uid().
-- 6. Adds composite index supporting user-scoped (normalized_name, brand) lookups.
-- =============================================================================

-- 1. Brand columns for accurate product identity & historical snapshots
ALTER TABLE public.shopping_list_items
  ADD COLUMN IF NOT EXISTS brand text NOT NULL DEFAULT '';

ALTER TABLE public.product_price_history
  ADD COLUMN IF NOT EXISTS brand_snapshot text NOT NULL DEFAULT '';

-- 2. Composite index for user-scoped product matching by normalized name & brand
CREATE INDEX IF NOT EXISTS idx_products_user_norm_brand
  ON public.products (user_id, normalized_name, brand)
  WHERE deleted_at IS NULL;

-- 3. Replace ON DELETE CASCADE on product_price_history.product_id with ON DELETE RESTRICT
DO $$
DECLARE
  v_constraint_name text;
BEGIN
  SELECT tc.constraint_name
    INTO v_constraint_name
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu
    ON tc.constraint_name = kcu.constraint_name
   AND tc.table_schema = kcu.table_schema
  JOIN information_schema.constraint_column_usage ccu
    ON tc.constraint_name = ccu.constraint_name
   AND tc.table_schema = ccu.table_schema
  WHERE tc.table_schema = 'public'
    AND tc.table_name = 'product_price_history'
    AND tc.constraint_type = 'FOREIGN KEY'
    AND kcu.column_name = 'product_id'
    AND ccu.table_name = 'products'
  LIMIT 1;

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format(
      'ALTER TABLE public.product_price_history DROP CONSTRAINT %I',
      v_constraint_name
    );
  END IF;
END;
$$;

ALTER TABLE public.product_price_history
  ADD CONSTRAINT product_price_history_product_id_fkey
  FOREIGN KEY (product_id)
  REFERENCES public.products (id)
  ON DELETE RESTRICT;

-- 4. Structural append-only protection on product_price_history
CREATE OR REPLACE FUNCTION public.prevent_price_history_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'product_price_history é append-only: não é permitido alterar nem eliminar observações históricas.';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_price_history_mutation
  ON public.product_price_history;

CREATE TRIGGER trg_prevent_price_history_mutation
  BEFORE UPDATE OR DELETE ON public.product_price_history
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_price_history_mutation();

-- 5. Same-owner integrity checks preventing cross-user foreign key references
CREATE OR REPLACE FUNCTION public.enforce_same_owner_list_item()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_list_owner uuid;
  v_product_owner uuid;
  v_cat_owner uuid;
  v_cat_is_system boolean;
BEGIN
  SELECT user_id INTO v_list_owner
  FROM public.shopping_lists
  WHERE id = NEW.shopping_list_id;

  IF v_list_owner IS NULL OR v_list_owner <> NEW.user_id THEN
    RAISE EXCEPTION 'shopping_list_id pertence a outro utilizador ou não existe.';
  END IF;

  IF NEW.product_id IS NOT NULL THEN
    SELECT user_id INTO v_product_owner
    FROM public.products
    WHERE id = NEW.product_id;

    IF v_product_owner IS NULL OR v_product_owner <> NEW.user_id THEN
      RAISE EXCEPTION 'product_id pertence a outro utilizador ou não existe.';
    END IF;
  END IF;

  IF NEW.category_id IS NOT NULL THEN
    SELECT user_id, is_system INTO v_cat_owner, v_cat_is_system
    FROM public.categories
    WHERE id = NEW.category_id;

    IF NOT COALESCE(v_cat_is_system, false) AND (v_cat_owner IS NULL OR v_cat_owner <> NEW.user_id) THEN
      RAISE EXCEPTION 'category_id pertence a outro utilizador ou não existe.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_same_owner_list_item
  ON public.shopping_list_items;

CREATE TRIGGER trg_enforce_same_owner_list_item
  BEFORE INSERT OR UPDATE ON public.shopping_list_items
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_same_owner_list_item();

CREATE OR REPLACE FUNCTION public.enforce_same_owner_price_history()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_product_owner uuid;
  v_list_owner uuid;
BEGIN
  SELECT user_id INTO v_product_owner
  FROM public.products
  WHERE id = NEW.product_id;

  IF v_product_owner IS NULL OR v_product_owner <> NEW.user_id THEN
    RAISE EXCEPTION 'product_id na observação de preço pertence a outro utilizador ou não existe.';
  END IF;

  IF NEW.shopping_list_id IS NOT NULL THEN
    SELECT user_id INTO v_list_owner
    FROM public.shopping_lists
    WHERE id = NEW.shopping_list_id;

    IF v_list_owner IS NULL OR v_list_owner <> NEW.user_id THEN
      RAISE EXCEPTION 'shopping_list_id na observação de preço pertence a outro utilizador ou não existe.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_same_owner_price_history
  ON public.product_price_history;

CREATE TRIGGER trg_enforce_same_owner_price_history
  BEFORE INSERT ON public.product_price_history
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_same_owner_price_history();

CREATE OR REPLACE FUNCTION public.enforce_same_owner_favorite()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_product_owner uuid;
  v_cat_owner uuid;
  v_cat_is_system boolean;
BEGIN
  IF NEW.product_id IS NOT NULL THEN
    SELECT user_id INTO v_product_owner
    FROM public.products
    WHERE id = NEW.product_id;

    IF v_product_owner IS NULL OR v_product_owner <> NEW.user_id THEN
      RAISE EXCEPTION 'product_id no favorito pertence a outro utilizador ou não existe.';
    END IF;
  END IF;

  IF NEW.category_id IS NOT NULL THEN
    SELECT user_id, is_system INTO v_cat_owner, v_cat_is_system
    FROM public.categories
    WHERE id = NEW.category_id;

    IF NOT COALESCE(v_cat_is_system, false) AND (v_cat_owner IS NULL OR v_cat_owner <> NEW.user_id) THEN
      RAISE EXCEPTION 'category_id no favorito pertence a outro utilizador ou não existe.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_same_owner_favorite
  ON public.favorites;

CREATE TRIGGER trg_enforce_same_owner_favorite
  BEFORE INSERT OR UPDATE ON public.favorites
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_same_owner_favorite();

-- 6. Strengthen shopping_list_items RLS policy to verify parent list & optional product ownership
DROP POLICY IF EXISTS shopping_list_items_all_own ON public.shopping_list_items;
CREATE POLICY shopping_list_items_all_own ON public.shopping_list_items
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.shopping_lists sl
      WHERE sl.id = shopping_list_id
        AND sl.user_id = auth.uid()
    )
    AND (
      product_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.products p
        WHERE p.id = product_id
          AND p.user_id = auth.uid()
      )
    )
  );
