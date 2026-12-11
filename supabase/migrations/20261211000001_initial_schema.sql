-- =============================================================================
-- SPREAD E-Commerce Platform — Initial PostgreSQL Schema
-- Migration: 20261211000001_initial_schema.sql
-- =============================================================================

-- Required PostgreSQL extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- -----------------------------------------------------------------------------
-- Shared utility functions
-- -----------------------------------------------------------------------------

-- Immutable wrapper around array_to_string for use in generated tsvector columns
CREATE OR REPLACE FUNCTION public.immutable_array_to_string(arr text[], sep text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT array_to_string(arr, sep);
$$;

-- Reusable updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- Sequence for human-readable unique order numbers (e.g., SPD-20261211-01001)
CREATE SEQUENCE IF NOT EXISTS public.order_number_seq
  START WITH 1001
  INCREMENT BY 1
  NO MINVALUE
  NO MAXVALUE
  CACHE 1;

-- -----------------------------------------------------------------------------
-- 1. profiles
-- -----------------------------------------------------------------------------
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text,
  avatar_url text,
  role text NOT NULL DEFAULT 'customer'
    CHECK (role IN ('customer', 'owner', 'staff')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_profiles_role ON public.profiles(role);
CREATE INDEX idx_profiles_email_lower ON public.profiles(lower(email));

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Automatically provision a profile on auth.users signup.
-- SECURITY: ALWAYS sets role = 'customer' and NEVER trusts user metadata for role.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name text;
  v_phone text;
  v_avatar text;
BEGIN
  v_full_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'name'), ''),
    ''
  );
  v_phone := NULLIF(trim(COALESCE(NEW.phone, NEW.raw_user_meta_data ->> 'phone', '')), '');
  v_avatar := NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', '')), '');

  INSERT INTO public.profiles (id, full_name, email, phone, avatar_url, role)
  VALUES (
    NEW.id,
    v_full_name,
    COALESCE(NEW.email, ''),
    v_phone,
    v_avatar,
    'customer'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Prevent privilege escalation: non-owner, non-service-role actors can never set or modify role.
CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role text;
  v_is_caller_owner boolean := false;
BEGIN
  -- Allow Supabase service_role or direct privileged DB admin connections
  -- (NEVER use current_user inside SECURITY DEFINER — it always resolves to the function owner!)
  v_jwt_role := COALESCE(auth.role(), '');
  IF v_jwt_role = 'service_role'
     OR (
       session_user IN ('postgres', 'supabase_admin', 'supabase_auth_admin')
       AND v_jwt_role NOT IN ('anon', 'authenticated')
     ) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.role IS DISTINCT FROM 'customer' THEN
      IF auth.uid() IS NOT NULL THEN
        SELECT EXISTS (
          SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'owner'
        ) INTO v_is_caller_owner;
      END IF;
      IF NOT v_is_caller_owner THEN
        RAISE EXCEPTION 'Unauthorized: cannot assign elevated role on profile creation'
          USING ERRCODE = '42501';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role THEN
    IF auth.uid() IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'owner'
      ) INTO v_is_caller_owner;
    END IF;
    IF NOT v_is_caller_owner THEN
      RAISE EXCEPTION 'Unauthorized: only owners or service role may modify user roles'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_prevent_role_escalation
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_role_escalation();

