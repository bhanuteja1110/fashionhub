-- =============================================================================
-- SPREAD E-Commerce Platform — Row Level Security & Storage Policies
-- Migration: 20261211000002_rls_and_storage.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Role-checking helper functions (SECURITY DEFINER to avoid recursive RLS)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.role
    FROM public.profiles p
   WHERE p.id = auth.uid()
   LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() = 'owner', false);
$$;

CREATE OR REPLACE FUNCTION public.is_owner_or_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() IN ('owner', 'staff'), false);
$$;

REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_owner() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_owner_or_staff() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.current_user_role() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_owner() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_owner_or_staff() TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Column-level protection for products.cost_price & view grants
-- -----------------------------------------------------------------------------
REVOKE SELECT ON public.products FROM anon;
GRANT SELECT (
  id,
  category_id,
  name,
  slug,
  short_description,
  description,
  brand,
  tags,
  specifications,
  materials,
  size_guide,
  selling_price,
  original_price,
  main_image_url,
  product_status,
  is_featured,
  is_bestseller,
  sku,
  track_inventory,
  continue_selling_out_of_stock,
  low_stock_threshold,
  weight,
  length_cm,
  width_cm,
  height_cm,
  requires_shipping,
  seo_title,
  seo_description,
  search_vector,
  created_at,
  updated_at
) ON public.products TO anon;

GRANT SELECT ON public.public_products TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Enable Row Level Security on ALL 20 tables
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 1. profiles policies
-- -----------------------------------------------------------------------------
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_owner_or_staff());

CREATE POLICY "profiles_insert_own_customer_or_owner"
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK ((id = auth.uid() AND role = 'customer') OR public.is_owner());

CREATE POLICY "profiles_update_own_or_owner"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid() OR public.is_owner())
  WITH CHECK (id = auth.uid() OR public.is_owner());

CREATE POLICY "profiles_delete_owner_only"
  ON public.profiles
  FOR DELETE
  TO authenticated
  USING (public.is_owner());

-- -----------------------------------------------------------------------------
-- 2. store_settings policies
-- -----------------------------------------------------------------------------
CREATE POLICY "store_settings_select_public"
  ON public.store_settings
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "store_settings_insert_owner_only"
  ON public.store_settings
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_owner());

CREATE POLICY "store_settings_update_owner_only"
  ON public.store_settings
  FOR UPDATE
  TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

CREATE POLICY "store_settings_delete_owner_only"
  ON public.store_settings
  FOR DELETE
  TO authenticated
  USING (public.is_owner());

-- -----------------------------------------------------------------------------
-- 3. categories policies
-- -----------------------------------------------------------------------------
CREATE POLICY "categories_select_active_or_admin"
  ON public.categories
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true OR public.is_owner_or_staff());

CREATE POLICY "categories_insert_owner_only"
  ON public.categories
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_owner());

CREATE POLICY "categories_update_owner_only"
  ON public.categories
  FOR UPDATE
  TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

CREATE POLICY "categories_delete_owner_only"
  ON public.categories
  FOR DELETE
  TO authenticated
  USING (public.is_owner());

-- -----------------------------------------------------------------------------
-- 4. products policies
-- -----------------------------------------------------------------------------
CREATE POLICY "products_select_published_or_admin"
  ON public.products
  FOR SELECT
  TO anon, authenticated
  USING (product_status = 'published' OR public.is_owner_or_staff());

CREATE POLICY "products_insert_owner_only"
  ON public.products
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_owner());

CREATE POLICY "products_update_owner_only"
  ON public.products
  FOR UPDATE
  TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

CREATE POLICY "products_delete_owner_only"
  ON public.products
  FOR DELETE
  TO authenticated
  USING (public.is_owner());

-- -----------------------------------------------------------------------------
-- 5. product_images policies
-- -----------------------------------------------------------------------------
CREATE POLICY "product_images_select_published_or_admin"
  ON public.product_images
  FOR SELECT
  TO anon, authenticated
  USING (
    public.is_owner_or_staff()
    OR EXISTS (
      SELECT 1
        FROM public.products p
       WHERE p.id = product_id
         AND p.product_status = 'published'
    )
  );

