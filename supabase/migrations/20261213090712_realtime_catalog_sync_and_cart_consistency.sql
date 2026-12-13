-- =============================================================================
-- Famous Fashion Hub — Realtime Catalog Sync, Performance Indexes & Cart Fix
-- Migration: 20261213090712_realtime_catalog_sync_and_cart_consistency.sql
--
-- 1. Adds catalog tables to `supabase_realtime` publication cleanly:
--    - `public.products` uses an explicit PostgreSQL 15 column list that
--      STRICTLY EXCLUDES wholesale `cost_price` and heavy `search_vector`.
--    - Adds `public.product_images`, `public.product_variants`, and
--      `public.categories` for live storefront synchronization.
-- 2. Adds composite indexes for faster storefront & variant lookups.
-- 3. Hardens `upsert_cart_item_transactional` so customers can smoothly reduce
--    quantity on an over-stock cart item (clamping to available stock) instead
--    of being rejected when live inventory drops below their existing cart qty.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Supabase Realtime publication (excluding sensitive cost_price column)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
        FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'products'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.products (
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
        created_at,
        updated_at
      );
    END IF;

    IF NOT EXISTS (
      SELECT 1
        FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'product_images'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.product_images;
    END IF;

    IF NOT EXISTS (
      SELECT 1
        FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'product_variants'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.product_variants;
    END IF;

    IF NOT EXISTS (
      SELECT 1
        FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'categories'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.categories;
    END IF;
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Performance indexes for storefront & availability lookups
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_product_variants_product_available
  ON public.product_variants(product_id, is_available);

CREATE INDEX IF NOT EXISTS idx_products_slug_status
  ON public.products(slug, product_status);

-- -----------------------------------------------------------------------------
-- 3. Cart quantity reduction fix on over-stock variants
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upsert_cart_item_transactional(
  p_user_id uuid,
  p_variant_id uuid,
  p_quantity integer,
  p_mode text DEFAULT 'add'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := timezone('utc', now());
  v_cart_id uuid;
  v_variant record;
  v_existing_qty integer := 0;
  v_target_qty integer;
  v_cart_item_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_variant_id IS NULL THEN
    RAISE EXCEPTION 'User ID and variant ID are required' USING ERRCODE = '22023';
  END IF;

  IF NOT public._is_privileged_context() THEN
    IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
      RAISE EXCEPTION 'Unauthorized: cannot modify another user''s cart' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_mode NOT IN ('add', 'set') THEN
    RAISE EXCEPTION 'Invalid cart mode: % (expected ''add'' or ''set'')', p_mode USING ERRCODE = '22023';
  END IF;

  -- Ensure user cart exists
  INSERT INTO public.carts (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT id INTO v_cart_id FROM public.carts WHERE user_id = p_user_id;

  -- Handle item removal when mode = 'set' and quantity <= 0
  IF p_mode = 'set' AND (p_quantity IS NULL OR p_quantity <= 0) THEN
    DELETE FROM public.cart_items
     WHERE cart_id = v_cart_id
       AND variant_id = p_variant_id;

    RETURN jsonb_build_object(
      'cart_id', v_cart_id,
      'variant_id', p_variant_id,
      'quantity', 0,
      'removed', true
    );
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than zero' USING ERRCODE = '22023';
  END IF;

  -- Read variant + parent product
  SELECT
    pv.id,
    pv.product_id,
    pv.title,
    pv.stock_quantity,
    pv.is_available,
    p.name AS product_name,
    p.product_status,
    p.track_inventory,
    p.continue_selling_out_of_stock
  INTO v_variant
  FROM public.product_variants pv
  JOIN public.products p ON p.id = pv.product_id
  WHERE pv.id = p_variant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product variant not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_variant.product_status <> 'published' OR NOT v_variant.is_available THEN
    RAISE EXCEPTION 'This product variant is currently unavailable' USING ERRCODE = 'P0001';
  END IF;

  -- Lock existing cart item row if present
  SELECT ci.quantity
    INTO v_existing_qty
    FROM public.cart_items ci
   WHERE ci.cart_id = v_cart_id
     AND ci.variant_id = p_variant_id
   FOR UPDATE;

  IF NOT FOUND THEN
    v_existing_qty := 0;
  END IF;

  v_target_qty := CASE
    WHEN p_mode = 'add' THEN v_existing_qty + p_quantity
    ELSE p_quantity
  END;

  IF v_variant.track_inventory AND NOT v_variant.continue_selling_out_of_stock THEN
    IF v_variant.stock_quantity <= 0 THEN
      RAISE EXCEPTION '"%" (%) is currently out of stock', v_variant.product_name, v_variant.title
        USING ERRCODE = 'P0001';
    END IF;
    IF v_target_qty > v_variant.stock_quantity THEN
      IF p_mode = 'set'
         AND v_existing_qty > v_variant.stock_quantity
         AND v_target_qty < v_existing_qty THEN
        -- Smoothly clamp down to available stock when user reduces an over-stock cart item
        v_target_qty := v_variant.stock_quantity;
      ELSE
        RAISE EXCEPTION 'Only % unit(s) available in stock for "%" (%)',
          v_variant.stock_quantity, v_variant.product_name, v_variant.title
          USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;

  INSERT INTO public.cart_items (cart_id, product_id, variant_id, quantity)
  VALUES (v_cart_id, v_variant.product_id, v_variant.id, v_target_qty)
  ON CONFLICT (cart_id, variant_id) DO UPDATE
    SET quantity = EXCLUDED.quantity,
        updated_at = v_now
  RETURNING id INTO v_cart_item_id;

  RETURN jsonb_build_object(
    'cart_item_id', v_cart_item_id,
    'cart_id', v_cart_id,
    'product_id', v_variant.product_id,
    'variant_id', v_variant.id,
    'quantity', v_target_qty,
    'available_stock', v_variant.stock_quantity,
    'removed', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_cart_item_transactional(uuid, uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_cart_item_transactional(uuid, uuid, integer, text) TO authenticated, service_role;
