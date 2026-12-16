-- =============================================================================
-- Production Hardening v2: Retry-Safe Webhooks, Cart-Safe Razorpay Lifecycle,
-- RBAC Tightening, and Atomic COD Settlement
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Upgrade webhook_events for retry-safe idempotency
-- Prevents transient processing failures from permanently blocking Razorpay
-- webhook retries as "duplicate".
-- -----------------------------------------------------------------------------
ALTER TABLE public.webhook_events
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing', 'processed', 'failed')),
  ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 1
    CHECK (attempts >= 1),
  ADD COLUMN IF NOT EXISTS last_error text,
  ADD COLUMN IF NOT EXISTS received_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  ADD COLUMN IF NOT EXISTS last_attempted_at timestamptz NOT NULL DEFAULT timezone('utc', now());

ALTER TABLE public.webhook_events
  ALTER COLUMN processed_at DROP NOT NULL,
  ALTER COLUMN processed_at DROP DEFAULT;

UPDATE public.webhook_events
   SET status = 'processed',
       processed_at = COALESCE(processed_at, received_at)
 WHERE processed_at IS NOT NULL
   AND status = 'processing';

CREATE INDEX IF NOT EXISTS idx_webhook_events_status_attempted
  ON public.webhook_events(gateway, status, last_attempted_at DESC);

