import { cache } from "react";
import { unstable_cache } from "next/cache";
import {
  getEffectiveVariantPrice,
  getProductStockStatus,
  getVariantColorValue,
  isSupabaseConfigured,
  resolveImageForColor,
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
export { sanitizeExternalUrl, sanitizeHref } from "./safe-url";
import {
  DEFAULT_STORE_SETTINGS,
  type CatalogQueryParams,
  type CatalogResult,
  type CatalogSortOption,
  type CategoryWithCount,
  type HydratedCartItem,
  type OrderWithDetails,
  type StorefrontProduct,
} from "./types";

const CATALOG_REVALIDATE_SECONDS = 60;
const NEW_ARRIVAL_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

const SIZE_ORDER = [
  "XXS",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "2XL",
  "3XL",
  "FREE SIZE",
  "ONE SIZE",
];

function sortAvailableSizes(sizeSet: Set<string>): string[] {
  return Array.from(sizeSet).sort((a, b) => {
    const idxA = SIZE_ORDER.indexOf(a.toUpperCase());
    const idxB = SIZE_ORDER.indexOf(b.toUpperCase());
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b, undefined, { numeric: true });
  });
}

/**
 * Explicit public-safe column list on `public_products`:
 * - Excludes heavy Postgres `search_vector` tsvector payload
 * - Never includes `cost_price` (already excluded by the `public_products` view)
 */
const PUBLIC_PRODUCT_COLUMNS =
  "id, category_id, name, slug, short_description, description, brand, tags, specifications, materials, size_guide, selling_price, original_price, main_image_url, product_status, is_featured, is_bestseller, sku, track_inventory, continue_selling_out_of_stock, low_stock_threshold, weight, length_cm, width_cm, height_cm, requires_shipping, seo_title, seo_description, created_at, updated_at" as const;

type PublicProductRow = Omit<PublicProduct, "search_vector">;

interface NormalizedCatalogParams {
  q?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  size?: string;
  color?: string;
  featured?: boolean;
  bestseller?: boolean;
  sort: CatalogSortOption;
  page: number;
  pageSize: number;
}

