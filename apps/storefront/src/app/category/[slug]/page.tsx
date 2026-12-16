import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { getStoreUrl } from "@spread/shared";
import { ProductCardSkeleton } from "@spread/ui";
import { CatalogView } from "@/components/catalog-view";
import { StoreImage } from "@/components/store-image";
import {
  getActiveCategories,
  getCategoryBySlug,
  getPublishedProducts,
  getStoreSettings,
} from "@/lib/storefront-data";
import type { CatalogQueryParams, CatalogSortOption } from "@/lib/types";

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

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const category = await getCategoryBySlug(slug);
  if (!category) {
    return { title: "Category Not Found" };
  }

  return {
    title: category.name,
    description:
      category.description ||
      `Explore ${category.name} products available now at Famous Fashion Hub.`,
    alternates: {
      canonical: `/category/${category.slug}`,
    },
    openGraph: {
      title: category.name,
      description:
        category.description || `Explore ${category.name} products at Famous Fashion Hub.`,
      url: `${getStoreUrl()}/category/${category.slug}`,
      images: category.banner_url || category.image_url ? [category.banner_url || category.image_url || ""] : undefined,
    },
  };
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const pickStr = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v;
  };

  const category = await getCategoryBySlug(slug);
  if (!category) {
    notFound();
  }

  const rawSort = pickStr("sort") as CatalogSortOption | undefined;
  const sort: CatalogSortOption =
    rawSort && VALID_SORTS.has(rawSort) ? rawSort : "recommended";

  const filters: CatalogQueryParams = {
    q: pickStr("q")?.trim() || undefined,
    category: category.slug,
    minPrice: parseOptionalNumber(pickStr("minPrice")),
    maxPrice: parseOptionalNumber(pickStr("maxPrice")),
    inStock: pickStr("inStock") === "true" || undefined,
    size: pickStr("size")?.trim() || undefined,
    color: pickStr("color")?.trim() || undefined,
    sort,
    page: Math.max(1, Number.parseInt(pickStr("page") ?? "1", 10) || 1),
    pageSize: 12,
  };

  const [settings, categories, result] = await Promise.all([
    getStoreSettings(),
    getActiveCategories(),
    getPublishedProducts(filters),
  ]);

  return (
    <div>
      {/* Category Header / Banner */}
      <section className="border-b border-border-subtle bg-bg-secondary">
        <div className="spread-container py-8 lg:py-12">
          <nav
            aria-label="Breadcrumb"
            className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-ink-secondary"
          >
            <Link href="/" className="hover:text-ink-primary">
              Home
            </Link>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <Link href="/shop" className="hover:text-ink-primary">
              Shop
            </Link>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate font-medium text-ink-primary">{category.name}</span>
          </nav>

          <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-7">
              <div className="inline-flex items-center gap-2.5">
                <span className="h-[2px] w-6 bg-accent" aria-hidden="true" />
                <p className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-accent">
                  Collection
                </p>
              </div>
              <h1 className="font-editorial spread-balance text-4xl font-bold uppercase tracking-[0.02em] text-ink-primary sm:text-5xl">
                {category.name}
              </h1>
              {category.description ? (
                <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary sm:text-base">
                  {category.description}
                </p>
              ) : null}
            </div>

            {category.banner_url || category.image_url ? (
              <div className="lg:col-span-5">
                <div className="relative aspect-[16/7] w-full overflow-hidden rounded-lg border border-border-subtle bg-bg-primary">
                  <StoreImage
                    src={category.banner_url || category.image_url}
                    alt={category.name}
                    fill
                    priority
                    objectPosition="top"
                    sizes="(max-width: 1024px) 100vw, 40vw"
                  />
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <div className="spread-container py-10 lg:py-12">
        <Suspense
          fallback={
            <div className="grid grid-cols-2 gap-6 md:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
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
            lockedCategorySlug={category.slug}
          />
        </Suspense>
      </div>
    </div>
  );
}