-- -----------------------------------------------------------------------------
-- 2. store_settings (singleton)
-- SECURITY: NEVER store secret payment keys or webhook secrets in this table.
-- -----------------------------------------------------------------------------
CREATE TABLE public.store_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton_key boolean NOT NULL DEFAULT true UNIQUE CHECK (singleton_key = true),
  store_name text NOT NULL DEFAULT 'SPREAD',
  logo_url text,
  description text NOT NULL DEFAULT 'Everything you love. One place.',
  contact_email text NOT NULL DEFAULT 'support@spread.store',
  contact_phone text NOT NULL DEFAULT '+91 98765 43210',
  business_address text NOT NULL DEFAULT '',
  currency text NOT NULL DEFAULT 'INR' CHECK (length(trim(currency)) = 3),
  country text NOT NULL DEFAULT 'IN' CHECK (length(trim(country)) >= 2),
  accent_color text NOT NULL DEFAULT '#2563EB'
    CHECK (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  announcement_text text,
  hero_title text NOT NULL DEFAULT 'Everything you love. One place.',
  hero_description text NOT NULL DEFAULT 'Thoughtfully designed apparel, accessories, electronics, and home essentials.',
  hero_image_url text,
  hero_cta_label text NOT NULL DEFAULT 'Shop Collection',
  hero_cta_href text NOT NULL DEFAULT '/shop',
  hero_secondary_label text,
  hero_secondary_href text,
  promo_banner_title text,
  promo_banner_description text,
  promo_banner_image_url text,
  promo_banner_cta_label text,
  promo_banner_cta_href text,
  shipping_charge numeric(12,2) NOT NULL DEFAULT 99.00
    CHECK (shipping_charge >= 0),
  free_shipping_threshold numeric(12,2) NOT NULL DEFAULT 999.00
    CHECK (free_shipping_threshold >= 0),
  expected_delivery_text text NOT NULL DEFAULT '3-5 business days',
  tax_configuration jsonb NOT NULL DEFAULT '{"enabled": true, "rate_percent": 0, "inclusive": true, "label": "GST"}'::jsonb,
  payment_settings jsonb NOT NULL DEFAULT '{"cod_enabled": true, "online_enabled": true, "razorpay_enabled": true, "cod_max_order_amount": 50000}'::jsonb
    CHECK (
      NOT (
        payment_settings ? 'key_secret'
        OR payment_settings ? 'razorpay_key_secret'
        OR payment_settings ? 'webhook_secret'
        OR payment_settings ? 'razorpay_webhook_secret'
        OR payment_settings ? 'secret'
      )
    ),
  return_policy text NOT NULL DEFAULT '',
  cancellation_policy text NOT NULL DEFAULT '',
  shipping_policy text NOT NULL DEFAULT '',
  privacy_policy text NOT NULL DEFAULT '',
  terms_and_conditions text NOT NULL DEFAULT '',
  about_us text NOT NULL DEFAULT '',
  faq_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  social_links jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_store_settings_updated_at
  BEFORE UPDATE ON public.store_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Ensure the singleton store_settings row exists out-of-the-box for fresh deployments
INSERT INTO public.store_settings (singleton_key)
VALUES (true)
ON CONFLICT (singleton_key) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. categories
-- -----------------------------------------------------------------------------
CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description text,
  image_url text,
  banner_url text,
  is_active boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_categories_active_order ON public.categories(is_active, display_order);

CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. products
-- -----------------------------------------------------------------------------
CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  short_description text,
  description text NOT NULL DEFAULT '',
  brand text,
  tags text[] NOT NULL DEFAULT '{}',
  specifications jsonb NOT NULL DEFAULT '{}'::jsonb,
  materials text,
  size_guide jsonb,
  selling_price numeric(12,2) NOT NULL CHECK (selling_price >= 0),
  original_price numeric(12,2) CHECK (original_price IS NULL OR original_price >= selling_price),
  cost_price numeric(12,2) CHECK (cost_price IS NULL OR cost_price >= 0),
  main_image_url text,
  product_status text NOT NULL DEFAULT 'draft'
    CHECK (product_status IN ('draft', 'published', 'archived')),
  is_featured boolean NOT NULL DEFAULT false,
  is_bestseller boolean NOT NULL DEFAULT false,
  sku text NOT NULL UNIQUE CHECK (length(trim(sku)) > 0),
  track_inventory boolean NOT NULL DEFAULT true,
  continue_selling_out_of_stock boolean NOT NULL DEFAULT false,
  low_stock_threshold integer NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  weight numeric(10,3) CHECK (weight IS NULL OR weight >= 0),
  length_cm numeric(10,2) CHECK (length_cm IS NULL OR length_cm >= 0),
  width_cm numeric(10,2) CHECK (width_cm IS NULL OR width_cm >= 0),
  height_cm numeric(10,2) CHECK (height_cm IS NULL OR height_cm >= 0),
  requires_shipping boolean NOT NULL DEFAULT true,
  seo_title text,
  seo_description text,
  search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(name, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(brand, '') || ' ' || coalesce(sku, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(public.immutable_array_to_string(tags, ' '), '')), 'B') ||
    setweight(to_tsvector('english', coalesce(short_description, '')), 'C') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'D')
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_products_search_vector ON public.products USING GIN (search_vector);
CREATE INDEX idx_products_name_trgm ON public.products USING GIN (name gin_trgm_ops);
CREATE INDEX idx_products_tags ON public.products USING GIN (tags);
CREATE INDEX idx_products_category_status ON public.products(category_id, product_status);
CREATE INDEX idx_products_status_created ON public.products(product_status, created_at DESC);
CREATE INDEX idx_products_selling_price ON public.products(selling_price);
CREATE INDEX idx_products_featured ON public.products(is_featured) WHERE product_status = 'published' AND is_featured = true;
CREATE INDEX idx_products_bestseller ON public.products(is_bestseller) WHERE product_status = 'published' AND is_bestseller = true;

CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Public-safe products view excluding sensitive cost_price column
CREATE VIEW public.public_products
WITH (security_invoker = true) AS
SELECT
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
FROM public.products;

-- -----------------------------------------------------------------------------
-- 5. product_images
-- -----------------------------------------------------------------------------
CREATE TABLE public.product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  image_url text NOT NULL CHECK (length(trim(image_url)) > 0),
  alt_text text,
  display_order integer NOT NULL DEFAULT 0,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_product_images_product_order
  ON public.product_images(product_id, display_order);

-- -----------------------------------------------------------------------------
-- 6. product_variants
-- -----------------------------------------------------------------------------
CREATE TABLE public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(trim(title)) > 0),
  sku text NOT NULL UNIQUE CHECK (length(trim(sku)) > 0),
  attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  attributes_fingerprint text NOT NULL,
  price_override numeric(12,2) CHECK (price_override IS NULL OR price_override >= 0),
  original_price_override numeric(12,2)
    CHECK (
      original_price_override IS NULL
      OR (
        original_price_override >= 0
        AND (price_override IS NULL OR original_price_override >= price_override)
      )
    ),
  stock_quantity integer NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  is_available boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (product_id, attributes_fingerprint)
);

CREATE INDEX idx_product_variants_product_id ON public.product_variants(product_id);
CREATE INDEX idx_product_variants_stock ON public.product_variants(stock_quantity);

CREATE TRIGGER trg_product_variants_updated_at
  BEFORE UPDATE ON public.product_variants
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 7. addresses
-- -----------------------------------------------------------------------------
CREATE TABLE public.addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (length(trim(full_name)) > 0),
  phone text NOT NULL CHECK (length(trim(phone)) > 0),
  address_line_1 text NOT NULL CHECK (length(trim(address_line_1)) > 0),
  address_line_2 text,
  locality text,
  city text NOT NULL CHECK (length(trim(city)) > 0),
  state text NOT NULL CHECK (length(trim(state)) > 0),
  postal_code text NOT NULL CHECK (length(trim(postal_code)) > 0),
  country text NOT NULL DEFAULT 'India',
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_addresses_user_id ON public.addresses(user_id);
CREATE UNIQUE INDEX idx_addresses_single_default_per_user
  ON public.addresses(user_id)
  WHERE (is_default = true);

CREATE TRIGGER trg_addresses_updated_at
  BEFORE UPDATE ON public.addresses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Ensure at most one default address per user by clearing previous default before write
