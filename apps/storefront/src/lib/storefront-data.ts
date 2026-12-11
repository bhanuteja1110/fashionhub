import {
  getEffectiveVariantPrice,
  getProductStockStatus,
  isSupabaseConfigured,
  type Address,
  type Category,
  type Order,
  type OrderItem,
  type OrderStatusHistory,
  type Payment,
  type ProductImage,
  type ProductVariant,
  type Profile,
  type PublicProduct,
  type StoreSettings,
  type TypedSupabaseClient,
} from "@spread/shared";
import { getPublicSupabaseClient, getRequestSupabaseClient } from "./supabase-helpers";
import {
  DEFAULT_STORE_SETTINGS,
  type CatalogQueryParams,
  type CatalogResult,
  type CategoryWithCount,
  type HydratedCartItem,
  type OrderWithDetails,
  type StorefrontProduct,
} from "./types";

function sanitizeSearchTerm(input: string): string {
  return input
    .trim()
    .replace(/[%_,()]/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 100);
}

function getVariantAttributeValue(
  attributes: Record<string, string> | null | undefined,
  keys: string[]
): string | null {
  if (!attributes) return null;
  for (const [k, v] of Object.entries(attributes)) {
    if (keys.includes(k.trim().toLowerCase()) && typeof v === "string" && v.trim()) {
      return v.trim();
    }
  }
  return null;
}

export function getVariantSize(attributes: Record<string, string> | null | undefined): string | null {
  return getVariantAttributeValue(attributes, ["size"]);
}

export function getVariantColor(attributes: Record<string, string> | null | undefined): string | null {
  return getVariantAttributeValue(attributes, ["color", "colour"]);
}

async function hydrateProducts(
  supabase: TypedSupabaseClient,
  rawProducts: PublicProduct[]
): Promise<StorefrontProduct[]> {
  if (rawProducts.length === 0) return [];

  const productIds = rawProducts.map((p) => p.id);
  const categoryIds = Array.from(new Set(rawProducts.map((p) => p.category_id)));

  const [imagesRes, variantsRes, categoriesRes] = await Promise.all([
    supabase
      .from("product_images")
      .select("*")
      .in("product_id", productIds)
      .order("display_order", { ascending: true }),
    supabase
      .from("product_variants")
      .select("*")
      .in("product_id", productIds)
      .order("created_at", { ascending: true }),
    supabase
      .from("categories")
      .select("id, name, slug")
      .in("id", categoryIds),
  ]);

  const imagesByProduct = new Map<string, ProductImage[]>();
  for (const img of (imagesRes.data ?? []) as ProductImage[]) {
    const list = imagesByProduct.get(img.product_id) ?? [];
    list.push(img);
    imagesByProduct.set(img.product_id, list);
  }

  const variantsByProduct = new Map<string, ProductVariant[]>();
  for (const variant of (variantsRes.data ?? []) as ProductVariant[]) {
    const list = variantsByProduct.get(variant.product_id) ?? [];
    list.push(variant);
    variantsByProduct.set(variant.product_id, list);
  }

  const categoryById = new Map<string, Pick<Category, "id" | "name" | "slug">>();
  for (const cat of (categoriesRes.data ?? []) as Pick<Category, "id" | "name" | "slug">[]) {
    categoryById.set(cat.id, cat);
  }

  return rawProducts.map((product) => ({
    ...product,
    category: categoryById.get(product.category_id) ?? null,
    images: imagesByProduct.get(product.id) ?? [],
    variants: variantsByProduct.get(product.id) ?? [],
  }));
}

export async function getStoreSettings(): Promise<StoreSettings> {
  const supabase = getPublicSupabaseClient();
  if (!supabase) return DEFAULT_STORE_SETTINGS;

  try {
    const { data, error } = await supabase
      .from("store_settings")
      .select("*")
      .limit(1)
      .maybeSingle();

    if (error || !data) return DEFAULT_STORE_SETTINGS;

    return {
      ...DEFAULT_STORE_SETTINGS,
      ...data,
      tax_configuration: {
        ...DEFAULT_STORE_SETTINGS.tax_configuration,
        ...(data.tax_configuration ?? {}),
      },
      payment_settings: {
        ...DEFAULT_STORE_SETTINGS.payment_settings,
        ...(data.payment_settings ?? {}),
      },
      faq_items: Array.isArray(data.faq_items) ? data.faq_items : [],
      social_links: data.social_links ?? {},
    };
  } catch {
    return DEFAULT_STORE_SETTINGS;
  }
}

