-- =============================================================================
-- SPREAD E-Commerce Platform — Production Security & Transactional Hardening
-- Migration: 20261211000005_production_hardening.sql
--
-- Additive hardening on top of migrations 000001..000004:
-- 1. Blocks mark_payment_failed_transactional for non-Razorpay orders or
--    orders already in active/fulfilled lifecycle states.
-- 2. Blocks verify_payment_and_confirm_order for already-cancelled orders,
--    non-Razorpay orders, or mismatched gateway_order_id values.
-- 3. Atomically releases coupon_redemptions & decrements coupons.usage_count
--    inside restore_order_stock_transactional on first restoration.
-- 4. Revokes direct SELECT on products.cost_price from authenticated role and
--    exposes owner-only SECURITY DEFINER RPC get_owner_product_costs().
-- 5. Removes image/svg+xml from store-assets storage bucket allowed MIME types.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Hardened restore_order_stock_transactional (with atomic coupon rollback)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.restore_order_stock_transactional(
  p_order_id uuid,
  p_reason text DEFAULT 'Order cancelled',
  p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_variant_ids uuid[];
  v_item record;
  v_redemption record;
  v_prev_qty integer;
  v_new_qty integer;
  v_restored_count integer := 0;
  v_coupons_released integer := 0;
  v_now timestamptz := timezone('utc', now());
  v_effective_actor uuid;
  v_effective_reason text;
BEGIN
  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order ID is required' USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_order
    FROM public.orders
   WHERE id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found: %', p_order_id USING ERRCODE = 'P0002';
  END IF;

  -- Authorization check: privileged role, owner/staff, or order owner when already cancelled
  IF NOT (
    public._is_privileged_context()
    OR public.is_owner_or_staff()
    OR (auth.uid() = v_order.user_id AND v_order.order_status = 'cancelled')
  ) THEN
    RAISE EXCEPTION 'Unauthorized: cannot restore order stock' USING ERRCODE = '42501';
  END IF;

  -- Idempotency guard: stock & coupon redemptions can NEVER be restored twice
  IF v_order.stock_restored_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'restored', false,
      'already_restored_at', v_order.stock_restored_at,
      'items_restored', 0,
      'coupons_released', 0
    );
  END IF;

  v_effective_actor := COALESCE(p_actor_id, auth.uid());
  v_effective_reason := COALESCE(NULLIF(trim(p_reason), ''), 'Order stock restored: ' || v_order.order_number);

  -- Collect and lock all variants in ascending UUID order to avoid deadlocks
  SELECT array_agg(DISTINCT oi.variant_id ORDER BY oi.variant_id ASC)
    INTO v_variant_ids
    FROM public.order_items oi
   WHERE oi.order_id = v_order.id
     AND oi.variant_id IS NOT NULL;

  IF v_variant_ids IS NOT NULL AND array_length(v_variant_ids, 1) > 0 THEN
    PERFORM pv.id
       FROM public.product_variants pv
      WHERE pv.id = ANY(v_variant_ids)
      ORDER BY pv.id ASC
      FOR UPDATE;

    FOR v_item IN
      SELECT
        oi.variant_id,
        pv.product_id,
        SUM(oi.quantity)::integer AS total_qty,
        pv.stock_quantity,
        p.track_inventory
      FROM public.order_items oi
      JOIN public.product_variants pv ON pv.id = oi.variant_id
      JOIN public.products p ON p.id = pv.product_id
      WHERE oi.order_id = v_order.id
        AND oi.variant_id IS NOT NULL
      GROUP BY oi.variant_id, pv.product_id, pv.stock_quantity, p.track_inventory
      ORDER BY oi.variant_id ASC
    LOOP
      IF v_item.track_inventory THEN
        v_prev_qty := v_item.stock_quantity;
        v_new_qty := v_prev_qty + v_item.total_qty;

        UPDATE public.product_variants
           SET stock_quantity = v_new_qty,
               updated_at = v_now
         WHERE id = v_item.variant_id;

        INSERT INTO public.inventory_adjustments (
          product_id,
          variant_id,
          previous_quantity,
          adjustment_quantity,
          new_quantity,
          reason,
          adjusted_by
        ) VALUES (
          v_item.product_id,
          v_item.variant_id,
          v_prev_qty,
          v_item.total_qty,
          v_new_qty,
          v_effective_reason,
          v_effective_actor
        );

        v_restored_count := v_restored_count + 1;
      END IF;
    END LOOP;
  END IF;

  -- Atomically release any coupon redemption tied to this cancelled/failed order
  -- and decrement coupons.usage_count so single-use coupons are never permanently burned.
  FOR v_redemption IN
    SELECT cr.id, cr.coupon_id
      FROM public.coupon_redemptions cr
     WHERE cr.order_id = v_order.id
     ORDER BY cr.coupon_id ASC
  LOOP
    PERFORM c.id
       FROM public.coupons c
      WHERE c.id = v_redemption.coupon_id
      FOR UPDATE;

    DELETE FROM public.coupon_redemptions
     WHERE id = v_redemption.id;

    UPDATE public.coupons
       SET usage_count = GREATEST(0, usage_count - 1),
           updated_at = v_now
     WHERE id = v_redemption.coupon_id;

    v_coupons_released := v_coupons_released + 1;
  END LOOP;

  UPDATE public.orders
     SET stock_restored_at = v_now,
         updated_at = v_now
   WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'restored', true,
    'stock_restored_at', v_now,
    'items_restored', v_restored_count,
    'coupons_released', v_coupons_released
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Hardened verify_payment_and_confirm_order
-- Rejects already-cancelled orders (unless already paid), non-Razorpay orders,
-- and gateway_order_id mismatches.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.verify_payment_and_confirm_order(
  p_order_id uuid,
  p_gateway_order_id text,
  p_gateway_payment_id text,
  p_webhook_event_id text DEFAULT NULL,
  p_transaction_reference text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_now timestamptz := timezone('utc', now());
  v_next_status text;
BEGIN
  IF NOT (public._is_privileged_context() OR public.is_owner()) THEN
    RAISE EXCEPTION 'Unauthorized: payment verification must run in a trusted server context'
      USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL OR NULLIF(trim(COALESCE(p_gateway_payment_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Order ID and gateway payment ID are required' USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_order
    FROM public.orders
   WHERE id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found: %', p_order_id USING ERRCODE = 'P0002';
  END IF;

  SELECT *
    INTO v_payment
    FROM public.payments
   WHERE order_id = v_order.id
   ORDER BY created_at DESC
   LIMIT 1
   FOR UPDATE;

  -- Idempotent replay if already paid
  IF v_order.payment_status = 'paid' THEN
    RETURN jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'order_status', v_order.order_status,
      'payment_status', v_order.payment_status,
      'already_verified', true
    );
  END IF;

  -- Reject late payment verification on already-cancelled (and restocked) orders
  IF v_order.order_status = 'cancelled' THEN
    RAISE EXCEPTION 'Cannot verify payment for cancelled order %', v_order.order_number
      USING ERRCODE = 'P0001';
  END IF;

  -- Gateway verification applies strictly to online Razorpay orders
  IF v_order.payment_method <> 'razorpay' THEN
    RAISE EXCEPTION 'Payment gateway verification is only permitted for online Razorpay orders'
      USING ERRCODE = 'P0001';
  END IF;

  -- Defense-in-depth cross-order binding check
  IF v_payment.id IS NOT NULL
     AND v_payment.gateway_order_id IS NOT NULL
     AND NULLIF(trim(COALESCE(p_gateway_order_id, '')), '') IS NOT NULL
     AND v_payment.gateway_order_id <> trim(p_gateway_order_id) THEN
    RAISE EXCEPTION 'Gateway order ID mismatch for order %', v_order.order_number
      USING ERRCODE = 'P0001';
  END IF;

  IF v_payment.id IS NULL THEN
    INSERT INTO public.payments (
      order_id,
      payment_gateway,
      gateway_order_id,
      gateway_payment_id,
      amount,
      payment_status,
      transaction_reference,
      webhook_event_id,
      verified_at
    ) VALUES (
      v_order.id,
      v_order.payment_method,
      NULLIF(trim(p_gateway_order_id), ''),
      trim(p_gateway_payment_id),
      v_order.total_amount,
      'paid',
      COALESCE(NULLIF(trim(p_transaction_reference), ''), trim(p_gateway_payment_id)),
      NULLIF(trim(p_webhook_event_id), ''),
      v_now
    );
  ELSE
    UPDATE public.payments
       SET gateway_order_id = COALESCE(NULLIF(trim(p_gateway_order_id), ''), gateway_order_id),
           gateway_payment_id = trim(p_gateway_payment_id),
           payment_status = 'paid',
           transaction_reference = COALESCE(NULLIF(trim(p_transaction_reference), ''), trim(p_gateway_payment_id), transaction_reference),
           webhook_event_id = COALESCE(NULLIF(trim(p_webhook_event_id), ''), webhook_event_id),
           verified_at = COALESCE(verified_at, v_now),
           updated_at = v_now
     WHERE id = v_payment.id;
  END IF;

  v_next_status := CASE
    WHEN v_order.order_status = 'pending' THEN 'confirmed'
    ELSE v_order.order_status
  END;

  UPDATE public.orders
     SET payment_status = 'paid',
         order_status = v_next_status,
         updated_at = v_now
   WHERE id = v_order.id;

  IF v_order.order_status = 'pending' AND v_next_status = 'confirmed' THEN
    INSERT INTO public.order_status_history (
      order_id,
      previous_status,
      new_status,
      note,
      changed_by
    ) VALUES (
      v_order.id,
      'pending',
      'confirmed',
      'Payment verified (' || trim(p_gateway_payment_id) || ')',
      NULL
    );
  END IF;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'order_status', v_next_status,
    'payment_status', 'paid',
    'already_verified', false
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Hardened mark_payment_failed_transactional
-- Enforces payment_method = 'razorpay' and rejects orders already confirmed or
-- in fulfillment ('processing', 'packed', 'shipped', 'delivered').
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_payment_failed_transactional(
  p_order_id uuid,
  p_gateway_payment_id text DEFAULT NULL,
  p_webhook_event_id text DEFAULT NULL,
  p_reason text DEFAULT 'Online payment failed'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_now timestamptz := timezone('utc', now());
  v_restore_result jsonb;
BEGIN
  IF NOT (public._is_privileged_context() OR public.is_owner()) THEN
    RAISE EXCEPTION 'Unauthorized: payment failure update must run in a trusted server context'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_order
    FROM public.orders
   WHERE id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found: %', p_order_id USING ERRCODE = 'P0002';
  END IF;

  -- CRITICAL: Never allow online payment failure endpoint to cancel COD orders
  IF v_order.payment_method <> 'razorpay' THEN
    RAISE EXCEPTION 'Payment failure updates are only permitted for online Razorpay orders'
      USING ERRCODE = 'P0001';
  END IF;

  -- Never fail an already paid order
  IF v_order.payment_status = 'paid' THEN
    RETURN jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'order_status', v_order.order_status,
      'payment_status', v_order.payment_status,
      'ignored_already_paid', true
    );
  END IF;

  -- CRITICAL: Reject orders already confirmed or in active fulfillment
  IF v_order.order_status IN ('confirmed', 'processing', 'packed', 'shipped', 'delivered') THEN
    RAISE EXCEPTION 'Cannot mark order in status "%" as payment failed', v_order.order_status
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.payments
     SET payment_status = 'failed',
         gateway_payment_id = COALESCE(NULLIF(trim(p_gateway_payment_id), ''), gateway_payment_id),
         webhook_event_id = COALESCE(NULLIF(trim(p_webhook_event_id), ''), webhook_event_id),
         updated_at = v_now
   WHERE order_id = v_order.id;

  IF v_order.order_status <> 'cancelled' THEN
    UPDATE public.orders
       SET payment_status = 'failed',
           order_status = 'cancelled',
           cancelled_at = COALESCE(cancelled_at, v_now),
           updated_at = v_now
     WHERE id = v_order.id;

    INSERT INTO public.order_status_history (
      order_id,
      previous_status,
      new_status,
      note,
      changed_by
    ) VALUES (
      v_order.id,
      v_order.order_status,
      'cancelled',
      COALESCE(NULLIF(trim(p_reason), ''), 'Online payment failed'),
      NULL
    );
  ELSE
    UPDATE public.orders
       SET payment_status = 'failed',
           updated_at = v_now
     WHERE id = v_order.id;
  END IF;

  v_restore_result := public.restore_order_stock_transactional(
    v_order.id,
    COALESCE(NULLIF(trim(p_reason), ''), 'Payment failed: ' || v_order.order_number),
    NULL
  );

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'order_status', 'cancelled',
    'payment_status', 'failed',
    'stock_restored', COALESCE((v_restore_result ->> 'restored')::boolean, false),
    'ignored_already_paid', false
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Wholesale cost_price Column-Level Protection for `authenticated`
-- Revokes direct SELECT on public.products.cost_price from `authenticated` so
-- logged-in customers and staff can NEVER query cost_price via PostgREST.
-- Owners retrieve cost_price exclusively via SECURITY DEFINER RPC below.
-- -----------------------------------------------------------------------------
REVOKE SELECT ON public.products FROM authenticated;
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
) ON public.products TO authenticated;

CREATE OR REPLACE FUNCTION public.get_owner_product_costs(
  p_product_ids uuid[] DEFAULT NULL
)
RETURNS TABLE (
  product_id uuid,
  cost_price numeric(12,2)
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (public._is_privileged_context() OR public.is_owner()) THEN
    RAISE EXCEPTION 'Unauthorized: only store owners may read wholesale product cost prices'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT p.id AS product_id, p.cost_price
    FROM public.products p
   WHERE p_product_ids IS NULL OR p.id = ANY(p_product_ids);
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Storage Bucket Hardening — Disallow SVG Uploads in Public store-assets
-- -----------------------------------------------------------------------------
UPDATE storage.buckets
   SET allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif']
 WHERE id = 'store-assets';

-- -----------------------------------------------------------------------------
-- Function execution grants
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.restore_order_stock_transactional(uuid, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_payment_and_confirm_order(uuid, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mark_payment_failed_transactional(uuid, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_owner_product_costs(uuid[]) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.restore_order_stock_transactional(uuid, text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.verify_payment_and_confirm_order(uuid, text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_payment_failed_transactional(uuid, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_owner_product_costs(uuid[]) TO authenticated, service_role;