CREATE POLICY "product_images_insert_owner_only"
  ON public.product_images
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_owner());

CREATE POLICY "product_images_update_owner_only"
  ON public.product_images
  FOR UPDATE
  TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

CREATE POLICY "product_images_delete_owner_only"
  ON public.product_images
  FOR DELETE
  TO authenticated
  USING (public.is_owner());

-- -----------------------------------------------------------------------------
-- 6. product_variants policies
-- -----------------------------------------------------------------------------
CREATE POLICY "product_variants_select_published_or_admin"
  ON public.product_variants
  FOR SELECT
  TO anon, authenticated
  USING (
    public.is_owner_or_staff()
    OR EXISTS (
      SELECT 1
        FROM public.products p
       WHERE p.id = product_id
         AND p.product_status = 'published'
    )
  );

CREATE POLICY "product_variants_insert_owner_only"
  ON public.product_variants
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_owner());

CREATE POLICY "product_variants_update_owner_only"
  ON public.product_variants
  FOR UPDATE
  TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

CREATE POLICY "product_variants_delete_owner_only"
  ON public.product_variants
  FOR DELETE
  TO authenticated
  USING (public.is_owner());

-- -----------------------------------------------------------------------------
-- 7. addresses policies
-- -----------------------------------------------------------------------------
CREATE POLICY "addresses_select_own_or_owner"
  ON public.addresses
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_owner());

CREATE POLICY "addresses_insert_own"
  ON public.addresses
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "addresses_update_own"
  ON public.addresses
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "addresses_delete_own"
  ON public.addresses
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 8. carts policies
-- -----------------------------------------------------------------------------
CREATE POLICY "carts_select_own"
  ON public.carts
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "carts_insert_own"
  ON public.carts
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "carts_update_own"
  ON public.carts
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "carts_delete_own"
  ON public.carts
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 9. cart_items policies
-- -----------------------------------------------------------------------------
CREATE POLICY "cart_items_select_own"
  ON public.cart_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.carts c
       WHERE c.id = cart_id
         AND c.user_id = auth.uid()
    )
  );

CREATE POLICY "cart_items_insert_own"
  ON public.cart_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.carts c
       WHERE c.id = cart_id
         AND c.user_id = auth.uid()
    )
  );

CREATE POLICY "cart_items_update_own"
  ON public.cart_items
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.carts c
       WHERE c.id = cart_id
         AND c.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.carts c
       WHERE c.id = cart_id
         AND c.user_id = auth.uid()
    )
  );

CREATE POLICY "cart_items_delete_own"
  ON public.cart_items
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.carts c
       WHERE c.id = cart_id
         AND c.user_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- 10. wishlists policies
-- -----------------------------------------------------------------------------
CREATE POLICY "wishlists_select_own"
  ON public.wishlists
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "wishlists_insert_own"
  ON public.wishlists
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "wishlists_delete_own"
  ON public.wishlists
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 11. wishlist_items policies
-- -----------------------------------------------------------------------------
CREATE POLICY "wishlist_items_select_own"
  ON public.wishlist_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.wishlists w
       WHERE w.id = wishlist_id
         AND w.user_id = auth.uid()
    )
  );

CREATE POLICY "wishlist_items_insert_own"
  ON public.wishlist_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.wishlists w
       WHERE w.id = wishlist_id
         AND w.user_id = auth.uid()
    )
  );

CREATE POLICY "wishlist_items_delete_own"
  ON public.wishlist_items
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.wishlists w
       WHERE w.id = wishlist_id
         AND w.user_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- 12. orders policies (writes occur via SECURITY DEFINER transactional RPCs)
-- -----------------------------------------------------------------------------
CREATE POLICY "orders_select_own_or_admin"
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_owner_or_staff());