export async function getActiveCategories(): Promise<CategoryWithCount[]> {
  const supabase = getPublicSupabaseClient();
  if (!supabase) return [];

  try {
    const [categoriesRes, productsRes] = await Promise.all([
      supabase
        .from("categories")
        .select("*")
        .eq("is_active", true)
        .order("display_order", { ascending: true })
        .order("name", { ascending: true }),
      supabase
        .from("public_products")
        .select("category_id")
        .eq("product_status", "published"),
    ]);

    if (categoriesRes.error || !categoriesRes.data) return [];

    const countByCategory = new Map<string, number>();
    for (const row of productsRes.data ?? []) {
      countByCategory.set(row.category_id, (countByCategory.get(row.category_id) ?? 0) + 1);
    }

    return categoriesRes.data.map((cat) => ({
      ...cat,
      product_count: countByCategory.get(cat.id) ?? 0,
    }));
  } catch {
    return [];
  }
}

export async function getCategoryBySlug(slug: string): Promise<CategoryWithCount | null> {
  const supabase = getPublicSupabaseClient();
  if (!supabase || !slug) return null;

  try {
    const { data, error } = await supabase
      .from("categories")
      .select("*")
      .eq("slug", slug)
      .eq("is_active", true)
      .maybeSingle();

    if (error || !data) return null;

    const { count } = await supabase
      .from("public_products")
      .select("id", { count: "exact", head: true })
      .eq("category_id", data.id)
      .eq("product_status", "published");

    return {
      ...data,
      product_count: count ?? 0,
    };
  } catch {
    return null;
  }
}

export async function getPublishedProducts(
  params: CatalogQueryParams = {}
): Promise<CatalogResult> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(48, Math.max(1, params.pageSize ?? 12));
  const empty: CatalogResult = {
    products: [],
    total: 0,
    page,
    pageSize,
    totalPages: 1,
    availableSizes: [],
    availableColors: [],
  };

  const supabase = getPublicSupabaseClient();
  if (!supabase) return empty;

  try {
    let categoryId: string | null = null;
    if (params.category) {
      const { data: catData } = await supabase
        .from("categories")
        .select("id")
        .eq("slug", params.category)
        .eq("is_active", true)
        .maybeSingle();

      if (!catData) {
        return empty;
      }
      categoryId = catData.id;
    }

    let query = supabase
      .from("public_products")
      .select("*")
      .eq("product_status", "published");

    if (categoryId) {
      query = query.eq("category_id", categoryId);
    }

    if (params.featured) {
      query = query.eq("is_featured", true);
    }

    if (params.bestseller) {
      query = query.eq("is_bestseller", true);
    }

    if (typeof params.minPrice === "number" && Number.isFinite(params.minPrice)) {
      query = query.gte("selling_price", params.minPrice);
    }

    if (typeof params.maxPrice === "number" && Number.isFinite(params.maxPrice)) {
      query = query.lte("selling_price", params.maxPrice);
    }

    const searchTerm = params.q ? sanitizeSearchTerm(params.q) : "";
    if (searchTerm) {
      query = query.or(
        `name.ilike.%${searchTerm}%,brand.ilike.%${searchTerm}%,sku.ilike.%${searchTerm}%,short_description.ilike.%${searchTerm}%,description.ilike.%${searchTerm}%`
      );
    }

    const sort = params.sort ?? "recommended";
    if (sort === "price_asc") {
      query = query.order("selling_price", { ascending: true }).order("created_at", { ascending: false });
    } else if (sort === "price_desc") {
      query = query.order("selling_price", { ascending: false }).order("created_at", { ascending: false });
    } else if (sort === "newest") {
      query = query.order("created_at", { ascending: false });
    } else if (sort === "popularity") {
      query = query
        .order("is_bestseller", { ascending: false })
        .order("is_featured", { ascending: false })
        .order("created_at", { ascending: false });
    } else {
      query = query
        .order("is_featured", { ascending: false })
        .order("is_bestseller", { ascending: false })
        .order("created_at", { ascending: false });
    }

    const { data: rawProducts, error } = await query;
    if (error || !rawProducts) return empty;

    const hydrated = await hydrateProducts(supabase, rawProducts as PublicProduct[]);

    // Extract all dynamic size & color facet options from candidate products
    const sizeSet = new Set<string>();
    const colorSet = new Set<string>();
    for (const product of hydrated) {
      for (const variant of product.variants) {
        const size = getVariantSize(variant.attributes);
        if (size) sizeSet.add(size);
        const color = getVariantColor(variant.attributes);
        if (color) colorSet.add(color);
      }
    }

    const sizeFilter = params.size?.trim().toLowerCase();
    const colorFilter = params.color?.trim().toLowerCase();

    const filtered = hydrated.filter((product) => {
      if (params.inStock) {
        const stockStatus = getProductStockStatus(product, product.variants);
        if (stockStatus === "out_of_stock") return false;
      }

      if (sizeFilter) {
        const hasSize = product.variants.some((v) => {
          const val = getVariantSize(v.attributes);
          return val?.toLowerCase() === sizeFilter;
        });
        if (!hasSize) return false;
      }

      if (colorFilter) {
        const hasColor = product.variants.some((v) => {
          const val = getVariantColor(v.attributes);
          return val?.toLowerCase() === colorFilter;
        });
        if (!hasColor) return false;
      }

      return true;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const startIdx = (safePage - 1) * pageSize;
    const paginated = filtered.slice(startIdx, startIdx + pageSize);

    const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "3XL", "FREE SIZE", "ONE SIZE"];
    const availableSizes = Array.from(sizeSet).sort((a, b) => {
      const idxA = SIZE_ORDER.indexOf(a.toUpperCase());
      const idxB = SIZE_ORDER.indexOf(b.toUpperCase());
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b, undefined, { numeric: true });
    });

    const availableColors = Array.from(colorSet).sort((a, b) => a.localeCompare(b));

    return {
      products: paginated,
      total,
      page: safePage,
      pageSize,
      totalPages,
      availableSizes,
      availableColors,
    };
  } catch {
    return empty;
  }
}

