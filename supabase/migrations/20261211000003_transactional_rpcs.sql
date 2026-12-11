-- =============================================================================
-- SPREAD E-Commerce Platform — ACID Transactional RPC Functions
-- Migration: 20261211000003_transactional_rpcs.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Internal helper: check whether caller is privileged (service_role / DB admin)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._is_privileged_context()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(auth.role(), '') = 'service_role'
         OR (
           session_user IN ('postgres', 'supabase_admin', 'supabase_auth_admin')
           AND COALESCE(auth.role(), '') NOT IN ('anon', 'authenticated')
         );
$$;

REVOKE ALL ON FUNCTION public._is_privileged_context() FROM PUBLIC;

-- -----------------------------------------------------------------------------
-- 1. restore_order_stock_transactional
-- Idempotently restores stock for a cancelled/failed order exactly once
-- (guarded by orders.stock_restored_at IS NULL under FOR UPDATE lock).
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
  v_prev_qty integer;
  v_new_qty integer;
  v_restored_count integer := 0;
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

  -- Idempotency guard: stock can NEVER be restored twice
  IF v_order.stock_restored_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'restored', false,
      'already_restored_at', v_order.stock_restored_at,
      'items_restored', 0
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

  UPDATE public.orders
     SET stock_restored_at = v_now,
         updated_at = v_now
   WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'restored', true,
    'stock_restored_at', v_now,
    'items_restored', v_restored_count
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. place_order_transactional
-- Full ACID checkout: idempotency lock, sorted FOR UPDATE variant locks,
-- server-side price/coupon/shipping/tax calculation, atomic stock decrement,
-- immutable snapshots, payment + status history + coupon redemption + cart clear.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.place_order_transactional(
  p_user_id uuid,
  p_shipping_address jsonb,
  p_payment_method text,
  p_idempotency_key text,
  p_coupon_code text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_items jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := timezone('utc', now());
  v_existing_order public.orders%ROWTYPE;
  v_settings public.store_settings%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_auth_email text;
  v_cart_id uuid;
  v_used_cart boolean := false;
  v_variant_ids uuid[];
  v_requested_items jsonb;
  v_item record;
  v_variant record;
  v_order_items_payload jsonb := '[]'::jsonb;
  v_subtotal numeric(12,2) := 0.00;
  v_discount_amount numeric(12,2) := 0.00;
  v_discounted_subtotal numeric(12,2) := 0.00;
  v_shipping_charge numeric(12,2) := 0.00;
  v_tax_amount numeric(12,2) := 0.00;
  v_total_amount numeric(12,2) := 0.00;
  v_requires_shipping boolean := false;
  v_unit_price numeric(12,2);
  v_line_total numeric(12,2);
  v_coupon public.coupons%ROWTYPE;
  v_normalized_coupon text;
  v_customer_redemptions integer := 0;
  v_tax_enabled boolean := false;
  v_tax_rate numeric(10,4) := 0;
  v_tax_inclusive boolean := true;
  v_cod_enabled boolean := true;
  v_online_enabled boolean := true;
  v_cod_max_amount numeric(12,2);
  v_order_id uuid;
  v_order_number text;
  v_initial_order_status text := 'pending';
  v_initial_payment_status text;
  v_customer_name text;
  v_customer_email text;
  v_customer_phone text;
  v_prev_qty integer;
  v_new_qty integer;
  v_deducted_qty integer;
  v_order_item jsonb;
BEGIN
  -- 1. Caller authentication & authorization
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'User ID is required' USING ERRCODE = '22023';
  END IF;

  IF NOT public._is_privileged_context() THEN
    IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
      RAISE EXCEPTION 'Unauthorized: checkout user mismatch' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- 2. Basic argument validation
  IF p_payment_method NOT IN ('cod', 'razorpay') THEN
    RAISE EXCEPTION 'Invalid payment method: %', p_payment_method USING ERRCODE = '22023';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) < 4 THEN
    RAISE EXCEPTION 'A valid idempotency key is required' USING ERRCODE = '22023';
  END IF;

  IF p_shipping_address IS NULL
     OR NULLIF(trim(p_shipping_address ->> 'full_name'), '') IS NULL
     OR NULLIF(trim(p_shipping_address ->> 'phone'), '') IS NULL
     OR NULLIF(trim(p_shipping_address ->> 'address_line_1'), '') IS NULL
     OR NULLIF(trim(p_shipping_address ->> 'city'), '') IS NULL
     OR NULLIF(trim(p_shipping_address ->> 'state'), '') IS NULL
     OR NULLIF(trim(p_shipping_address ->> 'postal_code'), '') IS NULL THEN
    RAISE EXCEPTION 'Complete shipping address is required' USING ERRCODE = '22023';
  END IF;

  -- 3. Transaction-scoped advisory lock on idempotency key to serialize concurrent retries
  PERFORM pg_advisory_xact_lock(hashtext('spread_order_idem:' || trim(p_idempotency_key)));

  SELECT *
    INTO v_existing_order
    FROM public.orders
   WHERE idempotency_key = trim(p_idempotency_key);

  IF FOUND THEN
    IF v_existing_order.user_id <> p_user_id AND NOT public._is_privileged_context() THEN
      RAISE EXCEPTION 'Idempotency key conflict' USING ERRCODE = '42501';
    END IF;

    RETURN jsonb_build_object(
      'order_id', v_existing_order.id,
      'order_number', v_existing_order.order_number,
      'order_status', v_existing_order.order_status,
      'payment_method', v_existing_order.payment_method,
      'payment_status', v_existing_order.payment_status,
      'subtotal', v_existing_order.subtotal,
      'discount_amount', v_existing_order.discount_amount,
      'shipping_charge', v_existing_order.shipping_charge,
      'tax_amount', v_existing_order.tax_amount,
      'total_amount', v_existing_order.total_amount,
      'coupon_code', v_existing_order.coupon_code,
      'idempotent_replay', true
    );
  END IF;

  -- 4. Load store settings & verify payment method is enabled
  SELECT * INTO v_settings FROM public.store_settings LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Store settings are not initialized' USING ERRCODE = 'P0002';
  END IF;

  v_cod_enabled := COALESCE((v_settings.payment_settings ->> 'cod_enabled')::boolean, true);
  v_online_enabled := COALESCE((v_settings.payment_settings ->> 'online_enabled')::boolean, true);

  IF p_payment_method = 'cod' AND NOT v_cod_enabled THEN
    RAISE EXCEPTION 'Cash on Delivery is currently disabled' USING ERRCODE = 'P0001';
  END IF;

  IF p_payment_method = 'razorpay' AND NOT v_online_enabled THEN
    RAISE EXCEPTION 'Online payment is currently disabled' USING ERRCODE = 'P0001';
  END IF;

  -- 5. Resolve checkout items (either explicit p_items or persisted user cart)
  SELECT c.id INTO v_cart_id FROM public.carts c WHERE c.user_id = p_user_id;

  IF p_items IS NOT NULL AND jsonb_typeof(p_items) = 'array' AND jsonb_array_length(p_items) > 0 THEN
    SELECT jsonb_agg(
             jsonb_build_object('variant_id', agg.variant_id, 'quantity', agg.quantity)
             ORDER BY agg.variant_id ASC
           )
      INTO v_requested_items
      FROM (
        SELECT
          (elem ->> 'variant_id')::uuid AS variant_id,
          SUM((elem ->> 'quantity')::integer)::integer AS quantity
        FROM jsonb_array_elements(p_items) AS elem
        GROUP BY (elem ->> 'variant_id')::uuid
      ) agg;
    v_used_cart := false;
  ELSE
    IF v_cart_id IS NULL THEN
      RAISE EXCEPTION 'Your cart is empty' USING ERRCODE = 'P0001';
    END IF;

    SELECT jsonb_agg(
             jsonb_build_object('variant_id', ci.variant_id, 'quantity', ci.quantity)
             ORDER BY ci.variant_id ASC
           )
      INTO v_requested_items
      FROM public.cart_items ci
     WHERE ci.cart_id = v_cart_id;
    v_used_cart := true;
  END IF;

  IF v_requested_items IS NULL OR jsonb_array_length(v_requested_items) = 0 THEN
    RAISE EXCEPTION 'Your cart is empty' USING ERRCODE = 'P0001';
  END IF;

  SELECT array_agg((elem ->> 'variant_id')::uuid ORDER BY (elem ->> 'variant_id')::uuid ASC)
    INTO v_variant_ids
    FROM jsonb_array_elements(v_requested_items) AS elem;

  -- 6. Acquire FOR UPDATE locks on all variants in deterministic ascending UUID order (deadlock-free)
  PERFORM pv.id
     FROM public.product_variants pv
    WHERE pv.id = ANY(v_variant_ids)
    ORDER BY pv.id ASC
    FOR UPDATE;

  -- 7. Validate every variant, verify live stock, compute server-side prices
  FOR v_item IN
    SELECT
      (elem ->> 'variant_id')::uuid AS variant_id,
      (elem ->> 'quantity')::integer AS quantity
    FROM jsonb_array_elements(v_requested_items) AS elem
    ORDER BY (elem ->> 'variant_id')::uuid ASC
  LOOP
    IF v_item.quantity IS NULL OR v_item.quantity <= 0 THEN
      RAISE EXCEPTION 'Item quantity must be greater than zero' USING ERRCODE = '22023';
    END IF;

    SELECT
      pv.id AS variant_id,
      pv.product_id,
      pv.title AS variant_title,
      pv.sku AS variant_sku,
      pv.attributes AS variant_attributes,
      pv.price_override,
      pv.stock_quantity,
      pv.is_available,
      p.name AS product_name,
      p.selling_price,
      p.main_image_url,
      p.product_status,
      p.track_inventory,
      p.continue_selling_out_of_stock,
      p.requires_shipping
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = v_item.variant_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product variant not found: %', v_item.variant_id USING ERRCODE = 'P0002';
    END IF;

    IF v_variant.product_status <> 'published' OR NOT v_variant.is_available THEN
      RAISE EXCEPTION 'Product "%" (%) is currently unavailable', v_variant.product_name, v_variant.variant_title
        USING ERRCODE = 'P0001';
    END IF;

    IF v_variant.track_inventory
       AND NOT v_variant.continue_selling_out_of_stock
       AND v_variant.stock_quantity < v_item.quantity THEN
      RAISE EXCEPTION 'Insufficient stock for "%" (%): requested %, available %',
        v_variant.product_name, v_variant.variant_title, v_item.quantity, v_variant.stock_quantity
        USING ERRCODE = 'P0001';
    END IF;

    -- Server-side pricing ONLY (never trust client-sent prices)
    v_unit_price := round(COALESCE(v_variant.price_override, v_variant.selling_price)::numeric, 2);
    v_line_total := round((v_unit_price * v_item.quantity)::numeric, 2);
    v_subtotal := round((v_subtotal + v_line_total)::numeric, 2);

    IF v_variant.requires_shipping THEN
      v_requires_shipping := true;
    END IF;

    v_order_items_payload := v_order_items_payload || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_variant.product_id,
        'variant_id', v_variant.variant_id,
        'product_name_snapshot', v_variant.product_name,
        'variant_attributes_snapshot', COALESCE(v_variant.variant_attributes, '{}'::jsonb),
        'sku_snapshot', v_variant.variant_sku,
        'image_snapshot', v_variant.main_image_url,
        'quantity', v_item.quantity,
        'unit_price', v_unit_price,
        'total_price', v_line_total,
        'track_inventory', v_variant.track_inventory,
        'previous_stock', v_variant.stock_quantity
      )
    );
  END LOOP;

  -- 8. Validate and apply coupon (with FOR UPDATE lock on coupon row)
  IF p_coupon_code IS NOT NULL AND length(trim(p_coupon_code)) > 0 THEN
    v_normalized_coupon := upper(trim(p_coupon_code));

    SELECT *
      INTO v_coupon
      FROM public.coupons
     WHERE code = v_normalized_coupon
     FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Coupon code "%" does not exist', v_normalized_coupon USING ERRCODE = 'P0001';
    END IF;

    IF NOT v_coupon.is_active THEN
      RAISE EXCEPTION 'Coupon "%" is no longer active', v_normalized_coupon USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.start_at IS NOT NULL AND v_coupon.start_at > v_now THEN
      RAISE EXCEPTION 'Coupon "%" is not yet valid', v_normalized_coupon USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at <= v_now THEN
      RAISE EXCEPTION 'Coupon "%" has expired', v_normalized_coupon USING ERRCODE = 'P0001';
    END IF;

    IF v_subtotal < v_coupon.minimum_purchase THEN
      RAISE EXCEPTION 'Minimum purchase of % required for coupon "%"', v_coupon.minimum_purchase, v_normalized_coupon
        USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.usage_limit IS NOT NULL AND v_coupon.usage_count >= v_coupon.usage_limit THEN
      RAISE EXCEPTION 'Coupon "%" has reached its usage limit', v_normalized_coupon USING ERRCODE = 'P0001';
    END IF;

    SELECT COUNT(*)::integer
      INTO v_customer_redemptions
      FROM public.coupon_redemptions cr
     WHERE cr.coupon_id = v_coupon.id
       AND cr.user_id = p_user_id;

    IF v_customer_redemptions >= v_coupon.per_customer_limit THEN
      RAISE EXCEPTION 'You have already used coupon "%" the maximum number of times', v_normalized_coupon
        USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.discount_type = 'percentage' THEN
      v_discount_amount := round((v_subtotal * v_coupon.discount_value / 100.0)::numeric, 2);
      IF v_coupon.maximum_discount IS NOT NULL AND v_discount_amount > v_coupon.maximum_discount THEN
        v_discount_amount := v_coupon.maximum_discount;
      END IF;
    ELSE
      v_discount_amount := round(v_coupon.discount_value::numeric, 2);
    END IF;

    IF v_discount_amount > v_subtotal THEN
      v_discount_amount := v_subtotal;
    END IF;
  END IF;

  -- 9. Compute shipping and tax from store_settings
  v_discounted_subtotal := GREATEST(0.00, round((v_subtotal - v_discount_amount)::numeric, 2));

  IF NOT v_requires_shipping THEN
    v_shipping_charge := 0.00;
  ELSIF v_settings.free_shipping_threshold > 0 AND v_discounted_subtotal >= v_settings.free_shipping_threshold THEN
    v_shipping_charge := 0.00;
  ELSE
    v_shipping_charge := round(v_settings.shipping_charge::numeric, 2);
  END IF;

  v_tax_enabled := COALESCE((v_settings.tax_configuration ->> 'enabled')::boolean, false);
  v_tax_rate := COALESCE((v_settings.tax_configuration ->> 'rate_percent')::numeric, 0);
  v_tax_inclusive := COALESCE((v_settings.tax_configuration ->> 'inclusive')::boolean, true);

  IF v_tax_enabled AND v_tax_rate > 0 THEN
    IF v_tax_inclusive THEN
      v_tax_amount := round((v_discounted_subtotal - (v_discounted_subtotal / (1.0 + v_tax_rate / 100.0)))::numeric, 2);
      v_total_amount := round((v_discounted_subtotal + v_shipping_charge)::numeric, 2);
    ELSE
      v_tax_amount := round((v_discounted_subtotal * (v_tax_rate / 100.0))::numeric, 2);
      v_total_amount := round((v_discounted_subtotal + v_shipping_charge + v_tax_amount)::numeric, 2);
    END IF;
  ELSE
    v_tax_amount := 0.00;
    v_total_amount := round((v_discounted_subtotal + v_shipping_charge)::numeric, 2);
  END IF;

  IF p_payment_method = 'cod' AND (v_settings.payment_settings ? 'cod_max_order_amount') THEN
    v_cod_max_amount := NULLIF(v_settings.payment_settings ->> 'cod_max_order_amount', '')::numeric(12,2);
    IF v_cod_max_amount IS NOT NULL AND v_total_amount > v_cod_max_amount THEN
      RAISE EXCEPTION 'Cash on Delivery is unavailable for orders above %', v_cod_max_amount
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- 10. Resolve customer snapshot
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  SELECT u.email INTO v_auth_email FROM auth.users u WHERE u.id = p_user_id;

  v_customer_name := COALESCE(
    NULLIF(trim(p_shipping_address ->> 'full_name'), ''),
    NULLIF(trim(v_profile.full_name), ''),
    'Customer'
  );
  v_customer_email := COALESCE(
    NULLIF(trim(v_profile.email), ''),
    NULLIF(trim(v_auth_email), ''),
    ''
  );
  v_customer_phone := COALESCE(
    NULLIF(trim(p_shipping_address ->> 'phone'), ''),
    NULLIF(trim(v_profile.phone), ''),
    ''
  );

  -- 11. Generate unique order number and insert order
  v_order_number := 'SPD-' || to_char(v_now, 'YYYYMMDD') || '-' || lpad(nextval('public.order_number_seq')::text, 5, '0');
  v_initial_payment_status := CASE WHEN p_payment_method = 'razorpay' THEN 'pending' ELSE 'unpaid' END;

  INSERT INTO public.orders (
    order_number,
    user_id,
    idempotency_key,
    order_status,
    payment_method,
    payment_status,
    subtotal,
    shipping_charge,
    discount_amount,
    tax_amount,
    total_amount,
    coupon_code,
    shipping_address_snapshot,
    customer_name_snapshot,
    customer_email_snapshot,
    customer_phone_snapshot,
    notes
  ) VALUES (
    v_order_number,
    p_user_id,
    trim(p_idempotency_key),
    v_initial_order_status,
    p_payment_method,
    v_initial_payment_status,
    v_subtotal,
    v_shipping_charge,
    v_discount_amount,
    v_tax_amount,
    v_total_amount,
    v_normalized_coupon,
    p_shipping_address,
    v_customer_name,
    v_customer_email,
    v_customer_phone,
    NULLIF(trim(COALESCE(p_notes, '')), '')
  )
  RETURNING id INTO v_order_id;

  -- 12. Insert order_items snapshots and atomically decrement stock + write audit logs
  FOR v_order_item IN SELECT * FROM jsonb_array_elements(v_order_items_payload)
  LOOP
    INSERT INTO public.order_items (
      order_id,
      product_id,
      variant_id,
      product_name_snapshot,
      variant_attributes_snapshot,
      sku_snapshot,
      image_snapshot,
      quantity,
      unit_price,
      total_price
    ) VALUES (
      v_order_id,
      (v_order_item ->> 'product_id')::uuid,
      (v_order_item ->> 'variant_id')::uuid,
      v_order_item ->> 'product_name_snapshot',
      COALESCE(v_order_item -> 'variant_attributes_snapshot', '{}'::jsonb),
      v_order_item ->> 'sku_snapshot',
      NULLIF(v_order_item ->> 'image_snapshot', ''),
      (v_order_item ->> 'quantity')::integer,
      (v_order_item ->> 'unit_price')::numeric(12,2),
      (v_order_item ->> 'total_price')::numeric(12,2)
    );

    IF (v_order_item ->> 'track_inventory')::boolean THEN
      v_prev_qty := (v_order_item ->> 'previous_stock')::integer;
      v_new_qty := GREATEST(0, v_prev_qty - (v_order_item ->> 'quantity')::integer);
      v_deducted_qty := v_new_qty - v_prev_qty;

      UPDATE public.product_variants
         SET stock_quantity = v_new_qty,
             updated_at = v_now
       WHERE id = (v_order_item ->> 'variant_id')::uuid;

      IF v_deducted_qty <> 0 THEN
        INSERT INTO public.inventory_adjustments (
          product_id,
          variant_id,
          previous_quantity,
          adjustment_quantity,
          new_quantity,
          reason,
          adjusted_by
        ) VALUES (
          (v_order_item ->> 'product_id')::uuid,
          (v_order_item ->> 'variant_id')::uuid,
          v_prev_qty,
          v_deducted_qty,
          v_new_qty,
          'Order placed: ' || v_order_number,
          p_user_id
        );
      END IF;
    END IF;
  END LOOP;

  -- 13. Insert initial payment record
  INSERT INTO public.payments (
    order_id,
    payment_gateway,
    amount,
    payment_status
  ) VALUES (
    v_order_id,
    p_payment_method,
    v_total_amount,
    v_initial_payment_status
  );

  -- 14. Insert initial order status history entry
  INSERT INTO public.order_status_history (
    order_id,
    previous_status,
    new_status,
    note,
    changed_by
  ) VALUES (
    v_order_id,
    NULL,
    v_initial_order_status,
    CASE
      WHEN p_payment_method = 'cod' THEN 'Order placed with Cash on Delivery'
      ELSE 'Order created awaiting online payment verification'
    END,
    p_user_id
  );

  -- 15. Record coupon redemption and increment coupon usage count
  IF v_coupon.id IS NOT NULL THEN
    INSERT INTO public.coupon_redemptions (
      coupon_id,
      user_id,
      order_id,
      discount_amount
    ) VALUES (
      v_coupon.id,
      p_user_id,
      v_order_id,
      v_discount_amount
    );

    UPDATE public.coupons
       SET usage_count = usage_count + 1,
           updated_at = v_now
     WHERE id = v_coupon.id;
  END IF;

  -- 16. Clear cart items
  IF v_cart_id IS NOT NULL THEN
    IF v_used_cart THEN
      DELETE FROM public.cart_items WHERE cart_id = v_cart_id;
    ELSE
      DELETE FROM public.cart_items
       WHERE cart_id = v_cart_id
         AND variant_id = ANY(v_variant_ids);
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'order_status', v_initial_order_status,
    'payment_method', p_payment_method,
    'payment_status', v_initial_payment_status,
    'subtotal', v_subtotal,
    'discount_amount', v_discount_amount,
    'shipping_charge', v_shipping_charge,
    'tax_amount', v_tax_amount,
    'total_amount', v_total_amount,
    'coupon_code', v_normalized_coupon,
    'idempotent_replay', false
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. adjust_inventory_transactional
-- Owner-only atomic stock adjustment preventing negative quantities and writing
-- a mandatory audit row in inventory_adjustments.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.adjust_inventory_transactional(
  p_variant_id uuid,
  p_adjustment integer,
  p_reason text,
  p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_variant public.product_variants%ROWTYPE;
  v_new_qty integer;
  v_adjustment_id uuid;
  v_now timestamptz := timezone('utc', now());
  v_effective_actor uuid;
BEGIN
  IF NOT (public._is_privileged_context() OR public.is_owner()) THEN
    RAISE EXCEPTION 'Unauthorized: only store owners may adjust inventory' USING ERRCODE = '42501';
  END IF;

  IF p_variant_id IS NULL THEN
    RAISE EXCEPTION 'Variant ID is required' USING ERRCODE = '22023';
  END IF;

  IF p_adjustment IS NULL OR p_adjustment = 0 THEN
    RAISE EXCEPTION 'Adjustment quantity must be a non-zero integer' USING ERRCODE = '22023';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'A reason is required for inventory adjustments' USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_variant
    FROM public.product_variants
   WHERE id = p_variant_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product variant not found: %', p_variant_id USING ERRCODE = 'P0002';
  END IF;

  v_new_qty := v_variant.stock_quantity + p_adjustment;
  IF v_new_qty < 0 THEN
    RAISE EXCEPTION 'Insufficient stock: cannot reduce % by % (resulting stock would be negative)',
      v_variant.stock_quantity, abs(p_adjustment)
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.product_variants
     SET stock_quantity = v_new_qty,
         updated_at = v_now
   WHERE id = v_variant.id;

  v_effective_actor := COALESCE(p_actor_id, auth.uid());

  INSERT INTO public.inventory_adjustments (
    product_id,
    variant_id,
    previous_quantity,
    adjustment_quantity,
    new_quantity,
    reason,
    adjusted_by
  ) VALUES (
    v_variant.product_id,
    v_variant.id,
    v_variant.stock_quantity,
    p_adjustment,
    v_new_qty,
    trim(p_reason),
    v_effective_actor
  )
  RETURNING id INTO v_adjustment_id;

  RETURN jsonb_build_object(
    'adjustment_id', v_adjustment_id,
    'product_id', v_variant.product_id,
    'variant_id', v_variant.id,
    'previous_quantity', v_variant.stock_quantity,
    'adjustment_quantity', p_adjustment,
    'new_quantity', v_new_qty
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. update_order_status_transactional
-- Enforces strict order lifecycle state machine, logs order_status_history,
-- updates courier/tracking & timestamps, marks COD paid on delivery, and calls
-- idempotent stock restoration when transitioning to cancelled.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_order_status_transactional(
  p_order_id uuid,
  p_new_status text,
  p_note text DEFAULT NULL,
  p_courier_name text DEFAULT NULL,
  p_tracking_number text DEFAULT NULL,
  p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_now timestamptz := timezone('utc', now());
  v_is_valid boolean := false;
  v_is_admin boolean := false;
  v_effective_actor uuid;
  v_restore_result jsonb := NULL;
  v_new_payment_status text;
BEGIN
  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order ID is required' USING ERRCODE = '22023';
  END IF;

  IF p_new_status NOT IN ('pending', 'confirmed', 'processing', 'packed', 'shipped', 'delivered', 'cancelled') THEN
    RAISE EXCEPTION 'Invalid target order status: %', p_new_status USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_order
    FROM public.orders
   WHERE id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found: %', p_order_id USING ERRCODE = 'P0002';
  END IF;

  v_is_admin := public._is_privileged_context() OR public.is_owner_or_staff();

  -- Authorization check: admins/staff may execute valid lifecycle transitions;
  -- customers may only cancel their own pending/confirmed orders.
  IF NOT v_is_admin THEN
    IF auth.uid() IS NULL
       OR auth.uid() <> v_order.user_id
       OR p_new_status <> 'cancelled'
       OR v_order.order_status NOT IN ('pending', 'confirmed') THEN
      RAISE EXCEPTION 'Unauthorized: cannot transition order from "%" to "%"',
        v_order.order_status, p_new_status
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Strict state machine transition validation
  v_is_valid := CASE v_order.order_status
    WHEN 'pending'    THEN p_new_status IN ('confirmed', 'cancelled')
    WHEN 'confirmed'  THEN p_new_status IN ('processing', 'cancelled')
    WHEN 'processing' THEN p_new_status IN ('packed', 'cancelled')
    WHEN 'packed'     THEN p_new_status IN ('shipped', 'cancelled')
    WHEN 'shipped'    THEN p_new_status IN ('delivered')
    WHEN 'delivered'  THEN false
    WHEN 'cancelled'  THEN false
    ELSE false
  END;

  IF NOT v_is_valid THEN
    RAISE EXCEPTION 'Invalid order status transition from "%" to "%"',
      v_order.order_status, p_new_status
      USING ERRCODE = 'P0001';
  END IF;

  v_effective_actor := COALESCE(p_actor_id, auth.uid());
  v_new_payment_status := v_order.payment_status;

  -- Automatically settle COD payment on delivery
  IF p_new_status = 'delivered'
     AND v_order.payment_method = 'cod'
     AND v_order.payment_status IN ('unpaid', 'pending') THEN
    v_new_payment_status := 'paid';

    UPDATE public.payments
       SET payment_status = 'paid',
           verified_at = COALESCE(verified_at, v_now),
           updated_at = v_now
     WHERE order_id = v_order.id;
  END IF;

  UPDATE public.orders
     SET order_status = p_new_status,
         payment_status = v_new_payment_status,
         courier_name = COALESCE(NULLIF(trim(p_courier_name), ''), courier_name),
         tracking_number = COALESCE(NULLIF(trim(p_tracking_number), ''), tracking_number),
         shipped_at = CASE WHEN p_new_status = 'shipped' THEN COALESCE(shipped_at, v_now) ELSE shipped_at END,
         delivered_at = CASE WHEN p_new_status = 'delivered' THEN COALESCE(delivered_at, v_now) ELSE delivered_at END,
         cancelled_at = CASE WHEN p_new_status = 'cancelled' THEN COALESCE(cancelled_at, v_now) ELSE cancelled_at END,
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
    p_new_status,
    NULLIF(trim(COALESCE(p_note, '')), ''),
    v_effective_actor
  );

  IF p_new_status = 'cancelled' THEN
    v_restore_result := public.restore_order_stock_transactional(
      v_order.id,
      COALESCE(NULLIF(trim(p_note), ''), 'Order cancelled: ' || v_order.order_number),
      v_effective_actor
    );
  END IF;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'previous_status', v_order.order_status,
    'order_status', p_new_status,
    'payment_status', v_new_payment_status,
    'stock_restored', COALESCE((v_restore_result ->> 'restored')::boolean, false),
    'updated_at', v_now
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. verify_payment_and_confirm_order
-- Service-role / owner only. Idempotently marks online payment paid after
-- server-side cryptographic signature verification and confirms pending orders.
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
-- 6. mark_payment_failed_transactional
-- Service-role / owner only. Marks an unpaid online order failed, cancels it,
-- and safely restores reserved stock idempotently.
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
-- 7. upsert_cart_item_transactional
-- Safely inserts, merges ('add'), or sets ('set') cart item quantities against
-- live published variant availability and inventory limits.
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
  v_cart_id uuid;
  v_variant record;
  v_existing_qty integer := 0;
  v_target_qty integer;
  v_cart_item_id uuid;
  v_now timestamptz := timezone('utc', now());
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
      RAISE EXCEPTION 'Only % unit(s) available in stock for "%" (%)',
        v_variant.stock_quantity, v_variant.product_name, v_variant.title
        USING ERRCODE = 'P0001';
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

-- -----------------------------------------------------------------------------
-- Function execution grants
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.restore_order_stock_transactional(uuid, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.place_order_transactional(uuid, jsonb, text, text, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adjust_inventory_transactional(uuid, integer, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_order_status_transactional(uuid, text, text, text, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_payment_and_confirm_order(uuid, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mark_payment_failed_transactional(uuid, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.upsert_cart_item_transactional(uuid, uuid, integer, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.restore_order_stock_transactional(uuid, text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.place_order_transactional(uuid, jsonb, text, text, text, text, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.adjust_inventory_transactional(uuid, integer, text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_order_status_transactional(uuid, text, text, text, text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.verify_payment_and_confirm_order(uuid, text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_payment_failed_transactional(uuid, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.upsert_cart_item_transactional(uuid, uuid, integer, text) TO authenticated, service_role;