CREATE POLICY "orders_insert_owner_only"
  ON public.orders
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_owner());

CREATE POLICY "orders_update_owner_only"
  ON public.orders
  FOR UPDATE
  TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

CREATE POLICY "orders_delete_owner_only"
  ON public.orders
  FOR DELETE
  TO authenticated
  USING (public.is_owner());

-- -----------------------------------------------------------------------------
-- 13. order_items policies
-- -----------------------------------------------------------------------------
CREATE POLICY "order_items_select_own_or_admin"
  ON public.order_items
  FOR SELECT
  TO authenticated
  USING (
    public.is_owner_or_staff()
    OR EXISTS (
      SELECT 1 FROM public.orders o
       WHERE o.id = order_id
         AND o.user_id = auth.uid()
    )
  );

CREATE POLICY "order_items_insert_owner_only"
  ON public.order_items
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_owner());

CREATE POLICY "order_items_update_owner_only"
  ON public.order_items
  FOR UPDATE
  TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

CREATE POLICY "order_items_delete_owner_only"
  ON public.order_items
  FOR DELETE
  TO authenticated
  USING (public.is_owner());

-- -----------------------------------------------------------------------------
-- 14. payments policies
-- -----------------------------------------------------------------------------
CREATE POLICY "payments_select_own_or_admin"
  ON public.payments
  FOR SELECT
  TO authenticated
  USING (
    public.is_owner_or_staff()
    OR EXISTS (
      SELECT 1 FROM public.orders o
       WHERE o.id = order_id
         AND o.user_id = auth.uid()
    )
  );

CREATE POLICY "payments_insert_owner_only"
  ON public.payments
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_owner());

CREATE POLICY "payments_update_owner_only"
  ON public.payments
  FOR UPDATE
  TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

CREATE POLICY "payments_delete_owner_only"
  ON public.payments
  FOR DELETE
  TO authenticated
  USING (public.is_owner());

-- -----------------------------------------------------------------------------
-- 15. order_status_history policies
-- -----------------------------------------------------------------------------
CREATE POLICY "order_status_history_select_own_or_admin"
  ON public.order_status_history
  FOR SELECT
  TO authenticated
  USING (
    public.is_owner_or_staff()
    OR EXISTS (
      SELECT 1 FROM public.orders o
       WHERE o.id = order_id
         AND o.user_id = auth.uid()
    )
  );

CREATE POLICY "order_status_history_insert_owner_only"
  ON public.order_status_history
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_owner());

CREATE POLICY "order_status_history_delete_owner_only"
  ON public.order_status_history
  FOR DELETE
  TO authenticated
  USING (public.is_owner());

-- -----------------------------------------------------------------------------
-- 16. coupons policies
-- -----------------------------------------------------------------------------
CREATE POLICY "coupons_select_active_or_admin"
  ON public.coupons
  FOR SELECT
  TO authenticated
  USING (
    public.is_owner_or_staff()
    OR (
      is_active = true
      AND (start_at IS NULL OR start_at <= timezone('utc', now()))
      AND (expires_at IS NULL OR expires_at > timezone('utc', now()))
    )
  );

CREATE POLICY "coupons_insert_owner_only"
  ON public.coupons
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_owner());

CREATE POLICY "coupons_update_owner_only"
  ON public.coupons
  FOR UPDATE
  TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

CREATE POLICY "coupons_delete_owner_only"
  ON public.coupons
  FOR DELETE
  TO authenticated
  USING (public.is_owner());

-- -----------------------------------------------------------------------------
-- 17. coupon_redemptions policies
-- -----------------------------------------------------------------------------
CREATE POLICY "coupon_redemptions_select_own_or_admin"
  ON public.coupon_redemptions
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_owner_or_staff());

CREATE POLICY "coupon_redemptions_insert_owner_only"
  ON public.coupon_redemptions
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_owner());

CREATE POLICY "coupon_redemptions_delete_owner_only"
  ON public.coupon_redemptions
  FOR DELETE
  TO authenticated
  USING (public.is_owner());

