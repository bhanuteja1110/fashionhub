/**
 * Famous Fashion Hub — PostgreSQL Database Type Definitions
 * Mirrors supabase/migrations/20261211000001_initial_schema.sql
 * and 20261211000003_transactional_rpcs.sql.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = "customer" | "owner" | "staff";
export type ProductStatus = "draft" | "published" | "archived";
export type OrderStatus =
  | "pending"
  | "confirmed"
  | "processing"
  | "packed"
  | "shipped"
  | "delivered"
  | "cancelled";
export type PaymentMethod = "cod" | "razorpay";
export type PaymentStatus =
  | "unpaid"
  | "pending"
  | "partially_paid"
  | "paid"
  | "failed"
  | "refunded";
export type DiscountType = "percentage" | "fixed";
export type StockStatus = "in_stock" | "low_stock" | "out_of_stock";

export interface TaxConfiguration {
  enabled: boolean;
  rate_percent: number;
  inclusive: boolean;
  label: string;
}

export interface PaymentSettings {
  cod_enabled: boolean;
  online_enabled: boolean;
  razorpay_enabled: boolean;
  cod_max_order_amount?: number | null;
  cod_min_advance_amount?: number | null;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface SocialLinks {
  instagram?: string;
  twitter?: string;
  facebook?: string;
  youtube?: string;
  linkedin?: string;
  pinterest?: string;
}

export interface SizeGuide {
  unit: string;
  headers: string[];
  rows: string[][];
}

export interface ShippingAddressSnapshot {
  full_name: string;
  phone: string;
  address_line_1: string;
  address_line_2?: string | null;
  locality?: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
}

export type VariantAttributes = Record<string, string>;
export type ProductSpecifications = Record<string, string>;

// -----------------------------------------------------------------------------
// Table Row Interfaces
// -----------------------------------------------------------------------------

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface StoreSettings {
  id: string;
  singleton_key: boolean;
  store_name: string;
  logo_url: string | null;
  description: string;
  contact_email: string;
  contact_phone: string;
  business_address: string;
  currency: string;
  country: string;
  accent_color: string;
  announcement_text: string | null;
  hero_title: string;
  hero_description: string;
  hero_image_url: string | null;
  hero_cta_label: string;
  hero_cta_href: string;
  hero_secondary_label: string | null;
  hero_secondary_href: string | null;
  promo_banner_title: string | null;
  promo_banner_description: string | null;
  promo_banner_image_url: string | null;
  promo_banner_cta_label: string | null;
  promo_banner_cta_href: string | null;
  shipping_charge: number;
  free_shipping_threshold: number;
  expected_delivery_text: string;
  tax_configuration: TaxConfiguration;
  payment_settings: PaymentSettings;
  return_policy: string;
  cancellation_policy: string;
  shipping_policy: string;
  privacy_policy: string;
  terms_and_conditions: string;
  about_us: string;
  faq_items: FaqItem[];
  social_links: SocialLinks;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  banner_url: string | null;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface PublicProduct {
  id: string;
  category_id: string;
  name: string;
  slug: string;
  short_description: string | null;
  description: string;
  brand: string | null;
  tags: string[];
  specifications: ProductSpecifications;
  materials: string | null;
  size_guide: SizeGuide | null;
  selling_price: number;
  original_price: number | null;
  main_image_url: string | null;
  product_status: ProductStatus;
  is_featured: boolean;
  is_bestseller: boolean;
  sku: string;
  track_inventory: boolean;
  continue_selling_out_of_stock: boolean;
  low_stock_threshold: number;
  weight: number | null;
  length_cm: number | null;
  width_cm: number | null;
  height_cm: number | null;
  requires_shipping: boolean;
  seo_title: string | null;
  seo_description: string | null;
  search_vector: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Explicit column list for `public.products` excluding wholesale `cost_price`.
 * Use this for any `authenticated` PostgREST SELECT / RETURNING query on `products`
 * because direct SELECT on `cost_price` is revoked from `anon` and `authenticated`.
 */