-- -----------------------------------------------------------------------------
-- 2. Service-role email lookup helper (avoids auth.admin.listUsers pagination bug)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_auth_user_id_by_email(p_email text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_user_id uuid;
  v_normalized text := lower(trim(COALESCE(p_email, '')));
BEGIN
  IF NOT public._is_privileged_context() THEN
    RAISE EXCEPTION 'Unauthorized: privileged context required' USING ERRCODE = '42501';
  END IF;

  IF v_normalized = '' THEN
    RETURN NULL;
  END IF;

  SELECT u.id
    INTO v_user_id
    FROM auth.users u
   WHERE lower(trim(COALESCE(u.email, ''))) = v_normalized
   ORDER BY u.created_at ASC
   LIMIT 1;

  RETURN v_user_id;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Hardened place_order_transactional:
--    - Enforces idempotency user ownership unconditionally
--    - Checks both online_enabled and razorpay_enabled
--    - Enforces upper quantity bound (1..50 per line item)
--    - Auto-confirms zero-total orders (e.g., 100% coupon discount)
--    - Preserves cart_items for pending online/Partial-COD checkouts until verified
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.place_order_transactional(
  p_user_id uuid,
  p_shipping_address jsonb,
  p_payment_method text,
  p_idempotency_key text,
  p_coupon_code text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_items jsonb DEFAULT NULL,
  p_cod_advance_amount numeric DEFAULT NULL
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
  v_variant_color text;
  v_variant_image text;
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
  v_razorpay_enabled boolean := true;
  v_cod_max_amount numeric(12,2);
  v_cod_min_advance numeric(12,2) := 0.00;
  v_effective_min_advance numeric(12,2) := 0.00;
  v_cod_advance_amount numeric(12,2) := 0.00;
  v_cod_balance_amount numeric(12,2) := 0.00;
  v_order_id uuid;
  v_order_number text;
  v_initial_order_status text := 'pending';
  v_initial_payment_status text;
  v_initial_payment_gateway text;
  v_initial_payment_amount numeric(12,2);
  v_history_note text;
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

  -- 3. Transaction-scoped advisory lock on idempotency key
  PERFORM pg_advisory_xact_lock(hashtext('ffh_order_idem:' || trim(p_idempotency_key)));

  SELECT *
    INTO v_existing_order
    FROM public.orders
   WHERE idempotency_key = trim(p_idempotency_key);

  IF FOUND THEN
    IF v_existing_order.user_id <> p_user_id THEN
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
      'cod_advance_amount', v_existing_order.cod_advance_amount,
      'cod_balance_amount', v_existing_order.cod_balance_amount,
      'coupon_code', v_existing_order.coupon_code,
      'idempotent_replay', true
    );
  END IF;

  -- 4. Load store settings & verify payment method availability
  SELECT * INTO v_settings FROM public.store_settings LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Store settings are not initialized' USING ERRCODE = 'P0002';
  END IF;

  v_cod_enabled := COALESCE((v_settings.payment_settings ->> 'cod_enabled')::boolean, true);
  v_online_enabled := COALESCE((v_settings.payment_settings ->> 'online_enabled')::boolean, true);
  v_razorpay_enabled := COALESCE((v_settings.payment_settings ->> 'razorpay_enabled')::boolean, true);

  IF p_payment_method = 'cod' AND NOT v_cod_enabled THEN
    RAISE EXCEPTION 'Cash on Delivery is currently disabled' USING ERRCODE = 'P0001';
  END IF;

  IF p_payment_method = 'razorpay' AND NOT (v_online_enabled AND v_razorpay_enabled) THEN
    RAISE EXCEPTION 'Online payment is currently disabled' USING ERRCODE = 'P0001';
  END IF;

  -- 5. Resolve checkout items (explicit p_items or persisted user cart)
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

  -- 6. Acquire FOR UPDATE locks in deterministic ascending UUID order (deadlock-free)
  PERFORM pv.id
     FROM public.product_variants pv
    WHERE pv.id = ANY(v_variant_ids)
    ORDER BY pv.id ASC
    FOR UPDATE;

  -- 7. Validate variants, verify live stock, compute server-side prices
  FOR v_item IN
    SELECT
      (elem ->> 'variant_id')::uuid AS variant_id,
      (elem ->> 'quantity')::integer AS quantity
    FROM jsonb_array_elements(v_requested_items) AS elem
    ORDER BY (elem ->> 'variant_id')::uuid ASC
  LOOP
    IF v_item.quantity IS NULL OR v_item.quantity <= 0 OR v_item.quantity > 50 THEN
      RAISE EXCEPTION 'Item quantity must be between 1 and 50' USING ERRCODE = '22023';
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

    v_unit_price := round(COALESCE(v_variant.price_override, v_variant.selling_price)::numeric, 2);
    v_line_total := round((v_unit_price * v_item.quantity)::numeric, 2);
    v_subtotal := round((v_subtotal + v_line_total)::numeric, 2);

    IF v_variant.requires_shipping THEN
      v_requires_shipping := true;
    END IF;

    v_variant_color := NULL;
    v_variant_image := NULL;

    SELECT NULLIF(trim(kv.value), '')
      INTO v_variant_color
      FROM jsonb_each_text(COALESCE(v_variant.variant_attributes, '{}'::jsonb)) kv
     WHERE lower(trim(kv.key)) IN ('color', 'colour')
       AND length(trim(kv.value)) > 0
     LIMIT 1;

    IF v_variant_color IS NOT NULL THEN
      SELECT pi.image_url
        INTO v_variant_image
        FROM public.product_images pi
       WHERE pi.product_id = v_variant.product_id
         AND pi.color IS NOT NULL
         AND lower(trim(pi.color)) = lower(v_variant_color)
       ORDER BY pi.is_primary DESC, pi.display_order ASC
       LIMIT 1;
    END IF;

    v_order_items_payload := v_order_items_payload || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_variant.product_id,
        'variant_id', v_variant.variant_id,
        'product_name_snapshot', v_variant.product_name,
        'variant_attributes_snapshot', COALESCE(v_variant.variant_attributes, '{}'::jsonb),
        'sku_snapshot', v_variant.variant_sku,
        'image_snapshot', COALESCE(v_variant_image, v_variant.main_image_url),
        'quantity', v_item.quantity,
        'unit_price', v_unit_price,
        'total_price', v_line_total,
        'track_inventory', v_variant.track_inventory,
        'previous_stock', v_variant.stock_quantity
      )
    );
  END LOOP;

  -- 8. Validate and apply coupon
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

  -- 9b. Server-side Partial COD Minimum Advance enforcement
  v_cod_min_advance := COALESCE(
    NULLIF(v_settings.payment_settings ->> 'cod_min_advance_amount', '')::numeric(12,2),
    0.00
  );
  IF v_cod_min_advance < 0 THEN
    v_cod_min_advance := 0.00;
  END IF;

  IF p_payment_method = 'cod' THEN
    IF v_cod_min_advance > 0 AND v_total_amount > 0 THEN
      IF NOT (v_online_enabled AND v_razorpay_enabled) THEN
        RAISE EXCEPTION 'Online payment gateway is required for Partial COD advance orders'
          USING ERRCODE = 'P0001';
      END IF;

      v_effective_min_advance := LEAST(v_total_amount, v_cod_min_advance);

      IF p_cod_advance_amount IS NULL THEN
        v_cod_advance_amount := v_effective_min_advance;
      ELSE
        v_cod_advance_amount := round(p_cod_advance_amount::numeric, 2);
        IF v_cod_advance_amount < v_effective_min_advance THEN
          RAISE EXCEPTION 'Cash on Delivery requires a minimum advance payment of %', v_effective_min_advance
            USING ERRCODE = 'P0001';
        END IF;
        IF v_cod_advance_amount > v_total_amount THEN
          RAISE EXCEPTION 'COD advance payment cannot exceed the order total of %', v_total_amount
            USING ERRCODE = 'P0001';
        END IF;
      END IF;

      v_cod_balance_amount := GREATEST(0.00, round((v_total_amount - v_cod_advance_amount)::numeric, 2));
    ELSE
      v_cod_advance_amount := 0.00;
      v_cod_balance_amount := v_total_amount;
    END IF;
  ELSE
    v_cod_advance_amount := 0.00;
    v_cod_balance_amount := 0.00;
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

  -- 11. Generate order number and determine initial statuses
  v_order_number := 'FFH-' || to_char(v_now, 'YYYYMMDD') || '-' || lpad(nextval('public.order_number_seq')::text, 5, '0');

  IF v_total_amount = 0.00 THEN
    v_cod_advance_amount := 0.00;
    v_cod_balance_amount := 0.00;
    v_initial_order_status := 'confirmed';
    v_initial_payment_status := 'paid';
    v_initial_payment_gateway := CASE WHEN p_payment_method = 'razorpay' THEN 'razorpay' ELSE 'cod' END;
    v_initial_payment_amount := 0.00;
    v_history_note := 'Order confirmed automatically (zero balance due after discount)';
  ELSIF p_payment_method = 'razorpay' THEN
    v_initial_order_status := 'pending';
    v_initial_payment_status := 'pending';
    v_initial_payment_gateway := 'razorpay';
    v_initial_payment_amount := v_total_amount;
    v_history_note := 'Order created awaiting online payment verification';
  ELSIF v_cod_advance_amount > 0 THEN
    v_initial_order_status := 'pending';
    v_initial_payment_status := 'pending';
    v_initial_payment_gateway := 'razorpay';
    v_initial_payment_amount := v_cod_advance_amount;
    v_history_note := 'Order created awaiting COD online advance verification (' || v_cod_advance_amount::text || ' upfront; ' || v_cod_balance_amount::text || ' on delivery)';
  ELSE
    v_initial_order_status := 'pending';
    v_initial_payment_status := 'unpaid';
    v_initial_payment_gateway := 'cod';
    v_initial_payment_amount := v_total_amount;
    v_history_note := 'Order placed with Cash on Delivery';
  END IF;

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
    cod_advance_amount,
    cod_balance_amount,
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
    v_cod_advance_amount,
    v_cod_balance_amount,
    v_normalized_coupon,
    p_shipping_address,
    v_customer_name,
    v_customer_email,
    v_customer_phone,
    NULLIF(trim(COALESCE(p_notes, '')), '')
  )
  RETURNING id INTO v_order_id;

  -- 12. Insert order_items snapshots and atomically decrement stock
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
    payment_status,
    transaction_reference,
    verified_at
  ) VALUES (
    v_order_id,
    v_initial_payment_gateway,
    v_initial_payment_amount,
    v_initial_payment_status,
    CASE WHEN v_total_amount = 0.00 THEN 'ZERO-BALANCE-' || v_order_number ELSE NULL END,
    CASE WHEN v_total_amount = 0.00 THEN v_now ELSE NULL END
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
    v_history_note,
    p_user_id
  );

  -- 15. Record coupon redemption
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

  -- 16. Clear cart items immediately ONLY when online payment is NOT pending.
  -- Orders waiting for Razorpay capture keep cart items intact until verification succeeds.
  IF v_cart_id IS NOT NULL AND v_initial_payment_status <> 'pending' THEN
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
    'cod_advance_amount', v_cod_advance_amount,
    'cod_balance_amount', v_cod_balance_amount,
    'coupon_code', v_normalized_coupon,
    'idempotent_replay', false
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Hardened verify_payment_and_confirm_order:
--    - Strictly restricted to privileged service_role context
--    - Safely recovers cancelled orders whose payment_status was marked 'failed'
--      when verified capture arrives and live stock/coupon capacity are still available
--    - Clears purchased cart_items atomically upon verified payment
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
  v_previous_order_status text;
  v_next_status text;
  v_is_partial_cod boolean := false;
  v_target_payment_status text;
  v_expected_online_amount numeric(12,2);
  v_history_note text;
  v_variant_ids uuid[];
  v_item record;
  v_coupon public.coupons%ROWTYPE;
  v_customer_redemptions integer := 0;
  v_cart_id uuid;
  v_prev_qty integer;
  v_new_qty integer;
  v_deducted_qty integer;