export async function getProductBySlug(slug: string): Promise<StorefrontProduct | null> {
  const supabase = getPublicSupabaseClient();
  if (!supabase || !slug) return null;

  try {
    const { data, error } = await supabase
      .from("public_products")
      .select("*")
      .eq("slug", slug)
      .eq("product_status", "published")
      .maybeSingle();

    if (error || !data) return null;

    const hydrated = await hydrateProducts(supabase, [data as PublicProduct]);
    return hydrated[0] ?? null;
  } catch {
    return null;
  }
}

export async function getProductsBySlugs(slugs: string[]): Promise<StorefrontProduct[]> {
  const supabase = getPublicSupabaseClient();
  const cleanSlugs = Array.from(new Set(slugs.map((s) => s.trim()).filter(Boolean))).slice(0, 12);
  if (!supabase || cleanSlugs.length === 0) return [];

  try {
    const { data, error } = await supabase
      .from("public_products")
      .select("*")
      .in("slug", cleanSlugs)
      .eq("product_status", "published");

    if (error || !data) return [];

    const hydrated = await hydrateProducts(supabase, data as PublicProduct[]);
    const mapBySlug = new Map(hydrated.map((p) => [p.slug, p]));
    return cleanSlugs
      .map((s) => mapBySlug.get(s))
      .filter((p): p is StorefrontProduct => Boolean(p));
  } catch {
    return [];
  }
}