export const PUBLIC_PRODUCT_COLUMNS =
  "id, category_id, name, slug, short_description, description, brand, tags, specifications, materials, size_guide, selling_price, original_price, main_image_url, product_status, is_featured, is_bestseller, sku, track_inventory, continue_selling_out_of_stock, low_stock_threshold, weight, length_cm, width_cm, height_cm, requires_shipping, seo_title, seo_description, search_vector, created_at, updated_at" as const;

export interface Product extends PublicProduct {
  cost_price: number | null;
}

export interface OwnerProductCostRow {
  product_id: string;
  cost_price: number | null;
}

export interface ProductImage {
  id: string;
  product_id: string;
  image_url: string;
  alt_text: string | null;
  color: string | null;
  display_order: number;
  is_primary: boolean;
  created_at: string;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  title: string;
  sku: string;
  attributes: VariantAttributes;
  attributes_fingerprint: string;
  price_override: number | null;
  original_price_override: number | null;
  stock_quantity: number;
  is_available: boolean;
  created_at: string;
  updated_at: string;
}

export interface Address {
  id: string;
  user_id: string;
  full_name: string;
  phone: string;
  address_line_1: string;
  address_line_2: string | null;
  locality: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface Cart {
  id: string;
  user_id: string;
  created_at: string;
  updated_at: string;
}

export interface CartItem {
  id: string;
  cart_id: string;
  product_id: string;
  variant_id: string;
  quantity: number;
  created_at: string;
  updated_at: string;
}

export interface Wishlist {
  id: string;
  user_id: string;
  created_at: string;
}

export interface WishlistItem {
  id: string;
  wishlist_id: string;
  product_id: string;
  created_at: string;
}

export interface Order {
  id: string;
  order_number: string;
  user_id: string;
  idempotency_key: string | null;
  order_status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  subtotal: number;
  shipping_charge: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
  cod_advance_amount: number;
  cod_balance_amount: number;
  coupon_code: string | null;
  shipping_address_snapshot: ShippingAddressSnapshot;
  customer_name_snapshot: string;
  customer_email_snapshot: string;
  customer_phone_snapshot: string;
  courier_name: string | null;
  tracking_number: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  stock_restored_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  variant_id: string | null;
  product_name_snapshot: string;
  variant_attributes_snapshot: VariantAttributes;
  sku_snapshot: string;
  image_snapshot: string | null;
  quantity: number;
  unit_price: number;
  total_price: number;
  created_at: string;
}

export interface Payment {
  id: string;
  order_id: string;
  payment_gateway: PaymentMethod;
  gateway_order_id: string | null;
  gateway_payment_id: string | null;
  amount: number;
  payment_status: PaymentStatus;
  transaction_reference: string | null;
  webhook_event_id: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderStatusHistory {
  id: string;
  order_id: string;
  previous_status: OrderStatus | null;
  new_status: OrderStatus;
  note: string | null;
  changed_by: string | null;
  created_at: string;
}

export interface Coupon {
  id: string;
  code: string;
  discount_type: DiscountType;
  discount_value: number;
  minimum_purchase: number;
  maximum_discount: number | null;
  start_at: string | null;
  expires_at: string | null;
  usage_limit: number | null;
  usage_count: number;
  per_customer_limit: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CouponRedemption {
  id: string;
  coupon_id: string;
  user_id: string;
  order_id: string;
  discount_amount: number;
  created_at: string;
}

export interface InventoryAdjustment {
  id: string;
  product_id: string;
  variant_id: string;
  previous_quantity: number;
  adjustment_quantity: number;
  new_quantity: number;
  reason: string;
  adjusted_by: string | null;
  created_at: string;
}

export interface NewsletterSubscriber {
  id: string;
  email: string;
  subscribed_at: string;
}

export type WebhookEventStatus = "processing" | "processed" | "failed";

export interface WebhookEvent {
  id: string;
  gateway: string;
  event_id: string;
  event_type: string;
  payload: Json;
  status: WebhookEventStatus;
  attempts: number;
  last_error: string | null;
  received_at: string;
  last_attempted_at: string;
  processed_at: string | null;
}

// -----------------------------------------------------------------------------
// Transactional RPC Result Types
// -----------------------------------------------------------------------------

export interface PlaceOrderRpcResult {
  order_id: string;
  order_number: string;
  order_status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  subtotal: number;
  discount_amount: number;
  shipping_charge: number;
  tax_amount: number;
  total_amount: number;
  cod_advance_amount: number;
  cod_balance_amount: number;
  coupon_code: string | null;
  idempotent_replay: boolean;
}

export interface RestoreOrderStockRpcResult {
  order_id: string;
  order_number: string;
  restored: boolean;
  stock_restored_at?: string;
  already_restored_at?: string;
  items_restored: number;
  coupons_released?: number;
}

export interface AdjustInventoryRpcResult {
  adjustment_id: string;
  product_id: string;
  variant_id: string;
  previous_quantity: number;
  adjustment_quantity: number;
  new_quantity: number;
}

export interface UpdateOrderStatusRpcResult {
  order_id: string;
  order_number: string;
  previous_status: OrderStatus;
  order_status: OrderStatus;
  payment_status: PaymentStatus;
  stock_restored: boolean;
  updated_at: string;
}

export interface VerifyPaymentRpcResult {
  order_id: string;
  order_number: string;
  order_status: OrderStatus;
  payment_status: PaymentStatus;
  already_verified: boolean;
}

export interface MarkPaymentFailedRpcResult {
  order_id: string;
  order_number: string;
  order_status: OrderStatus;
  payment_status: PaymentStatus;
  stock_restored?: boolean;
  ignored_already_paid: boolean;
}

export interface UpsertCartItemRpcResult {
  cart_item_id?: string;
  cart_id: string;
  product_id?: string;
  variant_id: string;
  quantity: number;
  available_stock?: number;
  removed: boolean;
}

export interface SettleCodPaymentRpcResult {
  order_id: string;
  order_number: string;
  payment_status: PaymentStatus;
  collectible_amount: number;
  already_paid: boolean;
  settled_at: string;
}

// -----------------------------------------------------------------------------
// Supabase PostgREST Generic Schema Map
// Uses mapped object types so every table Row/Insert/Update satisfies
// PostgREST's `Record<string, unknown>` constraint (avoiding `never` inference).
// -----------------------------------------------------------------------------

type PlainRecord<T> = { [K in keyof T]: T[K] };

type TableDef<Row, Insert, Update, Relationships extends readonly unknown[] = []> = {
  Row: PlainRecord<Row>;
  Insert: PlainRecord<Insert>;
  Update: PlainRecord<Update>;
  Relationships: Relationships;
};

export type Database = {
  public: {
    Tables: {
      profiles: TableDef<
        Profile,
        Omit<Profile, "created_at" | "updated_at" | "role" | "full_name" | "email" | "phone" | "avatar_url"> & {
          full_name?: string;
          email?: string;
          phone?: string | null;
          avatar_url?: string | null;
          role?: UserRole;
          created_at?: string;
          updated_at?: string;
        },
        Partial<Omit<Profile, "id" | "created_at">>
      >;
      store_settings: TableDef<
        StoreSettings,
        Partial<StoreSettings>,
        Partial<Omit<StoreSettings, "id" | "singleton_key" | "created_at">>
      >;
      categories: TableDef<
        Category,
        Omit<Category, "id" | "created_at" | "updated_at" | "is_active" | "display_order" | "description" | "image_url" | "banner_url"> & {
          id?: string;
          description?: string | null;
          image_url?: string | null;
          banner_url?: string | null;
          is_active?: boolean;
          display_order?: number;
          created_at?: string;
          updated_at?: string;
        },
        Partial<Omit<Category, "id" | "created_at">>
      >;
      products: TableDef<
        Product,
        Omit<
          Product,
          | "id"
          | "created_at"
          | "updated_at"
          | "search_vector"
          | "short_description"
          | "description"
          | "brand"
          | "tags"
          | "specifications"
          | "materials"
          | "size_guide"
          | "original_price"
          | "cost_price"
          | "main_image_url"
          | "product_status"
          | "is_featured"
          | "is_bestseller"
          | "track_inventory"
          | "continue_selling_out_of_stock"
          | "low_stock_threshold"
          | "weight"
          | "length_cm"
          | "width_cm"
          | "height_cm"
          | "requires_shipping"
          | "seo_title"
          | "seo_description"
        > & {
          id?: string;
          short_description?: string | null;
          description?: string;
          brand?: string | null;
          tags?: string[];
          specifications?: ProductSpecifications;
          materials?: string | null;
          size_guide?: SizeGuide | null;
          original_price?: number | null;
          cost_price?: number | null;
          main_image_url?: string | null;
          product_status?: ProductStatus;
          is_featured?: boolean;
          is_bestseller?: boolean;
          track_inventory?: boolean;
          continue_selling_out_of_stock?: boolean;
          low_stock_threshold?: number;
          weight?: number | null;
          length_cm?: number | null;
          width_cm?: number | null;
          height_cm?: number | null;
          requires_shipping?: boolean;
          seo_title?: string | null;
          seo_description?: string | null;
          created_at?: string;
          updated_at?: string;
        },
        Partial<Omit<Product, "id" | "created_at" | "search_vector">>,
        [
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ]
      >;
      product_images: TableDef<
        ProductImage,
        Omit<ProductImage, "id" | "created_at" | "alt_text" | "color" | "display_order" | "is_primary"> & {
          id?: string;
          alt_text?: string | null;
          color?: string | null;
          display_order?: number;
          is_primary?: boolean;
          created_at?: string;
        },
        Partial<Omit<ProductImage, "id" | "created_at">>,
        [
          {
            foreignKeyName: "product_images_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_images_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "public_products";
            referencedColumns: ["id"];
          },
        ]
      >;
      product_variants: TableDef<
        ProductVariant,
        Omit<
          ProductVariant,
          | "id"
          | "created_at"
          | "updated_at"
          | "attributes"
          | "price_override"
          | "original_price_override"
          | "stock_quantity"
          | "is_available"
        > & {
          id?: string;
          attributes?: VariantAttributes;
          price_override?: number | null;
          original_price_override?: number | null;
          stock_quantity?: number;
          is_available?: boolean;
          created_at?: string;
          updated_at?: string;
        },
        Partial<Omit<ProductVariant, "id" | "created_at">>,
        [
          {
            foreignKeyName: "product_variants_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_variants_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "public_products";
            referencedColumns: ["id"];
          },
        ]
      >;
      addresses: TableDef<
        Address,
        Omit<Address, "id" | "created_at" | "updated_at" | "address_line_2" | "locality" | "country" | "is_default"> & {
          id?: string;
          address_line_2?: string | null;
          locality?: string | null;
          country?: string;
          is_default?: boolean;
          created_at?: string;
          updated_at?: string;
        },
        Partial<Omit<Address, "id" | "user_id" | "created_at">>
      >;
      carts: TableDef<
        Cart,
        { id?: string; user_id: string; created_at?: string; updated_at?: string },
        Partial<Omit<Cart, "id" | "created_at">>
      >;
      cart_items: TableDef<
        CartItem,
        Omit<CartItem, "id" | "created_at" | "updated_at"> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        },
        Partial<Omit<CartItem, "id" | "created_at">>,
        [
          {
            foreignKeyName: "cart_items_cart_id_fkey";
            columns: ["cart_id"];
            isOneToOne: false;
            referencedRelation: "carts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cart_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cart_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "public_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cart_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ]
      >;
      wishlists: TableDef<
        Wishlist,
        { id?: string; user_id: string; created_at?: string },
        Partial<Omit<Wishlist, "id" | "created_at">>
      >;
      wishlist_items: TableDef<
        WishlistItem,
        { id?: string; wishlist_id: string; product_id: string; created_at?: string },
        Partial<Omit<WishlistItem, "id" | "created_at">>,
        [
          {
            foreignKeyName: "wishlist_items_wishlist_id_fkey";
            columns: ["wishlist_id"];
            isOneToOne: false;
            referencedRelation: "wishlists";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "wishlist_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "wishlist_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "public_products";
            referencedColumns: ["id"];
          },
        ]
      >;
      orders: TableDef<
        Order,
        Omit<
          Order,
          | "id"
          | "created_at"
          | "updated_at"
          | "idempotency_key"
          | "order_status"
          | "payment_status"
          | "shipping_charge"
          | "discount_amount"
          | "tax_amount"
          | "cod_advance_amount"
          | "cod_balance_amount"
          | "coupon_code"
          | "courier_name"
          | "tracking_number"
          | "shipped_at"
          | "delivered_at"
          | "cancelled_at"
          | "stock_restored_at"
          | "notes"
        > & {
          id?: string;
          idempotency_key?: string | null;
          order_status?: OrderStatus;
          payment_status?: PaymentStatus;
          shipping_charge?: number;
          discount_amount?: number;
          tax_amount?: number;
          cod_advance_amount?: number;
          cod_balance_amount?: number;
          coupon_code?: string | null;
          courier_name?: string | null;
          tracking_number?: string | null;
          shipped_at?: string | null;
          delivered_at?: string | null;
          cancelled_at?: string | null;
          stock_restored_at?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        },
        Partial<Omit<Order, "id" | "created_at">>
      >;
      order_items: TableDef<
        OrderItem,
        Omit<OrderItem, "id" | "created_at" | "product_id" | "variant_id" | "variant_attributes_snapshot" | "image_snapshot"> & {
          id?: string;
          product_id?: string | null;
          variant_id?: string | null;
          variant_attributes_snapshot?: VariantAttributes;
          image_snapshot?: string | null;
          created_at?: string;
        },
        Partial<Omit<OrderItem, "id" | "created_at">>,
        [
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ]
      >;
      payments: TableDef<
        Payment,
        Omit<
          Payment,
          | "id"
          | "created_at"
          | "updated_at"
          | "gateway_order_id"
          | "gateway_payment_id"
          | "payment_status"
          | "transaction_reference"
          | "webhook_event_id"
          | "verified_at"
        > & {
          id?: string;
          gateway_order_id?: string | null;
          gateway_payment_id?: string | null;
          payment_status?: PaymentStatus;
          transaction_reference?: string | null;
          webhook_event_id?: string | null;
          verified_at?: string | null;
          created_at?: string;
          updated_at?: string;
        },
        Partial<Omit<Payment, "id" | "created_at">>,
        [
          {
            foreignKeyName: "payments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ]
      >;
      order_status_history: TableDef<
        OrderStatusHistory,
        Omit<OrderStatusHistory, "id" | "created_at" | "previous_status" | "note" | "changed_by"> & {
          id?: string;
          previous_status?: OrderStatus | null;
          note?: string | null;
          changed_by?: string | null;
          created_at?: string;
        },
        Partial<Omit<OrderStatusHistory, "id" | "created_at">>,
        [
          {
            foreignKeyName: "order_status_history_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ]
      >;
      coupons: TableDef<
        Coupon,
        Omit<
          Coupon,
          | "id"
          | "created_at"
          | "updated_at"
          | "minimum_purchase"
          | "maximum_discount"
          | "start_at"
          | "expires_at"
          | "usage_limit"
          | "usage_count"
          | "per_customer_limit"
          | "is_active"
        > & {
          id?: string;
          minimum_purchase?: number;
          maximum_discount?: number | null;
          start_at?: string | null;
          expires_at?: string | null;
          usage_limit?: number | null;
          usage_count?: number;
          per_customer_limit?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        },
        Partial<Omit<Coupon, "id" | "created_at">>
      >;
      coupon_redemptions: TableDef<
        CouponRedemption,
        Omit<CouponRedemption, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        },
        Partial<Omit<CouponRedemption, "id" | "created_at">>,
        [
          {
            foreignKeyName: "coupon_redemptions_coupon_id_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "coupons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "coupon_redemptions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ]
      >;
      inventory_adjustments: TableDef<
        InventoryAdjustment,
        Omit<InventoryAdjustment, "id" | "created_at" | "adjusted_by"> & {
          id?: string;
          adjusted_by?: string | null;
          created_at?: string;
        },
        Partial<Omit<InventoryAdjustment, "id" | "created_at">>,
        [
          {
            foreignKeyName: "inventory_adjustments_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_adjustments_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ]
      >;
      newsletter_subscribers: TableDef<
        NewsletterSubscriber,
        { id?: string; email: string; subscribed_at?: string },
        Partial<Omit<NewsletterSubscriber, "id">>
      >;
      webhook_events: TableDef<
        WebhookEvent,
        {
          id?: string;
          gateway: string;
          event_id: string;
          event_type: string;
          payload?: Json;
          status?: WebhookEventStatus;
          attempts?: number;
          last_error?: string | null;
          received_at?: string;
          last_attempted_at?: string;
          processed_at?: string | null;
        },
        Partial<Omit<WebhookEvent, "id">>
      >;
    };
    Views: {
      public_products: {
        Row: PlainRecord<PublicProduct>;
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      current_user_role: {
        Args: Record<string, never>;
        Returns: string | null;
      };
      is_owner: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      is_owner_or_staff: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      place_order_transactional: {
        Args: {
          p_user_id: string;
          p_shipping_address: PlainRecord<ShippingAddressSnapshot>;
          p_payment_method: PaymentMethod;
          p_idempotency_key: string;
          p_coupon_code?: string | null;
          p_notes?: string | null;
          p_items?: { variant_id: string; quantity: number }[] | null;
          p_cod_advance_amount?: number | null;
        };
        Returns: PlainRecord<PlaceOrderRpcResult>;
      };
      restore_order_stock_transactional: {
        Args: {
          p_order_id: string;
          p_reason?: string;
          p_actor_id?: string | null;
        };
        Returns: PlainRecord<RestoreOrderStockRpcResult>;
      };
      adjust_inventory_transactional: {
        Args: {
          p_variant_id: string;
          p_adjustment: number;
          p_reason: string;
          p_actor_id?: string | null;
        };
        Returns: PlainRecord<AdjustInventoryRpcResult>;
      };
      update_order_status_transactional: {
        Args: {
          p_order_id: string;
          p_new_status: OrderStatus;
          p_note?: string | null;
          p_courier_name?: string | null;
          p_tracking_number?: string | null;
          p_actor_id?: string | null;
        };
        Returns: PlainRecord<UpdateOrderStatusRpcResult>;
      };
      verify_payment_and_confirm_order: {
        Args: {
          p_order_id: string;
          p_gateway_order_id: string;
          p_gateway_payment_id: string;
          p_webhook_event_id?: string | null;
          p_transaction_reference?: string | null;
        };
        Returns: PlainRecord<VerifyPaymentRpcResult>;
      };
      mark_payment_failed_transactional: {
        Args: {
          p_order_id: string;
          p_gateway_payment_id?: string | null;
          p_webhook_event_id?: string | null;
          p_reason?: string;
        };
        Returns: PlainRecord<MarkPaymentFailedRpcResult>;
      };
      upsert_cart_item_transactional: {
        Args: {
          p_user_id: string;
          p_variant_id: string;
          p_quantity: number;
          p_mode?: "add" | "set";
        };
        Returns: PlainRecord<UpsertCartItemRpcResult>;
      };
      get_owner_product_costs: {
        Args: {
          p_product_ids?: string[] | null;
        };
        Returns: PlainRecord<OwnerProductCostRow>[];
      };
      settle_cod_payment_transactional: {
        Args: {
          p_order_id: string;
          p_reference?: string | null;
          p_actor_id?: string | null;
        };
        Returns: PlainRecord<SettleCodPaymentRpcResult>;
      };
      get_auth_user_id_by_email: {
        Args: {
          p_email: string;
        };
        Returns: string | null;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