function sanitizeSearchTerm(input: string): string {
  return input
    .trim()
    .replace(/[%_,()."'{}\\\\*;:!&|<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

function getEffectiveProductPrices(product: StorefrontProduct): {
  minPrice: number;
  maxPrice: number;
} {
  const activeVariants = product.variants.filter((v) => v.is_available);
  const pool = activeVariants.length > 0 ? activeVariants : product.variants;
  if (pool.length === 0) {
    const base = getEffectiveVariantPrice(product).sellingPrice;
    return { minPrice: base, maxPrice: base };
  }
  let minPrice = Infinity;
  let maxPrice = -Infinity;
  for (const variant of pool) {
    const { sellingPrice } = getEffectiveVariantPrice(product, variant);
    if (sellingPrice < minPrice) minPrice = sellingPrice;
    if (sellingPrice > maxPrice) maxPrice = sellingPrice;
  }
  return { minPrice, maxPrice };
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

function normalizePublicProduct(row: PublicProductRow): PublicProduct {
  return {
    ...row,
    search_vector: null,
  };
}

async function hydrateProducts(
  supabase: TypedSupabaseClient,
  rawProducts: PublicProductRow[]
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

  if (imagesRes.error) {
    throw new Error(imagesRes.error.message || "Failed to load product images.");
  }
  if (variantsRes.error) {
    throw new Error(variantsRes.error.message || "Failed to load product variants.");
  }
  if (categoriesRes.error) {
    throw new Error(categoriesRes.error.message || "Failed to load product categories.");
  }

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

  const nowMs = Date.now();

  return rawProducts.map((product) => {
    const createdMs = new Date(product.created_at).getTime();
    const isNew = Number.isFinite(createdMs) && nowMs - createdMs <= NEW_ARRIVAL_WINDOW_MS;

    return {
      ...normalizePublicProduct(product),
      category: categoryById.get(product.category_id) ?? null,
      images: imagesByProduct.get(product.id) ?? [],
      variants: variantsByProduct.get(product.id) ?? [],
      is_new: isNew,
    };
  });
}

function normalizeStoreSettingsRow(data: StoreSettings | null): StoreSettings {
  if (!data) return DEFAULT_STORE_SETTINGS;

  const normalizedDescription =
    data.description?.trim().toLowerCase() === "everything you love. one place."
      ? DEFAULT_STORE_SETTINGS.description
      : data.description;
  const normalizedHeroTitle =
    data.hero_title?.trim().toLowerCase() === "everything you love. one place."
      ? DEFAULT_STORE_SETTINGS.hero_title
      : data.hero_title;

  return {
    ...DEFAULT_STORE_SETTINGS,
    ...data,
    description: normalizedDescription ?? DEFAULT_STORE_SETTINGS.description,
    hero_title: normalizedHeroTitle ?? DEFAULT_STORE_SETTINGS.hero_title,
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
}

export async function getStoreSettingsUncached(): Promise<StoreSettings> {
  if (!isSupabaseConfigured()) return DEFAULT_STORE_SETTINGS;

  const supabase = getPublicSupabaseClient();
  if (!supabase) return DEFAULT_STORE_SETTINGS;

  try {
    const { data, error } = await supabase
      .from("store_settings")
      .select("*")
      .limit(1)
      .maybeSingle();

    if (error) {
      return DEFAULT_STORE_SETTINGS;
    }
    return normalizeStoreSettingsRow((data as StoreSettings | null) ?? null);
  } catch {
    return DEFAULT_STORE_SETTINGS;
  }
}

const getCachedStoreSettings = unstable_cache(
  async (): Promise<StoreSettings> => {
    const supabase = getPublicSupabaseClient();
    if (!supabase) return DEFAULT_STORE_SETTINGS;

    const { data, error } = await supabase
      .from("store_settings")
      .select("*")
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error(error.message || "Failed to load store settings.");
    }
    return normalizeStoreSettingsRow((data as StoreSettings | null) ?? null);
  },
  ["storefront:store-settings"],
  {
    revalidate: CATALOG_REVALIDATE_SECONDS,
    tags: ["store-settings"],
  }
);

export const getStoreSettings = cache(async (): Promise<StoreSettings> => {
  if (!isSupabaseConfigured()) return DEFAULT_STORE_SETTINGS;

  try {
    return await getCachedStoreSettings();
  } catch {
    return DEFAULT_STORE_SETTINGS;
  }
});

const getCachedActiveCategories = unstable_cache(
  async (): Promise<CategoryWithCount[]> => {
    const supabase = getPublicSupabaseClient();
    if (!supabase) return [];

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

    if (categoriesRes.error) {
      throw new Error(categoriesRes.error.message || "Failed to load active categories.");
    }
    if (productsRes.error) {
      throw new Error(productsRes.error.message || "Failed to count category products.");
    }

    const countByCategory = new Map<string, number>();
    for (const row of productsRes.data ?? []) {
      countByCategory.set(row.category_id, (countByCategory.get(row.category_id) ?? 0) + 1);
    }

    return (categoriesRes.data ?? []).map((cat) => ({
      ...cat,
      product_count: countByCategory.get(cat.id) ?? 0,
    }));
  },
  ["storefront:active-categories"],
  {
    revalidate: CATALOG_REVALIDATE_SECONDS,
    tags: ["categories", "products"],
  }
);

export const getActiveCategories = cache(async (): Promise<CategoryWithCount[]> => {
  if (!isSupabaseConfigured()) return [];

  try {
    return await getCachedActiveCategories();
  } catch {
    return [];
  }
});

async function fetchCategoryBySlugUncached(slug: string): Promise<CategoryWithCount | null> {
  const supabase = getPublicSupabaseClient();
  if (!supabase || !slug) return null;

  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();

  if (error) {
    throw new Error(error.message || "Failed to load category.");
  }
  if (!data) return null;

  const { count, error: countError } = await supabase
    .from("public_products")
    .select("id", { count: "exact", head: true })
    .eq("category_id", data.id)
    .eq("product_status", "published");

  if (countError) {
    throw new Error(countError.message || "Failed to count category products.");
  }

  return {
    ...data,
    product_count: count ?? 0,
  };
}

const getCategoryBySlugCached = cache(
  async (slug: string): Promise<CategoryWithCount | null> => {
    if (!slug || !isSupabaseConfigured()) return null;

    // Fast path: resolve from cached active categories (already tagged ["categories", "products"])
    // so category pages reuse RootLayout's cached list with zero extra DB calls.
    const activeCategories = await getActiveCategories();
    const matched = activeCategories.find((cat) => cat.slug === slug);
    if (matched) return matched;
    if (activeCategories.length > 0) return null;

    try {
      const cachedFn = unstable_cache(
        async (targetSlug: string) => fetchCategoryBySlugUncached(targetSlug),
        ["storefront:category-by-slug", slug],
        {
          revalidate: CATALOG_REVALIDATE_SECONDS,
          tags: ["categories", "products"],
        }
      );
      return await cachedFn(slug);
    } catch {
      return null;
    }
  }
);

export async function getCategoryBySlug(slug: string): Promise<CategoryWithCount | null> {
  return getCategoryBySlugCached(slug.trim());
}

function normalizeCatalogParams(params: CatalogQueryParams): {
  normalized: NormalizedCatalogParams;
  canonicalKey: string;
} {
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const pageSize = Math.min(48, Math.max(1, Math.floor(params.pageSize ?? 12)));
  const sort: CatalogSortOption = params.sort ?? "recommended";
  const cleanedQ = params.q ? sanitizeSearchTerm(params.q).toLowerCase() : "";

  const normalized: NormalizedCatalogParams = {
    ...(cleanedQ ? { q: cleanedQ } : {}),
    ...(params.category?.trim() ? { category: params.category.trim() } : {}),
    ...(typeof params.minPrice === "number" && Number.isFinite(params.minPrice)
      ? { minPrice: params.minPrice }
      : {}),
    ...(typeof params.maxPrice === "number" && Number.isFinite(params.maxPrice)
      ? { maxPrice: params.maxPrice }
      : {}),
    ...(params.inStock ? { inStock: true } : {}),
    ...(params.size?.trim() ? { size: params.size.trim().toLowerCase() } : {}),
    ...(params.color?.trim() ? { color: params.color.trim().toLowerCase() } : {}),
    ...(params.featured ? { featured: true } : {}),
    ...(params.bestseller ? { bestseller: true } : {}),
    sort,
    page,
    pageSize,
  };

  const sortedEntries = Object.entries(normalized)
    .filter(([, value]) => value !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));

  return {
    normalized,
    canonicalKey: JSON.stringify(Object.fromEntries(sortedEntries)),
  };
}

async function fetchPublishedProductsUncached(
  params: NormalizedCatalogParams
): Promise<CatalogResult> {
  const { page, pageSize } = params;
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

  let categoryId: string | null = null;
  if (params.category) {
    const { data: catData, error: catError } = await supabase
      .from("categories")
      .select("id")
      .eq("slug", params.category)
      .eq("is_active", true)
      .maybeSingle();

    if (catError) {
      throw new Error(catError.message || "Failed to load category filter.");
    }

    if (!catData) {
      return empty;
    }
    categoryId = catData.id;
  }

  let query = supabase
    .from("public_products")
    .select(PUBLIC_PRODUCT_COLUMNS)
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

  const searchTerm = params.q ? sanitizeSearchTerm(params.q) : "";
  if (searchTerm) {
    const prefixTokens = searchTerm
      .toLowerCase()
      .split(/\s+/)
      .map((token) => token.replace(/[^a-z0-9]/g, ""))
      .filter((token) => token.length >= 2)
      .slice(0, 6);

    const orClauses = [
      `name.ilike.%${searchTerm}%`,
      `brand.ilike.%${searchTerm}%`,
      `sku.ilike.%${searchTerm}%`,
      `short_description.ilike.%${searchTerm}%`,
      `description.ilike.%${searchTerm}%`,
      `search_vector.wfts.${searchTerm}`,
      `tags.cs.{${searchTerm}}`,
    ];

    if (prefixTokens.length > 0) {
      const prefixTsQuery = prefixTokens.map((token) => `${token}:*`).join(" & ");
      orClauses.push(`search_vector.fts.${prefixTsQuery}`);
    }

    query = query.or(orClauses.join(","));
  }

  const sort = params.sort ?? "recommended";
  if (sort === "newest") {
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

  const hasVariantLevelFilter = Boolean(
    params.inStock ||
      params.size?.trim() ||
      params.color?.trim() ||
      (typeof params.minPrice === "number" && Number.isFinite(params.minPrice)) ||
      (typeof params.maxPrice === "number" && Number.isFinite(params.maxPrice))
  );
  const needsInMemorySort = sort === "price_asc" || sort === "price_desc";

  // Fast SQL-paginated path when no variant-level filter or variant-price sort is active:
  // hydrates ONLY the current page's products instead of scanning & hydrating the whole catalog.
  if (!hasVariantLevelFilter && !needsInMemorySort && !searchTerm) {
    let pagedQuery = supabase
      .from("public_products")
      .select(PUBLIC_PRODUCT_COLUMNS, { count: "exact" })
      .eq("product_status", "published");

    if (categoryId) {
      pagedQuery = pagedQuery.eq("category_id", categoryId);
    }
    if (params.featured) {
      pagedQuery = pagedQuery.eq("is_featured", true);
    }
    if (params.bestseller) {
      pagedQuery = pagedQuery.eq("is_bestseller", true);
    }

    if (sort === "newest") {
      pagedQuery = pagedQuery.order("created_at", { ascending: false });
    } else if (sort === "popularity") {
      pagedQuery = pagedQuery
        .order("is_bestseller", { ascending: false })
        .order("is_featured", { ascending: false })
        .order("created_at", { ascending: false });
    } else {
      pagedQuery = pagedQuery
        .order("is_featured", { ascending: false })
        .order("is_bestseller", { ascending: false })
        .order("created_at", { ascending: false });
    }

    const startIdx = (page - 1) * pageSize;
    const endIdx = startIdx + pageSize - 1;

    // Fetch facet product IDs lightly alongside the paginated page
    let facetIdsQuery = supabase
      .from("public_products")
      .select("id")
      .eq("product_status", "published");
    if (categoryId) {
      facetIdsQuery = facetIdsQuery.eq("category_id", categoryId);
    }
    if (params.featured) {
      facetIdsQuery = facetIdsQuery.eq("is_featured", true);
    }
    if (params.bestseller) {
      facetIdsQuery = facetIdsQuery.eq("is_bestseller", true);
    }

    const [pagedRes, facetIdsRes] = await Promise.all([
      pagedQuery.range(startIdx, endIdx),
      facetIdsQuery.limit(500),
    ]);

    if (pagedRes.error) {
      throw new Error(pagedRes.error.message || "Failed to load published products.");
    }

    const total = pagedRes.count ?? (pagedRes.data?.length ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);

    let pageRows = (pagedRes.data ?? []) as PublicProductRow[];
    if (safePage !== page && total > 0) {
      const safeStart = (safePage - 1) * pageSize;
      const retryRes = await pagedQuery.range(safeStart, safeStart + pageSize - 1);
      if (!retryRes.error && retryRes.data) {
        pageRows = retryRes.data as PublicProductRow[];
      }
    }

    const facetProductIds = (facetIdsRes.data ?? []).map((row) => row.id);
    const [hydratedPage, facetVariantsRes] = await Promise.all([
      hydrateProducts(supabase, pageRows),
      facetProductIds.length > 0
        ? supabase
            .from("product_variants")
            .select("attributes")
            .in("product_id", facetProductIds)
        : Promise.resolve({ data: [] as { attributes: Record<string, string> | null }[], error: null }),
    ]);

    const sizeSet = new Set<string>();
    const colorSet = new Set<string>();
    for (const variant of (facetVariantsRes.data ?? []) as {
      attributes: Record<string, string> | null;
    }[]) {
      const size = getVariantSize(variant.attributes);
      if (size) sizeSet.add(size);
      const color = getVariantColor(variant.attributes);
      if (color) colorSet.add(color);
    }

    return {
      products: hydratedPage,
      total,
      page: safePage,
      pageSize,
      totalPages,
      availableSizes: sortAvailableSizes(sizeSet),
      availableColors: Array.from(colorSet).sort((a, b) => a.localeCompare(b)),
    };
  }

  const { data: rawProducts, error } = await query.limit(500);
  if (error) {
    throw new Error(error.message || "Failed to load published products.");
  }
  if (!rawProducts) return empty;

  const hydrated = await hydrateProducts(supabase, rawProducts as PublicProductRow[]);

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
  const hasMinPrice = typeof params.minPrice === "number" && Number.isFinite(params.minPrice);
  const hasMaxPrice = typeof params.maxPrice === "number" && Number.isFinite(params.maxPrice);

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

    if (hasMinPrice || hasMaxPrice) {
      const min = hasMinPrice ? (params.minPrice as number) : -Infinity;
      const max = hasMaxPrice ? (params.maxPrice as number) : Infinity;

      if (product.variants.length === 0) {
        const basePrice = getEffectiveVariantPrice(product).sellingPrice;
        if (basePrice < min || basePrice > max) return false;
      } else {
        const matchingVariants = product.variants.filter((v) => {
          if (sizeFilter && getVariantSize(v.attributes)?.toLowerCase() !== sizeFilter) {
            return false;
          }
          if (colorFilter && getVariantColor(v.attributes)?.toLowerCase() !== colorFilter) {
            return false;
          }
          return true;
        });
        const pricePool =
          matchingVariants.some((v) => v.is_available)
            ? matchingVariants.filter((v) => v.is_available)
            : matchingVariants;

        const matchesPrice = pricePool.some((v) => {
          const { sellingPrice } = getEffectiveVariantPrice(product, v);
          return sellingPrice >= min && sellingPrice <= max;
        });
        if (!matchesPrice) return false;
      }
    }

    return true;
  });

  if (sort === "price_asc" || sort === "price_desc") {
    const priceRanges = new Map<string, { minPrice: number; maxPrice: number }>();
    for (const product of filtered) {
      priceRanges.set(product.id, getEffectiveProductPrices(product));
    }

    filtered.sort((a, b) => {
      const rangeA = priceRanges.get(a.id) ?? {
        minPrice: a.selling_price,
        maxPrice: a.selling_price,
      };
      const rangeB = priceRanges.get(b.id) ?? {
        minPrice: b.selling_price,
        maxPrice: b.selling_price,
      };

      if (sort === "price_asc") {
        if (rangeA.minPrice !== rangeB.minPrice) {
          return rangeA.minPrice - rangeB.minPrice;
        }
        if (rangeA.maxPrice !== rangeB.maxPrice) {
          return rangeA.maxPrice - rangeB.maxPrice;
        }
      } else {
        if (rangeA.minPrice !== rangeB.minPrice) {
          return rangeB.minPrice - rangeA.minPrice;
        }
        if (rangeA.maxPrice !== rangeB.maxPrice) {
          return rangeB.maxPrice - rangeA.maxPrice;
        }
      }

      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paginated = filtered.slice(startIdx, startIdx + pageSize);

  const availableSizes = sortAvailableSizes(sizeSet);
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
}

const getPublishedProductsByKey = cache(
  async (canonicalKey: string): Promise<CatalogResult> => {
    const cachedFn = unstable_cache(
      async (key: string) => {
        const parsed = JSON.parse(key) as NormalizedCatalogParams;
        return fetchPublishedProductsUncached(parsed);
      },
      ["storefront:published-products", canonicalKey],
      {
        revalidate: CATALOG_REVALIDATE_SECONDS,
        tags: ["products", "categories"],
      }
    );
    return cachedFn(canonicalKey);
  }
);

export async function getPublishedProducts(
  params: CatalogQueryParams = {}
): Promise<CatalogResult> {
  const { normalized, canonicalKey } = normalizeCatalogParams(params);
  const empty: CatalogResult = {
    products: [],
    total: 0,
    page: normalized.page,
    pageSize: normalized.pageSize,
    totalPages: 1,
    availableSizes: [],
    availableColors: [],
  };

  if (!isSupabaseConfigured()) return empty;

  try {
    return await getPublishedProductsByKey(canonicalKey);
  } catch {
    return empty;
  }
}

async function fetchProductBySlugUncached(slug: string): Promise<StorefrontProduct | null> {
  const supabase = getPublicSupabaseClient();
  if (!supabase || !slug) return null;

  const { data, error } = await supabase
    .from("public_products")
    .select(PUBLIC_PRODUCT_COLUMNS)
    .eq("slug", slug)
    .eq("product_status", "published")
    .maybeSingle();

  if (error) {
    throw new Error(error.message || "Failed to load product.");
  }
  if (!data) return null;

  const hydrated = await hydrateProducts(supabase, [data as PublicProductRow]);
  return hydrated[0] ?? null;
}

const getProductBySlugCached = cache(
  async (slug: string): Promise<StorefrontProduct | null> => {
    if (!slug || !isSupabaseConfigured()) return null;

    try {
      const cachedFn = unstable_cache(
        async (targetSlug: string) => fetchProductBySlugUncached(targetSlug),
        ["storefront:product-by-slug", slug],
        {
          revalidate: CATALOG_REVALIDATE_SECONDS,
          tags: ["products", `product:${slug}`],
        }
      );
      return await cachedFn(slug);
    } catch {
      return null;
    }
  }
);

export async function getProductBySlug(slug: string): Promise<StorefrontProduct | null> {
  return getProductBySlugCached(slug.trim());
}

const getProductsBySlugsCached = cache(
  async (sortedSlugsKey: string): Promise<StorefrontProduct[]> => {
    const sortedSlugs = JSON.parse(sortedSlugsKey) as string[];
    const cachedFn = unstable_cache(
      async (slugList: string[]) => {
        const supabase = getPublicSupabaseClient();
        if (!supabase || slugList.length === 0) return [];

        const { data, error } = await supabase
          .from("public_products")
          .select(PUBLIC_PRODUCT_COLUMNS)
          .in("slug", slugList)
          .eq("product_status", "published");

        if (error) {
          throw new Error(error.message || "Failed to load products by slugs.");
        }
        if (!data || data.length === 0) return [];

        return hydrateProducts(supabase, data as PublicProductRow[]);
      },
      ["storefront:products-by-slugs", sortedSlugsKey],
      {
        revalidate: CATALOG_REVALIDATE_SECONDS,
        tags: ["products", ...sortedSlugs.map((s) => `product:${s}`)],
      }
    );
    return cachedFn(sortedSlugs);
  }
);

export async function getProductsBySlugs(slugs: string[]): Promise<StorefrontProduct[]> {
  const cleanSlugs = Array.from(new Set(slugs.map((s) => s.trim()).filter(Boolean))).slice(0, 12);
  if (!isSupabaseConfigured() || cleanSlugs.length === 0) return [];

  try {
    const sortedKey = JSON.stringify([...cleanSlugs].sort((a, b) => a.localeCompare(b)));
    const hydrated = await getProductsBySlugsCached(sortedKey);
    const mapBySlug = new Map(hydrated.map((p) => [p.slug, p]));
    return cleanSlugs
      .map((s) => mapBySlug.get(s))
      .filter((p): p is StorefrontProduct => Boolean(p));
  } catch {
    return [];
  }
}

async function fetchRelatedProductsUncached(
  productId: string,
  categoryId: string,
  limit: number
): Promise<StorefrontProduct[]> {
  const supabase = getPublicSupabaseClient();
  if (!supabase) return [];

  const { data: sameCategory, error: sameCategoryError } = await supabase
    .from("public_products")
    .select(PUBLIC_PRODUCT_COLUMNS)
    .eq("category_id", categoryId)
    .eq("product_status", "published")
    .neq("id", productId)
    .order("is_bestseller", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);

  if (sameCategoryError) {
    throw new Error(sameCategoryError.message || "Failed to load related products.");
  }

  let list = (sameCategory ?? []) as PublicProductRow[];

  if (list.length < limit) {
    const existingIds = [productId, ...list.map((p) => p.id)];
    const { data: fallback, error: fallbackError } = await supabase
      .from("public_products")
      .select(PUBLIC_PRODUCT_COLUMNS)
      .eq("product_status", "published")
      .not("id", "in", `(${existingIds.join(",")})`)
      .order("is_featured", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(limit - list.length);

    if (fallbackError) {
      throw new Error(fallbackError.message || "Failed to load fallback related products.");
    }

    list = [...list, ...((fallback ?? []) as PublicProductRow[])];
  }

  return hydrateProducts(supabase, list);
}

const getRelatedProductsCached = cache(
  async (
    productId: string,
    categoryId: string,
    limit: number
  ): Promise<StorefrontProduct[]> => {
    if (!productId || !isSupabaseConfigured()) return [];

    try {
      const cachedFn = unstable_cache(
        async (targetProductId: string, targetCategoryId: string, targetLimit: number) =>
          fetchRelatedProductsUncached(targetProductId, targetCategoryId, targetLimit),
        ["storefront:related-products", productId, categoryId, String(limit)],
        {
          revalidate: CATALOG_REVALIDATE_SECONDS,
          tags: ["products"],
        }
      );
      return await cachedFn(productId, categoryId, limit);
    } catch {
      return [];
    }
  }
);

export async function getRelatedProducts(
  productId: string,
  categoryId: string,
  limit = 4
): Promise<StorefrontProduct[]> {
  const safeLimit = Math.min(24, Math.max(1, Math.floor(limit)));
  return getRelatedProductsCached(productId, categoryId, safeLimit);
}

const getCachedHomepageSections = unstable_cache(
  async (): Promise<{
    listedProducts: StorefrontProduct[];
    totalProducts: number;
    newArrivals: StorefrontProduct[];
    bestsellers: StorefrontProduct[];
    featured: StorefrontProduct[];
  }> => {
    const supabase = getPublicSupabaseClient();
    if (!supabase) {
      return {
        listedProducts: [],
        totalProducts: 0,
        newArrivals: [],
        bestsellers: [],
        featured: [],
      };
    }

    const [listedRes, bestsellersRes, featuredRes] = await Promise.all([
      supabase
        .from("public_products")
        .select(PUBLIC_PRODUCT_COLUMNS, { count: "exact" })
        .eq("product_status", "published")
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("public_products")
        .select(PUBLIC_PRODUCT_COLUMNS)
        .eq("product_status", "published")
        .eq("is_bestseller", true)
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("public_products")
        .select(PUBLIC_PRODUCT_COLUMNS)
        .eq("product_status", "published")
        .eq("is_featured", true)
        .order("created_at", { ascending: false })
        .limit(5),
    ]);

    if (listedRes.error) {
      throw new Error(listedRes.error.message || "Failed to load listed products.");
    }
    if (bestsellersRes.error) {
      throw new Error(bestsellersRes.error.message || "Failed to load bestsellers.");
    }
    if (featuredRes.error) {
      throw new Error(featuredRes.error.message || "Failed to load featured products.");
    }

    const listedRaw = (listedRes.data ?? []) as PublicProductRow[];
    const bestsellersRaw = (bestsellersRes.data ?? []) as PublicProductRow[];
    const featuredRaw = (featuredRes.data ?? []) as PublicProductRow[];

    // Deduplicate before hydrating so we run only ONE batch of variant/image/category queries
    const uniqueMap = new Map<string, PublicProductRow>();
    for (const p of [...listedRaw, ...bestsellersRaw, ...featuredRaw]) {
      uniqueMap.set(p.id, p);
    }

    const hydratedAll = await hydrateProducts(supabase, Array.from(uniqueMap.values()));
    const hydratedMap = new Map(hydratedAll.map((p) => [p.id, p]));

    const pick = (rows: PublicProductRow[]) =>
      rows
        .map((r) => hydratedMap.get(r.id))
        .filter((p): p is StorefrontProduct => Boolean(p));

    const listedProducts = pick(listedRaw);

    return {
      listedProducts,
      totalProducts: listedRes.count ?? listedProducts.length,
      newArrivals: listedProducts.slice(0, 8),
      bestsellers: pick(bestsellersRaw),
      featured: pick(featuredRaw),
    };
  },
  ["storefront:homepage-sections"],
  {
    revalidate: CATALOG_REVALIDATE_SECONDS,
    tags: ["store-settings", "categories", "products"],
  }
);

export const getHomepageData = cache(
  async (): Promise<{
    settings: StoreSettings;
    categories: CategoryWithCount[];
    listedProducts: StorefrontProduct[];
    totalProducts: number;
    newArrivals: StorefrontProduct[];
    bestsellers: StorefrontProduct[];
    featured: StorefrontProduct[];
    isConfigured: boolean;
  }> => {
    if (!isSupabaseConfigured()) {
      return {
        settings: DEFAULT_STORE_SETTINGS,
        categories: [],
        listedProducts: [],
        totalProducts: 0,
        newArrivals: [],
        bestsellers: [],
        featured: [],
        isConfigured: false,
      };
    }

    const [settings, categories, sections] = await Promise.all([
      getStoreSettings(),
      getActiveCategories(),
      getCachedHomepageSections().catch(() => ({
        listedProducts: [] as StorefrontProduct[],
        totalProducts: 0,
        newArrivals: [] as StorefrontProduct[],
        bestsellers: [] as StorefrontProduct[],
        featured: [] as StorefrontProduct[],
      })),
    ]);

    return {
      settings,
      categories,
      listedProducts: sections.listedProducts,
      totalProducts: sections.totalProducts,
      newArrivals: sections.newArrivals,
      bestsellers: sections.bestsellers,
      featured: sections.featured,
      isConfigured: true,
    };
  }
);

// -----------------------------------------------------------------------------
// Private / User-Specific Queries (NEVER cached with unstable_cache)
// -----------------------------------------------------------------------------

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
  const [productsRes, imagesRes] = await Promise.all([
    supabase
      .from("public_products")
      .select(PUBLIC_PRODUCT_COLUMNS)
      .in("id", productIds)
      .eq("product_status", "published"),
    supabase
      .from("product_images")
      .select("*")
      .in("product_id", productIds)
      .order("display_order", { ascending: true }),
  ]);

  const products = ((productsRes.data ?? []) as PublicProductRow[]).map(normalizePublicProduct);
  const productById = new Map(products.map((p) => [p.id, p]));
  const variantById = new Map(variants.map((v) => [v.id, v]));
  const imagesByProductId = new Map<string, ProductImage[]>();
  for (const img of (imagesRes.data ?? []) as ProductImage[]) {
    const list = imagesByProductId.get(img.product_id) ?? [];
    list.push(img);
    imagesByProductId.set(img.product_id, list);
  }

  const hydrated: HydratedCartItem[] = [];
  for (const entry of entries) {
    const variant = variantById.get(entry.variant_id);
    if (!variant) continue;
    const product = productById.get(variant.product_id);
    if (!product) continue;

    const { sellingPrice, originalPrice } = getEffectiveVariantPrice(product, variant);
    const productImages = imagesByProductId.get(product.id) ?? [];
    const variantColor = getVariantColorValue(variant.attributes);
    const variantImage = resolveImageForColor(
      productImages,
      variantColor,
      product.main_image_url
    );

    hydrated.push({
      id: entry.id ?? `guest-${variant.id}`,
      variant_id: variant.id,
      product_id: product.id,
      quantity: entry.quantity,
      product_name: product.name,
      product_slug: product.slug,
      brand: product.brand,
      image_url: variantImage,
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

    const hydrated = await hydrateVariantsForCart(supabase, items);

    // Auto-prune any unpublished/archived/orphaned cart items so checkout is never wedged
    const validVariantIds = new Set(hydrated.map((h) => h.variant_id));
    const staleCartItemIds = items
      .filter((item) => !validVariantIds.has(item.variant_id))
      .map((item) => item.id);

    if (staleCartItemIds.length > 0) {
      await supabase
        .from("cart_items")
        .delete()
        .eq("cart_id", cart.id)
        .in("id", staleCartItemIds);
    }

    return hydrated;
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
      .select(PUBLIC_PRODUCT_COLUMNS)
      .in("id", ids)
      .eq("product_status", "published");

    if (!rawProducts || rawProducts.length === 0) return [];

    const hydrated = await hydrateProducts(supabase, rawProducts as PublicProductRow[]);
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

const getCachedPublishedProductSlugs = unstable_cache(
  async (): Promise<{ slug: string; updated_at: string }[]> => {
    const supabase = getPublicSupabaseClient();
    if (!supabase) return [];

    const { data, error } = await supabase
      .from("public_products")
      .select("slug, updated_at")
      .eq("product_status", "published");

    if (error) {
      throw new Error(error.message || "Failed to load published product slugs.");
    }

    return (data ?? []) as { slug: string; updated_at: string }[];
  },
  ["storefront:published-product-slugs"],
  {
    revalidate: CATALOG_REVALIDATE_SECONDS,
    tags: ["products"],
  }
);

export const getPublishedProductSlugs = cache(
  async (): Promise<{ slug: string; updated_at: string }[]> => {
    if (!isSupabaseConfigured()) return [];

    try {
      return await getCachedPublishedProductSlugs();
    } catch {
      return [];
    }
  }
);