export async function getRelatedProducts(
  productId: string,
  categoryId: string,
  limit = 4
): Promise<StorefrontProduct[]> {
  const supabase = getPublicSupabaseClient();
  if (!supabase) return [];

  try {
    const { data: sameCategory } = await supabase
      .from("public_products")
      .select("*")
      .eq("category_id", categoryId)
      .eq("product_status", "published")
      .neq("id", productId)
      .order("is_bestseller", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(limit);

    let list = (sameCategory ?? []) as PublicProduct[];

    if (list.length < limit) {
      const existingIds = [productId, ...list.map((p) => p.id)];
      const { data: fallback } = await supabase
        .from("public_products")
        .select("*")
        .eq("product_status", "published")
        .not("id", "in", `(${existingIds.join(",")})`)
        .order("is_featured", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(limit - list.length);

      list = [...list, ...((fallback ?? []) as PublicProduct[])];
    }

    return hydrateProducts(supabase, list);
  } catch {
    return [];
  }
}

export async function getHomepageData(): Promise<{
  settings: StoreSettings;
  categories: CategoryWithCount[];
  newArrivals: StorefrontProduct[];
  bestsellers: StorefrontProduct[];
  featured: StorefrontProduct[];
  isConfigured: boolean;
}> {
  const configured = isSupabaseConfigured();
  if (!configured) {
    return {
      settings: DEFAULT_STORE_SETTINGS,
      categories: [],
      newArrivals: [],
      bestsellers: [],
      featured: [],
      isConfigured: false,
    };
  }

  const supabase = getPublicSupabaseClient();
  if (!supabase) {
    return {
      settings: DEFAULT_STORE_SETTINGS,
      categories: [],
      newArrivals: [],
      bestsellers: [],
      featured: [],
      isConfigured: false,
    };
  }

  try {
    const [settings, categories, newestRes, bestsellersRes, featuredRes] = await Promise.all([
      getStoreSettings(),
      getActiveCategories(),
      supabase
        .from("public_products")
        .select("*")
        .eq("product_status", "published")
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("public_products")
        .select("*")
        .eq("product_status", "published")
        .eq("is_bestseller", true)
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("public_products")
        .select("*")
        .eq("product_status", "published")
        .eq("is_featured", true)
        .order("created_at", { ascending: false })
        .limit(8),
    ]);

    const newestRaw = (newestRes.data ?? []) as PublicProduct[];
    const bestsellersRaw = (bestsellersRes.data ?? []) as PublicProduct[];
    const featuredRaw = (featuredRes.data ?? []) as PublicProduct[];

    // Deduplicate before hydrating so we run only one batch of variant/image queries
    const uniqueMap = new Map<string, PublicProduct>();
    for (const p of [...newestRaw, ...bestsellersRaw, ...featuredRaw]) {
      uniqueMap.set(p.id, p);
    }

    const hydratedAll = await hydrateProducts(supabase, Array.from(uniqueMap.values()));
    const hydratedMap = new Map(hydratedAll.map((p) => [p.id, p]));

    const pick = (rows: PublicProduct[]) =>
      rows
        .map((r) => hydratedMap.get(r.id))
        .filter((p): p is StorefrontProduct => Boolean(p));

    return {
      settings,
      categories,
      newArrivals: pick(newestRaw),
      bestsellers: pick(bestsellersRaw),
      featured: pick(featuredRaw),
      isConfigured: true,
    };
  } catch {
    return {
      settings: DEFAULT_STORE_SETTINGS,
      categories: [],
      newArrivals: [],
      bestsellers: [],
      featured: [],
      isConfigured: true,
    };
  }
}

export async function hydrateVariantsForCart(
  supabase: TypedSupabaseClient,
  entries: { id?: string; variant_id: string; quantity: number }[]
): Promise<HydratedCartItem[]> {
  if (entries.length === 0) return [];

  const variantIds = Array.from(new Set(entries.map((e) => e.variant_id)));
  const { data: variantsData } = await supabase
    .from("product_variants")
    .select("*")
    .in("id", variantIds);

  const variants = (variantsData ?? []) as ProductVariant[];
  if (variants.length === 0) return [];

  const productIds = Array.from(new Set(variants.map((v) => v.product_id)));
  const { data: productsData } = await supabase
    .from("public_products")
    .select("*")
    .in("id", productIds)
    .eq("product_status", "published");

  const products = (productsData ?? []) as PublicProduct[];
  const productById = new Map(products.map((p) => [p.id, p]));
  const variantById = new Map(variants.map((v) => [v.id, v]));

  const hydrated: HydratedCartItem[] = [];
  for (const entry of entries) {
    const variant = variantById.get(entry.variant_id);
    if (!variant) continue;
    const product = productById.get(variant.product_id);
    if (!product) continue;

    const { sellingPrice, originalPrice } = getEffectiveVariantPrice(product, variant);

    hydrated.push({
      id: entry.id ?? `guest-${variant.id}`,
      variant_id: variant.id,
      product_id: product.id,
      quantity: entry.quantity,
      product_name: product.name,
      product_slug: product.slug,
      brand: product.brand,
      image_url: product.main_image_url,
      variant_title: variant.title,
      variant_sku: variant.sku,
      attributes: variant.attributes ?? {},
      unit_price: sellingPrice,
      original_price: originalPrice,
      stock_quantity: variant.stock_quantity,
      track_inventory: product.track_inventory,
      continue_selling_out_of_stock: product.continue_selling_out_of_stock,
      is_available: variant.is_available,
      requires_shipping: product.requires_shipping,
    });
  }

  return hydrated;
}

export async function getUserCart(userId: string): Promise<HydratedCartItem[]> {
  const supabase = await getRequestSupabaseClient();
  if (!supabase || !userId) return [];

  try {
    const { data: cart } = await supabase
      .from("carts")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();

    if (!cart) return [];

    const { data: items } = await supabase
      .from("cart_items")
      .select("id, variant_id, quantity")
      .eq("cart_id", cart.id)
      .order("created_at", { ascending: true });

    if (!items || items.length === 0) return [];

    return hydrateVariantsForCart(supabase, items);
  } catch {
    return [];
  }
}

export async function getUserWishlistIds(userId: string): Promise<string[]> {
  const supabase = await getRequestSupabaseClient();
  if (!supabase || !userId) return [];

  try {
    const { data: wishlist } = await supabase
      .from("wishlists")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();

    if (!wishlist) return [];

    const { data: items } = await supabase
      .from("wishlist_items")
      .select("product_id")
      .eq("wishlist_id", wishlist.id)
      .order("created_at", { ascending: false });

    return (items ?? []).map((item) => item.product_id);
  } catch {
    return [];
  }
}

export async function getUserWishlistProducts(userId: string): Promise<StorefrontProduct[]> {
  const supabase = await getRequestSupabaseClient();
  if (!supabase || !userId) return [];

  try {
    const ids = await getUserWishlistIds(userId);
    if (ids.length === 0) return [];

    const { data: rawProducts } = await supabase
      .from("public_products")
      .select("*")
      .in("id", ids)
      .eq("product_status", "published");

    if (!rawProducts || rawProducts.length === 0) return [];

    const hydrated = await hydrateProducts(supabase, rawProducts as PublicProduct[]);
    const byId = new Map(hydrated.map((p) => [p.id, p]));
    return ids.map((id) => byId.get(id)).filter((p): p is StorefrontProduct => Boolean(p));
  } catch {
    return [];
  }
}

export async function getUserProfile(userId: string): Promise<Profile | null> {
  const supabase = await getRequestSupabaseClient();
  if (!supabase || !userId) return null;

  try {
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    return (data as Profile | null) ?? null;
  } catch {
    return null;
  }
}

export async function getUserAddresses(userId: string): Promise<Address[]> {
  const supabase = await getRequestSupabaseClient();
  if (!supabase || !userId) return [];

  try {
    const { data } = await supabase
      .from("addresses")
      .select("*")
      .eq("user_id", userId)
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: false });

    return (data ?? []) as Address[];
  } catch {
    return [];
  }
}