CREATE OR REPLACE FUNCTION public.ensure_single_default_address()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_default = true THEN
    UPDATE public.addresses
       SET is_default = false,
           updated_at = timezone('utc', now())
     WHERE user_id = NEW.user_id
       AND is_default = true
       AND id IS DISTINCT FROM NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_addresses_single_default
  BEFORE INSERT OR UPDATE OF is_default ON public.addresses
  FOR EACH ROW
  WHEN (NEW.is_default = true)
  EXECUTE FUNCTION public.ensure_single_default_address();

-- -----------------------------------------------------------------------------
-- 8. carts
-- -----------------------------------------------------------------------------
CREATE TABLE public.carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_carts_updated_at
  BEFORE UPDATE ON public.carts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 9. cart_items
-- -----------------------------------------------------------------------------
CREATE TABLE public.cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id uuid NOT NULL REFERENCES public.carts(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
  quantity integer NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (cart_id, variant_id)
);

CREATE INDEX idx_cart_items_cart_id ON public.cart_items(cart_id);
CREATE INDEX idx_cart_items_variant_id ON public.cart_items(variant_id);

CREATE TRIGGER trg_cart_items_updated_at
  BEFORE UPDATE ON public.cart_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 10. wishlists
-- -----------------------------------------------------------------------------
CREATE TABLE public.wishlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- -----------------------------------------------------------------------------
-- 11. wishlist_items
-- -----------------------------------------------------------------------------
CREATE TABLE public.wishlist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wishlist_id uuid NOT NULL REFERENCES public.wishlists(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (wishlist_id, product_id)
);

CREATE INDEX idx_wishlist_items_wishlist_id ON public.wishlist_items(wishlist_id);

-- -----------------------------------------------------------------------------
-- 12. orders
-- -----------------------------------------------------------------------------
CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  idempotency_key text UNIQUE,
  order_status text NOT NULL DEFAULT 'pending'
    CHECK (order_status IN ('pending', 'confirmed', 'processing', 'packed', 'shipped', 'delivered', 'cancelled')),
  payment_method text NOT NULL
    CHECK (payment_method IN ('cod', 'razorpay')),
  payment_status text NOT NULL DEFAULT 'unpaid'
    CHECK (payment_status IN ('unpaid', 'pending', 'paid', 'failed', 'refunded')),
  subtotal numeric(12,2) NOT NULL CHECK (subtotal >= 0),
  shipping_charge numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (shipping_charge >= 0),
  discount_amount numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (discount_amount >= 0),
  tax_amount numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (tax_amount >= 0),
  total_amount numeric(12,2) NOT NULL CHECK (total_amount >= 0),
  coupon_code text,
  shipping_address_snapshot jsonb NOT NULL,
  customer_name_snapshot text NOT NULL,
  customer_email_snapshot text NOT NULL,
  customer_phone_snapshot text NOT NULL,
  courier_name text,
  tracking_number text,
  shipped_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  stock_restored_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_orders_user_created ON public.orders(user_id, created_at DESC);
CREATE INDEX idx_orders_status_created ON public.orders(order_status, created_at DESC);
CREATE INDEX idx_orders_payment_status ON public.orders(payment_status);
CREATE INDEX idx_orders_created_at ON public.orders(created_at DESC);

CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 13. order_items
-- -----------------------------------------------------------------------------
CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL,
  product_name_snapshot text NOT NULL,
  variant_attributes_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  sku_snapshot text NOT NULL,
  image_snapshot text,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  total_price numeric(12,2) NOT NULL CHECK (total_price >= 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_order_items_order_id ON public.order_items(order_id);
CREATE INDEX idx_order_items_product_id ON public.order_items(product_id);
CREATE INDEX idx_order_items_variant_id ON public.order_items(variant_id);

-- -----------------------------------------------------------------------------
-- 14. payments
-- -----------------------------------------------------------------------------
CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  payment_gateway text NOT NULL CHECK (payment_gateway IN ('cod', 'razorpay')),
  gateway_order_id text UNIQUE,
  gateway_payment_id text UNIQUE,
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  payment_status text NOT NULL DEFAULT 'unpaid'
    CHECK (payment_status IN ('unpaid', 'pending', 'paid', 'failed', 'refunded')),
  transaction_reference text,
  webhook_event_id text UNIQUE,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_payments_order_id ON public.payments(order_id);
CREATE INDEX idx_payments_status ON public.payments(payment_status);

CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 15. order_status_history
-- -----------------------------------------------------------------------------
CREATE TABLE public.order_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  previous_status text
    CHECK (
      previous_status IS NULL
      OR previous_status IN ('pending', 'confirmed', 'processing', 'packed', 'shipped', 'delivered', 'cancelled')
    ),
  new_status text NOT NULL
    CHECK (new_status IN ('pending', 'confirmed', 'processing', 'packed', 'shipped', 'delivered', 'cancelled')),
  note text,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_order_status_history_order_created
  ON public.order_status_history(order_id, created_at ASC);

-- -----------------------------------------------------------------------------
-- 16. coupons
-- -----------------------------------------------------------------------------
CREATE TABLE public.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE
    CHECK (code = upper(trim(code)) AND length(trim(code)) >= 2),
  discount_type text NOT NULL CHECK (discount_type IN ('percentage', 'fixed')),
  discount_value numeric(12,2) NOT NULL
    CHECK (discount_value > 0 AND (discount_type <> 'percentage' OR discount_value <= 100)),
  minimum_purchase numeric(12,2) NOT NULL DEFAULT 0.00 CHECK (minimum_purchase >= 0),
  maximum_discount numeric(12,2) CHECK (maximum_discount IS NULL OR maximum_discount >= 0),
  start_at timestamptz,
  expires_at timestamptz,
  usage_limit integer CHECK (usage_limit IS NULL OR usage_limit > 0),
  usage_count integer NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  per_customer_limit integer NOT NULL DEFAULT 1 CHECK (per_customer_limit > 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CHECK (expires_at IS NULL OR start_at IS NULL OR expires_at > start_at)
);

CREATE INDEX idx_coupons_active_code ON public.coupons(code) WHERE is_active = true;

CREATE TRIGGER trg_coupons_updated_at
  BEFORE UPDATE ON public.coupons
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 17. coupon_redemptions
-- -----------------------------------------------------------------------------
CREATE TABLE public.coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id uuid NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  discount_amount numeric(12,2) NOT NULL CHECK (discount_amount >= 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_coupon_redemptions_coupon_user
  ON public.coupon_redemptions(coupon_id, user_id);

-- -----------------------------------------------------------------------------
-- 18. inventory_adjustments
-- -----------------------------------------------------------------------------
CREATE TABLE public.inventory_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
  previous_quantity integer NOT NULL CHECK (previous_quantity >= 0),
  adjustment_quantity integer NOT NULL,
  new_quantity integer NOT NULL CHECK (new_quantity >= 0),
  reason text NOT NULL CHECK (length(trim(reason)) > 0),
  adjusted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_inventory_adjustments_variant_created
  ON public.inventory_adjustments(variant_id, created_at DESC);
CREATE INDEX idx_inventory_adjustments_product_created
  ON public.inventory_adjustments(product_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 19. newsletter_subscribers
-- -----------------------------------------------------------------------------
CREATE TABLE public.newsletter_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE
    CHECK (email = lower(trim(email)) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  subscribed_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- -----------------------------------------------------------------------------
-- 20. webhook_events
-- -----------------------------------------------------------------------------
CREATE TABLE public.webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gateway text NOT NULL CHECK (length(trim(gateway)) > 0),
  event_id text NOT NULL UNIQUE CHECK (length(trim(event_id)) > 0),
  event_type text NOT NULL CHECK (length(trim(event_type)) > 0),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_webhook_events_gateway_processed
  ON public.webhook_events(gateway, processed_at DESC);