BEGIN
  IF NOT public._is_privileged_context() THEN
    RAISE EXCEPTION 'Unauthorized: payment verification must run in a privileged server context'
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

  v_is_partial_cod := (v_order.payment_method = 'cod' AND v_order.cod_advance_amount > 0);
  v_previous_order_status := v_order.order_status;

  SELECT *
    INTO v_payment
    FROM public.payments
   WHERE order_id = v_order.id
     AND payment_gateway = 'razorpay'
   ORDER BY created_at DESC
   LIMIT 1
   FOR UPDATE;

  -- Idempotent replay if full order or partial COD online advance is already verified
  IF v_order.payment_status = 'paid'
     OR (v_is_partial_cod AND v_order.payment_status = 'partially_paid' AND v_payment.payment_status = 'paid') THEN
    RETURN jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'order_status', v_order.order_status,
      'payment_status', v_order.payment_status,
      'already_verified', true
    );
  END IF;

  -- Gateway verification applies strictly to online Razorpay orders or Partial COD advance orders
  IF v_order.payment_method <> 'razorpay' AND NOT v_is_partial_cod THEN
    RAISE EXCEPTION 'Payment gateway verification is only permitted for online Razorpay or Partial COD advance orders'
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

  -- Reject or atomically recover cancelled orders
  IF v_order.order_status = 'cancelled' THEN
    IF v_order.payment_status <> 'failed' THEN
      RAISE EXCEPTION 'Cannot verify payment for cancelled order %', v_order.order_number
        USING ERRCODE = 'P0001';
    END IF;

    -- Recovery when payment actually captured after a failed/dismissed attempt:
    -- Re-reserve stock only if stock_restored_at was set and stock is still available.
    IF v_order.stock_restored_at IS NOT NULL THEN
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
            pv.is_available,
            p.name AS product_name,
            p.product_status,
            p.track_inventory,
            p.continue_selling_out_of_stock
          FROM public.order_items oi
          JOIN public.product_variants pv ON pv.id = oi.variant_id
          JOIN public.products p ON p.id = pv.product_id
          WHERE oi.order_id = v_order.id
            AND oi.variant_id IS NOT NULL
          GROUP BY
            oi.variant_id,
            pv.product_id,
            pv.stock_quantity,
            pv.is_available,
            p.name,
            p.product_status,
            p.track_inventory,
            p.continue_selling_out_of_stock
          ORDER BY oi.variant_id ASC
        LOOP
          IF v_item.product_status <> 'published' OR NOT v_item.is_available THEN
            RAISE EXCEPTION 'Cannot verify payment for cancelled order %: product "%" is unavailable (manual refund required)',
              v_order.order_number, v_item.product_name
              USING ERRCODE = 'P0001';
          END IF;

          IF v_item.track_inventory
             AND NOT v_item.continue_selling_out_of_stock
             AND v_item.stock_quantity < v_item.total_qty THEN
            RAISE EXCEPTION 'Cannot verify payment for cancelled order %: insufficient stock for "%" (manual refund required)',
              v_order.order_number, v_item.product_name
              USING ERRCODE = 'P0001';
          END IF;

          IF v_item.track_inventory THEN
            v_prev_qty := v_item.stock_quantity;
            v_new_qty := GREATEST(0, v_prev_qty - v_item.total_qty);
            v_deducted_qty := v_new_qty - v_prev_qty;

            UPDATE public.product_variants
               SET stock_quantity = v_new_qty,
                   updated_at = v_now
             WHERE id = v_item.variant_id;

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
                v_item.product_id,
                v_item.variant_id,
                v_prev_qty,
                v_deducted_qty,
                v_new_qty,
                'Payment verified after cancellation: ' || v_order.order_number,
                NULL
              );
            END IF;
          END IF;
        END LOOP;
      END IF;

      -- Re-record coupon redemption if it was released when the failed order was cancelled
      IF v_order.coupon_code IS NOT NULL AND v_order.discount_amount > 0 THEN
        SELECT *
          INTO v_coupon
          FROM public.coupons
         WHERE code = v_order.coupon_code
         FOR UPDATE;

        IF FOUND THEN
          SELECT COUNT(*)::integer
            INTO v_customer_redemptions
            FROM public.coupon_redemptions cr
           WHERE cr.coupon_id = v_coupon.id
             AND cr.user_id = v_order.user_id;

          IF (v_coupon.usage_limit IS NULL OR v_coupon.usage_count < v_coupon.usage_limit)
             AND v_customer_redemptions < v_coupon.per_customer_limit THEN
            INSERT INTO public.coupon_redemptions (
              coupon_id,
              user_id,
              order_id,
              discount_amount
            ) VALUES (
              v_coupon.id,
              v_order.user_id,
              v_order.id,
              v_order.discount_amount
            )
            ON CONFLICT (order_id) DO NOTHING;

            IF FOUND THEN
              UPDATE public.coupons
                 SET usage_count = usage_count + 1,
                     updated_at = v_now
               WHERE id = v_coupon.id;
            END IF;
          END IF;
        END IF;
      END IF;
    END IF;
  END IF;

  v_expected_online_amount := CASE
    WHEN v_is_partial_cod THEN v_order.cod_advance_amount
    ELSE v_order.total_amount
  END;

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
      'razorpay',
      NULLIF(trim(p_gateway_order_id), ''),
      trim(p_gateway_payment_id),
      v_expected_online_amount,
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

  v_target_payment_status := CASE
    WHEN v_is_partial_cod AND v_order.cod_balance_amount > 0 THEN 'partially_paid'
    ELSE 'paid'
  END;

  v_next_status := CASE
    WHEN v_previous_order_status IN ('pending', 'cancelled') THEN 'confirmed'
    ELSE v_previous_order_status
  END;

  UPDATE public.orders
     SET payment_status = v_target_payment_status,
         order_status = v_next_status,
         cancelled_at = CASE WHEN v_previous_order_status = 'cancelled' THEN NULL ELSE cancelled_at END,
         stock_restored_at = CASE WHEN v_previous_order_status = 'cancelled' THEN NULL ELSE stock_restored_at END,
         updated_at = v_now
   WHERE id = v_order.id;

  IF v_previous_order_status IN ('pending', 'cancelled') AND v_next_status = 'confirmed' THEN
    v_history_note := CASE
      WHEN v_is_partial_cod AND v_order.cod_balance_amount > 0 THEN
        'COD advance of ' || v_order.cod_advance_amount::text || ' verified (' || trim(p_gateway_payment_id) || '); balance ' || v_order.cod_balance_amount::text || ' payable on delivery'
      WHEN v_previous_order_status = 'cancelled' THEN
        'Payment verified (' || trim(p_gateway_payment_id) || '); order recovered from failed attempt'
      ELSE
        'Payment verified (' || trim(p_gateway_payment_id) || ')'
    END;

    INSERT INTO public.order_status_history (
      order_id,
      previous_status,
      new_status,
      note,
      changed_by
    ) VALUES (
      v_order.id,
      v_previous_order_status,
      'confirmed',
      v_history_note,
      NULL
    );
  END IF;

  -- Clear purchased cart items for the customer now that payment is verified
  SELECT c.id INTO v_cart_id FROM public.carts c WHERE c.user_id = v_order.user_id;
  IF v_cart_id IS NOT NULL THEN
    DELETE FROM public.cart_items ci
     WHERE ci.cart_id = v_cart_id
       AND ci.variant_id IN (
         SELECT DISTINCT oi.variant_id
           FROM public.order_items oi
          WHERE oi.order_id = v_order.id
            AND oi.variant_id IS NOT NULL
       );
  END IF;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'order_status', v_next_status,
    'payment_status', v_target_payment_status,
    'already_verified', false
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Hardened mark_payment_failed_transactional:
--    Strictly restricted to privileged service_role context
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
  v_is_partial_cod boolean := false;