export async function getUserOrders(userId: string): Promise<Order[]> {
  const supabase = await getRequestSupabaseClient();
  if (!supabase || !userId) return [];

  try {
    const { data } = await supabase
      .from("orders")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    return (data ?? []) as Order[];
  } catch {
    return [];
  }
}

export async function getUserOrderById(
  userId: string,
  orderId: string
): Promise<OrderWithDetails | null> {
  const supabase = await getRequestSupabaseClient();
  if (!supabase || !userId || !orderId) return null;

  try {
    const { data: order } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .eq("user_id", userId)
      .maybeSingle();

    if (!order) return null;

    const [itemsRes, paymentsRes, historyRes] = await Promise.all([
      supabase
        .from("order_items")
        .select("*")
        .eq("order_id", order.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("payments")
        .select("*")
        .eq("order_id", order.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("order_status_history")
        .select("*")
        .eq("order_id", order.id)
        .order("created_at", { ascending: true }),
    ]);

    return {
      ...(order as Order),
      items: (itemsRes.data ?? []) as OrderItem[],
      payments: (paymentsRes.data ?? []) as Payment[],
      status_history: (historyRes.data ?? []) as OrderStatusHistory[],
    };
  } catch {
    return null;
  }
}

export async function getPublishedProductSlugs(): Promise<
  { slug: string; updated_at: string }[]
> {
  const supabase = getPublicSupabaseClient();
  if (!supabase) return [];

  try {
    const { data } = await supabase
      .from("public_products")
      .select("slug, updated_at")
      .eq("product_status", "published");

    return (data ?? []) as { slug: string; updated_at: string }[];
  } catch {
    return [];
  }
}
