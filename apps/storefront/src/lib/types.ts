import type {
  Category,
  Order,
  OrderItem,
  OrderStatusHistory,
  Payment,
  ProductImage,
  ProductVariant,
  PublicProduct,
  StoreSettings,
} from "@spread/shared";

export interface CategoryWithCount extends Category {
  product_count: number;
}

export interface StorefrontProduct extends PublicProduct {
  category: Pick<Category, "id" | "name" | "slug"> | null;
  images: ProductImage[];
  variants: ProductVariant[];
  is_new?: boolean;
}

export type CatalogSortOption =
  | "recommended"
  | "newest"
  | "price_asc"
  | "price_desc"
  | "popularity";

export interface CatalogQueryParams {
  q?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  size?: string;
  color?: string;
  featured?: boolean;
  bestseller?: boolean;
  sort?: CatalogSortOption;
  page?: number;
  pageSize?: number;
}

export interface CatalogResult {
  products: StorefrontProduct[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  availableSizes: string[];
  availableColors: string[];
}

export interface HydratedCartItem {
  id: string;
  variant_id: string;
  product_id: string;
  quantity: number;
  product_name: string;
  product_slug: string;
  brand: string | null;
  image_url: string | null;
  variant_title: string;
  variant_sku: string;
  attributes: Record<string, string>;
  unit_price: number;
  original_price: number | null;
  stock_quantity: number;
  track_inventory: boolean;
  continue_selling_out_of_stock: boolean;
  is_available: boolean;
  requires_shipping: boolean;
}

export interface OrderWithDetails extends Order {
  items: OrderItem[];
  payments: Payment[];
  status_history: OrderStatusHistory[];
}

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  id: "00000000-0000-0000-0000-000000000000",
  singleton_key: true,
  store_name: "Famous Fashion Hub",
  logo_url: null,
  description: "Premium menswear and everyday wardrobe essentials.",
  contact_email: "support@famousfashionhub.in",
  contact_phone: "+91 98765 43210",
  business_address: "",
  currency: "INR",
  country: "IN",
  accent_color: "#1D4ED8",
  announcement_text: null,
  hero_title: "Premium Menswear",
  hero_description:
    "Thoughtfully crafted everyday essentials across apparel, accessories, and modern living.",
  hero_image_url: null,
  hero_cta_label: "Shop Collection",
  hero_cta_href: "/shop",
  hero_secondary_label: "Explore Categories",
  hero_secondary_href: "/shop?sort=newest",
  promo_banner_title: null,
  promo_banner_description: null,
  promo_banner_image_url: null,
  promo_banner_cta_label: null,
  promo_banner_cta_href: null,
  shipping_charge: 99,
  free_shipping_threshold: 999,
  expected_delivery_text: "",
  tax_configuration: {
    enabled: true,
    rate_percent: 0,
    inclusive: true,
    label: "GST",
  },
  payment_settings: {
    cod_enabled: true,
    online_enabled: false,
    razorpay_enabled: false,
    cod_max_order_amount: 50000,
    cod_min_advance_amount: 150,
  },
  return_policy: "",
  cancellation_policy: "",
  shipping_policy: "",
  privacy_policy: "",
  terms_and_conditions: "",
  about_us: "",
  faq_items: [],
  social_links: {},
  created_at: new Date(0).toISOString(),
  updated_at: new Date(0).toISOString(),
};
