export * from "./database";

import type {
  Category,
  InventoryAdjustment,
  Order,
  OrderItem,
  OrderStatus,
  OrderStatusHistory,
  Payment,
  Product,
  ProductImage,
  ProductVariant,
  Profile,
  PublicProduct,
  CartItem,
  WishlistItem,
} from "./database";

/**
 * Joined Storefront Product model (safe for public/customer consumption; omits cost_price).
 */
export interface ProductWithDetails extends PublicProduct {
  category?: Category | null;
  images: ProductImage[];
  variants: ProductVariant[];
}

/**
 * Joined Owner Product model (includes private cost_price).
 */
export interface AdminProductWithDetails extends Product {
  category?: Category | null;
  images: ProductImage[];
  variants: ProductVariant[];
}

/**
 * Cart item enriched with product and variant pricing/stock details.
 */
export interface CartItemWithDetails extends CartItem {
  product: PublicProduct;
  variant: ProductVariant;
}

/**
 * Wishlist item enriched with product summary.
 */
export interface WishlistItemWithDetails extends WishlistItem {
  product: ProductWithDetails;
}

/**
 * Full Order model including line items, payments, audit timeline, and optional customer profile.
 */
export interface OrderWithDetails extends Order {
  items: OrderItem[];
  payments: Payment[];
  status_history: OrderStatusHistory[];
  customer?: Profile | null;
}

/**
 * Variant row joined with its parent product metadata for inventory management tables.
 */
export interface InventoryVariantWithProduct extends ProductVariant {
  product: Pick<
    Product,
    | "id"
    | "name"
    | "slug"
    | "sku"
    | "main_image_url"
    | "product_status"
    | "selling_price"
    | "low_stock_threshold"
    | "track_inventory"
    | "continue_selling_out_of_stock"
  >;
}

/**
 * Inventory adjustment enriched with product, variant, and actor info.
 */
export interface InventoryAdjustmentWithDetails extends InventoryAdjustment {
  product?: Pick<Product, "id" | "name" | "sku"> | null;
  variant?: Pick<ProductVariant, "id" | "title" | "sku"> | null;
  actor?: Pick<Profile, "id" | "full_name" | "email"> | null;
}

/**
 * Customer summary row for owner CRM dashboard.
 */
export interface CustomerSummary extends Profile {
  order_count: number;
  total_spent: number;
  last_order_at: string | null;
}

/**
 * Revenue chart point for owner analytics.
 */
export interface RevenueTrendPoint {
  date: string;
  revenue: number;
  orders: number;
}

/**
 * Top selling product summary for owner analytics.
 */
export interface TopSellingProduct {
  product_id: string | null;
  product_name: string;
  sku: string;
  image_url: string | null;
  units_sold: number;
  gross_revenue: number;
}

/**
 * Owner dashboard overview metrics snapshot.
 */
export interface DashboardStats {
  totalRevenue: number;
  totalOrders: number;
  pendingOrders: number;
  confirmedOrders: number;
  processingOrders: number;
  shippedOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  averageOrderValue: number;
  totalCustomers: number;
  totalProducts: number;
  publishedProducts: number;
  lowStockCount: number;
  outOfStockCount: number;
  ordersByStatus: Record<OrderStatus, number>;
  revenueByDay: RevenueTrendPoint[];
  recentOrders: Order[];
  lowStockVariants: InventoryVariantWithProduct[];
  topProducts: TopSellingProduct[];
}

/**
 * Standard paginated list wrapper.
 */
export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/**
 * Standard Server Action / API response envelope.
 */
export type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string; fieldErrors?: Record<string, string[]> };
