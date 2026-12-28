-- Smart List — Migration 003: Row Level Security (RLS) Policies
-- Guarantees strict per-user data isolation and append-only protection on price history.

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shopping_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shopping_list_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shopping_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_price_history ENABLE ROW LEVEL SECURITY;

-- profiles
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (auth.uid() = id);
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- categories (system categories readable by all authenticated users; custom strictly per-user)
CREATE POLICY "categories_select_system_or_own" ON public.categories
  FOR SELECT USING (is_system = true OR auth.uid() = user_id);
CREATE POLICY "categories_insert_own" ON public.categories
  FOR INSERT WITH CHECK (is_system = false AND auth.uid() = user_id);
CREATE POLICY "categories_update_own" ON public.categories
  FOR UPDATE USING (is_system = false AND auth.uid() = user_id)
  WITH CHECK (is_system = false AND auth.uid() = user_id);
CREATE POLICY "categories_delete_own" ON public.categories
  FOR DELETE USING (is_system = false AND auth.uid() = user_id);

-- shopping_lists
CREATE POLICY "shopping_lists_all_own" ON public.shopping_lists
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- shopping_list_items
CREATE POLICY "shopping_list_items_all_own" ON public.shopping_list_items
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- favorites
CREATE POLICY "favorites_all_own" ON public.favorites
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- shopping_history
CREATE POLICY "shopping_history_select_own" ON public.shopping_history
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "shopping_history_insert_own" ON public.shopping_history
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "shopping_history_update_own" ON public.shopping_history
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- user_preferences
CREATE POLICY "user_preferences_all_own" ON public.user_preferences
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- products
CREATE POLICY "products_all_own" ON public.products
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- product_price_history: APPEND-ONLY (SELECT and INSERT only; UPDATE and DELETE denied for normal clients)
CREATE POLICY "price_history_select_own" ON public.product_price_history
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "price_history_insert_own" ON public.product_price_history
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_price_history.product_id
        AND p.user_id = auth.uid()
    )
  );
