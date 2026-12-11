import { Suspense } from "react";
import type { Metadata } from "next";
import { ProductCardSkeleton } from "@spread/ui";
import { CatalogView } from "@/components/catalog-view";
import {
  getActiveCategories,
  getPublishedProducts,
  getStoreSettings,
} from "@/lib/storefront-data";
import type { CatalogQueryParams, CatalogSortOption } from "@/lib/types";

export const metadata: Metadata = {
  title: "Shop All",
  description:
    "Browse the full Famous Fashion Hub collection with live stock availability, filters, and search.",
};

const VALID_SORTS = new Set<CatalogSortOption>([
  "recommended",
  "newest",
  "price_asc",
  "price_desc",
  "popularity",
]);

function parseOptionalNumber(raw: string | undefined): number | undefined {
  if (!raw || !raw.trim()) return undefined;
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? num : undefined;
}

export default async function ShopPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const pickStr = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v;
  };

  const rawSort = pickStr("sort") as CatalogSortOption | undefined;
  const sort: CatalogSortOption =
    rawSort && VALID_SORTS.has(rawSort) ? rawSort : "recommended";

  const filters: CatalogQueryParams = {
    q: pickStr("q")?.trim() || undefined,
    category: pickStr("category")?.trim() || undefined,
    minPrice: parseOptionalNumber(pickStr("minPrice")),
    maxPrice: parseOptionalNumber(pickStr("maxPrice")),
    inStock: pickStr("inStock") === "true" || undefined,
    size: pickStr("size")?.trim() || undefined,
    color: pickStr("color")?.trim() || undefined,
    featured: pickStr("featured") === "true" || undefined,
    bestseller: pickStr("bestseller") === "true" || undefined,
    sort,
    page: Math.max(1, Number.parseInt(pickStr("page") ?? "1", 10) || 1),
    pageSize: 12,
  };

  const [settings, categories, result] = await Promise.all([
    getStoreSettings(),
    getActiveCategories(),
    getPublishedProducts(filters),
  ]);

  const heading = filters.q
    ? `Search results for "${filters.q}"`
    : filters.bestseller
      ? "Bestsellers"
      : filters.featured
        ? "Featured Collection"
        : "Shop All";

  return (
    <div className="spread-container py-10 lg:py-12">
      <div className="mb-8 border-b border-border-subtle pb-6">
        <h1 className="font-display spread-balance text-3xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-[34px]">
          {heading}
        </h1>
        <p className="mt-1.5 text-sm text-ink-secondary">
          Real-time inventory and curated releases across every Famous Fashion Hub category.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="grid grid-cols-2 gap-6 md:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <ProductCardSkeleton key={i} />
            ))}
          </div>
        }
      >
        <CatalogView
          result={result}
          categories={categories}
          currency={settings.currency || "INR"}
          activeFilters={filters}
        />
      </Suspense>
    </div>
  );
}