-- -----------------------------------------------------------------------------
-- 18. inventory_adjustments policies
-- -----------------------------------------------------------------------------
CREATE POLICY "inventory_adjustments_select_admin"
  ON public.inventory_adjustments
  FOR SELECT
  TO authenticated
  USING (public.is_owner_or_staff());

CREATE POLICY "inventory_adjustments_insert_owner_only"
  ON public.inventory_adjustments
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_owner());

CREATE POLICY "inventory_adjustments_delete_owner_only"
  ON public.inventory_adjustments
  FOR DELETE
  TO authenticated
  USING (public.is_owner());

-- -----------------------------------------------------------------------------
-- 19. newsletter_subscribers policies
-- -----------------------------------------------------------------------------
CREATE POLICY "newsletter_subscribers_insert_public"
  ON public.newsletter_subscribers
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY "newsletter_subscribers_select_owner_only"
  ON public.newsletter_subscribers
  FOR SELECT
  TO authenticated
  USING (public.is_owner());

CREATE POLICY "newsletter_subscribers_update_owner_only"
  ON public.newsletter_subscribers
  FOR UPDATE
  TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());

CREATE POLICY "newsletter_subscribers_delete_owner_only"
  ON public.newsletter_subscribers
  FOR DELETE
  TO authenticated
  USING (public.is_owner());

-- -----------------------------------------------------------------------------
-- 20. webhook_events policies (service_role bypasses RLS for webhooks)
-- -----------------------------------------------------------------------------
CREATE POLICY "webhook_events_select_owner_only"
  ON public.webhook_events
  FOR SELECT
  TO authenticated
  USING (public.is_owner());

CREATE POLICY "webhook_events_insert_owner_only"
  ON public.webhook_events
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_owner());

CREATE POLICY "webhook_events_delete_owner_only"
  ON public.webhook_events
  FOR DELETE
  TO authenticated
  USING (public.is_owner());

-- -----------------------------------------------------------------------------
-- Storage Buckets & storage.objects RLS Policies
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'product-images',
    'product-images',
    true,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif']
  ),
  (
    'category-images',
    'category-images',
    true,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif']
  ),
  (
    'store-assets',
    'store-assets',
    true,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/svg+xml']
  ),
  (
    'avatars',
    'avatars',
    true,
    2097152,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif']
  )
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Public read access for all four public storefront buckets
CREATE POLICY "storage_public_read_store_buckets"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (
    bucket_id IN ('product-images', 'category-images', 'store-assets', 'avatars')
  );

-- Owner-only upload/update/delete for catalog & store asset buckets
CREATE POLICY "storage_owner_insert_catalog_assets"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('product-images', 'category-images', 'store-assets')
    AND public.is_owner()
  );

CREATE POLICY "storage_owner_update_catalog_assets"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id IN ('product-images', 'category-images', 'store-assets')
    AND public.is_owner()
  )
  WITH CHECK (
    bucket_id IN ('product-images', 'category-images', 'store-assets')
    AND public.is_owner()
  );

CREATE POLICY "storage_owner_delete_catalog_assets"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('product-images', 'category-images', 'store-assets')
    AND public.is_owner()
  );

-- Authenticated users may manage only their own folder (<user_id>/*) in avatars; owners manage all
CREATE POLICY "storage_avatars_insert_own_or_owner"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (
      public.is_owner()
      OR (storage.foldername(name))[1] = auth.uid()::text
    )
  );

CREATE POLICY "storage_avatars_update_own_or_owner"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      public.is_owner()
      OR (storage.foldername(name))[1] = auth.uid()::text
    )
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (
      public.is_owner()
      OR (storage.foldername(name))[1] = auth.uid()::text
    )
  );

CREATE POLICY "storage_avatars_delete_own_or_owner"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      public.is_owner()
      OR (storage.foldername(name))[1] = auth.uid()::text
    )
  );