BEGIN
  IF NOT public._is_privileged_context() THEN
    RAISE EXCEPTION 'Unauthorized: payment failure update must run in a privileged server context'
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

  v_is_partial_cod := (v_order.payment_method = 'cod' AND v_order.cod_advance_amount > 0);

  IF v_order.payment_method <> 'razorpay' AND NOT v_is_partial_cod THEN
    RAISE EXCEPTION 'Payment failure updates are only permitted for online Razorpay or Partial COD advance orders'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_order.payment_status IN ('paid', 'partially_paid') THEN
    RETURN jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'order_status', v_order.order_status,
      'payment_status', v_order.payment_status,
      'ignored_already_paid', true
    );
  END IF;

  IF v_order.order_status IN ('confirmed', 'processing', 'packed', 'shipped', 'delivered') THEN
    RAISE EXCEPTION 'Cannot mark order in status "%" as payment failed', v_order.order_status
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.payments
     SET payment_status = 'failed',
         gateway_payment_id = COALESCE(NULLIF(trim(p_gateway_payment_id), ''), gateway_payment_id),
         webhook_event_id = COALESCE(NULLIF(trim(p_webhook_event_id), ''), webhook_event_id),
         updated_at = v_now
   WHERE order_id = v_order.id
     AND payment_gateway = 'razorpay';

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
-- 6. Hardened restore_order_stock_transactional (prevent actor ID spoofing)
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

  IF NOT (
    public._is_privileged_context()
    OR public.is_owner_or_staff()
    OR (auth.uid() = v_order.user_id AND v_order.order_status = 'cancelled')
  ) THEN
    RAISE EXCEPTION 'Unauthorized: cannot restore order stock' USING ERRCODE = '42501';
  END IF;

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

  v_effective_actor := CASE
    WHEN public._is_privileged_context() THEN COALESCE(p_actor_id, auth.uid())
    ELSE auth.uid()
  END;
  v_effective_reason := COALESCE(NULLIF(trim(p_reason), ''), 'Order stock restored: ' || v_order.order_number);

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
-- 7. Hardened update_order_status_transactional:
--    - Enforces actor integrity (no spoofing p_actor_id from non-privileged callers)
--    - Prevents advancing unpaid online/Partial-COD orders beyond pending
--    - Restricts order cancellation & COD financial delivery settlement to owners/service
--    - Prevents customers from injecting tracking/courier metadata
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
  v_is_privileged boolean := false;
  v_is_staff boolean := false;
  v_is_admin boolean := false;
  v_effective_actor uuid;
  v_restore_result jsonb := NULL;
  v_new_payment_status text;
  v_cod_payment_id uuid;
  v_next_courier text;
  v_next_tracking text;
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

  v_is_privileged := public._is_privileged_context() OR public.is_owner();
  v_is_staff := (NOT v_is_privileged) AND public.is_owner_or_staff();
  v_is_admin := v_is_privileged OR v_is_staff;

  IF NOT v_is_admin THEN
    IF auth.uid() IS NULL
       OR auth.uid() <> v_order.user_id
       OR p_new_status <> 'cancelled'
       OR v_order.order_status NOT IN ('pending', 'confirmed') THEN
      RAISE EXCEPTION 'Unauthorized: cannot transition order from "%" to "%"',
        v_order.order_status, p_new_status
        USING ERRCODE = '42501';
    END IF;
  ELSIF v_is_staff THEN
    IF p_new_status = 'cancelled' THEN
      RAISE EXCEPTION 'Unauthorized: only the store owner may cancel orders'
        USING ERRCODE = '42501';
    END IF;

    IF p_new_status = 'delivered'
       AND v_order.payment_method = 'cod'
       AND v_order.payment_status IN ('unpaid', 'pending', 'partially_paid') THEN
      RAISE EXCEPTION 'Unauthorized: only the store owner may settle COD collection on delivery'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Block advancing unpaid online Razorpay or unpaid Partial COD orders before payment capture
  IF p_new_status <> 'cancelled'
     AND v_order.total_amount > 0
     AND (v_order.payment_method = 'razorpay' OR v_order.cod_advance_amount > 0)
     AND v_order.payment_status IN ('unpaid', 'pending', 'failed') THEN
    RAISE EXCEPTION 'Cannot advance order % to "%" until online payment is verified',
      v_order.order_number, p_new_status
      USING ERRCODE = 'P0001';
  END IF;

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

  v_effective_actor := CASE
    WHEN public._is_privileged_context() THEN COALESCE(p_actor_id, auth.uid())
    ELSE auth.uid()
  END;
  v_new_payment_status := v_order.payment_status;

  IF p_new_status = 'delivered'
     AND v_order.payment_method = 'cod'
     AND v_order.payment_status IN ('unpaid', 'pending', 'partially_paid') THEN
    v_new_payment_status := 'paid';

    SELECT p.id
      INTO v_cod_payment_id
      FROM public.payments p
     WHERE p.order_id = v_order.id
       AND p.payment_gateway = 'cod'
     ORDER BY p.created_at DESC
     LIMIT 1;

    IF v_cod_payment_id IS NOT NULL THEN
      UPDATE public.payments
         SET payment_status = 'paid',
             verified_at = COALESCE(verified_at, v_now),
             updated_at = v_now
       WHERE id = v_cod_payment_id;
    ELSIF (CASE WHEN v_order.payment_status = 'partially_paid' THEN v_order.cod_balance_amount ELSE v_order.total_amount END) > 0 THEN
      INSERT INTO public.payments (
        order_id,
        payment_gateway,
        amount,
        payment_status,
        transaction_reference,
        verified_at
      ) VALUES (
        v_order.id,
        'cod',
        CASE WHEN v_order.payment_status = 'partially_paid' THEN v_order.cod_balance_amount ELSE v_order.total_amount END,
        'paid',
        'COD-BAL-' || v_order.order_number,
        v_now
      );
    END IF;
  END IF;

  v_next_courier := CASE
    WHEN NOT v_is_admin THEN v_order.courier_name
    WHEN p_courier_name IS NULL THEN v_order.courier_name
    ELSE NULLIF(trim(p_courier_name), '')
  END;

  v_next_tracking := CASE
    WHEN NOT v_is_admin THEN v_order.tracking_number
    WHEN p_tracking_number IS NULL THEN v_order.tracking_number
    ELSE NULLIF(trim(p_tracking_number), '')
  END;

  UPDATE public.orders
     SET order_status = p_new_status,
         payment_status = v_new_payment_status,
         courier_name = v_next_courier,
         tracking_number = v_next_tracking,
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
-- 8. Atomic settle_cod_payment_transactional (Owner / service_role only)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.settle_cod_payment_transactional(
  p_order_id uuid,
  p_reference text DEFAULT NULL,
  p_actor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_cod_payment public.payments%ROWTYPE;
  v_now timestamptz := timezone('utc', now());
  v_collectible numeric(12,2);
  v_reference text;
  v_effective_actor uuid;
BEGIN
  IF NOT (public._is_privileged_context() OR public.is_owner()) THEN
    RAISE EXCEPTION 'Unauthorized: only the store owner may settle COD payments'
      USING ERRCODE = '42501';
  END IF;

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

  IF v_order.payment_method <> 'cod' THEN
    RAISE EXCEPTION 'Online Razorpay payments cannot be marked settled manually'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_order.order_status = 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled orders cannot be marked paid'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_order.payment_status IN ('failed', 'refunded') THEN
    RAISE EXCEPTION 'Orders with "%" payment status cannot be marked settled', v_order.payment_status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_order.cod_advance_amount > 0 AND v_order.payment_status = 'pending' THEN
    RAISE EXCEPTION 'Online COD advance must be verified via Razorpay before marking COD balance settled'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_order.payment_status = 'paid' THEN
    RETURN jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'payment_status', 'paid',
      'collectible_amount', 0,
      'already_paid', true,
      'settled_at', v_now
    );
  END IF;

  v_collectible := CASE
    WHEN v_order.cod_advance_amount > 0 AND v_order.payment_status = 'partially_paid'
      THEN v_order.cod_balance_amount
    ELSE v_order.total_amount
  END;

  v_effective_actor := CASE
    WHEN public._is_privileged_context() THEN COALESCE(p_actor_id, auth.uid())
    ELSE auth.uid()
  END;

  v_reference := COALESCE(
    NULLIF(trim(COALESCE(p_reference, '')), ''),
    'COD-' || v_order.order_number
  );

  SELECT *
    INTO v_cod_payment
    FROM public.payments
   WHERE order_id = v_order.id
     AND payment_gateway = 'cod'
   ORDER BY created_at DESC
   LIMIT 1
   FOR UPDATE;

  IF v_cod_payment.id IS NOT NULL THEN
    UPDATE public.payments
       SET amount = v_collectible,
           payment_status = 'paid',
           transaction_reference = v_reference,
           verified_at = v_now,
           updated_at = v_now
     WHERE id = v_cod_payment.id;
  ELSE
    INSERT INTO public.payments (
      order_id,
      payment_gateway,
      amount,
      payment_status,
      transaction_reference,
      verified_at
    ) VALUES (
      v_order.id,
      'cod',
      v_collectible,
      'paid',
      v_reference,
      v_now
    );
  END IF;

  UPDATE public.orders
     SET payment_status = 'paid',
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
    v_order.order_status,
    CASE
      WHEN v_order.cod_advance_amount > 0 THEN
        'COD balance settled by owner (' || v_reference || ')'
      ELSE
        'COD cash collection confirmed by owner (' || v_reference || ')'
    END,
    v_effective_actor
  );

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'payment_status', 'paid',
    'collectible_amount', v_collectible,
    'already_paid', false,
    'settled_at', v_now
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 9. Function execution grants
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.get_auth_user_id_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_auth_user_id_by_email(text) TO service_role;

REVOKE ALL ON FUNCTION public.place_order_transactional(uuid, jsonb, text, text, text, text, jsonb, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_order_transactional(uuid, jsonb, text, text, text, text, jsonb, numeric) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.verify_payment_and_confirm_order(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_payment_and_confirm_order(uuid, text, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.mark_payment_failed_transactional(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_payment_failed_transactional(uuid, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.restore_order_stock_transactional(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.restore_order_stock_transactional(uuid, text, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.update_order_status_transactional(uuid, text, text, text, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_order_status_transactional(uuid, text, text, text, text, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.settle_cod_payment_transactional(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.settle_cod_payment_transactional(uuid, text, uuid) TO authenticated, service_role;
