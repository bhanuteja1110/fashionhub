import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import {
  getProductStockStatus,
  getStoreUrl,
} from "@spread/shared";
import { ProductCardSkeleton } from "@spread/ui";
import { ProductCard } from "@/components/product-card";
import { ProductDetailClient } from "@/components/product-detail-client";
import {
  RecentlyViewedSection,
  RecentlyViewedTracker,
} from "@/components/recently-viewed";
import { getProductDisplayPrice } from "@/lib/product-pricing";
import {
  getProductBySlug,
  getRelatedProducts,
  getStoreSettings,
} from "@/lib/storefront-data";

export const revalidate = 60;

async function RelatedProductsSection({
  productId,
  categoryId,
  currency,
}: {
  productId: string;
  categoryId: string;
  currency: string;
}) {
  const relatedProducts = await getRelatedProducts(productId, categoryId, 5);
  if (relatedProducts.length === 0) return null;

  return (
    <section className="mt-16 border-t border-border-subtle pt-12">
      <div className="mb-7 border-b border-border-subtle pb-4">
        <div className="inline-flex items-center gap-2.5">
          <span className="h-[2px] w-6 bg-accent" aria-hidden="true" />
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-accent">
            Curated Matches
          </p>
        </div>
        <h2 className="mt-1.5 font-editorial spread-balance text-2xl font-bold uppercase tracking-[0.02em] text-ink-primary sm:text-3xl">
          You May Also Like
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Similar pieces curated from the Famous Fashion Hub catalogue.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
        {relatedProducts.map((item) => (
          <ProductCard key={item.id} product={item} currency={currency} />
        ))}
      </div>
    </section>
  );
}

function RelatedProductsFallback() {
  return (
    <section className="mt-16 border-t border-border-subtle pt-12">
      <div className="mb-6 space-y-2">
        <div className="h-7 w-48 animate-pulse rounded-md bg-bg-secondary" />
        <div className="h-4 w-72 animate-pulse rounded-md bg-bg-secondary" />
      </div>
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <ProductCardSkeleton key={i} />
        ))}
      </div>
    </section>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) {
    return { title: "Product Not Found" };
  }

  const title = product.seo_title || product.name;
  const description =
    product.seo_description ||
    product.short_description ||
    product.description.slice(0, 160);
  const image = product.main_image_url || product.images[0]?.image_url;

  return {
    title,
    description,
    alternates: {
      canonical: `/product/${product.slug}`,
    },
    openGraph: {
      type: "website",
      title,
      description,
      url: `${getStoreUrl()}/product/${product.slug}`,
      images: image ? [{ url: image, alt: product.name }] : undefined,
    },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [product, settings] = await Promise.all([
    getProductBySlug(slug),
    getStoreSettings(),
  ]);

  if (!product) {
    notFound();
  }

  const stockStatus = getProductStockStatus(product, product.variants);
  const storeUrl = getStoreUrl();
  const { sellingPrice } = getProductDisplayPrice(product);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    sku: product.sku,
    description: product.short_description || product.description,
    image: [
      ...(product.main_image_url ? [product.main_image_url] : []),
      ...product.images.map((i) => i.image_url),
    ].filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i),
    brand: product.brand
      ? { "@type": "Brand", name: product.brand }
      : { "@type": "Brand", name: settings.store_name || "Famous Fashion Hub" },
    offers: {
      "@type": "Offer",
      url: `${storeUrl}/product/${product.slug}`,
      priceCurrency: settings.currency || "INR",
      price: sellingPrice,
      availability:
        stockStatus === "out_of_stock"
          ? "https://schema.org/OutOfStock"
          : "https://schema.org/InStock",
    },
  };

  const safeJsonLd = JSON.stringify(jsonLd).replace(/</g, "\\u003c");

  return (
    <div className="bg-bg-primary pb-24 lg:pb-0">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd }}
      />

      <RecentlyViewedTracker slug={product.slug} />

      <div className="spread-container py-6 sm:py-8 lg:py-12">
        {/* Crisp Breadcrumb: Home / Category / Product */}
        <nav
          aria-label="Breadcrumb"
          className="mb-6 flex items-center gap-1.5 overflow-x-auto whitespace-nowrap text-xs text-ink-secondary spread-scrollbar-none"
        >
          <Link href="/" className="shrink-0 transition-colors hover:text-ink-primary">
            Home
          </Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
          {product.category ? (
            <Link
              href={`/category/${product.category.slug}`}
              className="shrink-0 transition-colors hover:text-ink-primary"
            >
              {product.category.name}
            </Link>
          ) : (
            <Link href="/shop" className="shrink-0 transition-colors hover:text-ink-primary">
              Shop
            </Link>
          )}
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
          <span
            aria-current="page"
            className="truncate font-medium text-ink-primary"
          >
            {product.name}
          </span>
        </nav>

        <ProductDetailClient product={product} settings={settings} />

        {/* Related Products (streamed via Suspense so primary PDP paints immediately) */}
        <Suspense fallback={<RelatedProductsFallback />}>
          <RelatedProductsSection
            productId={product.id}
            categoryId={product.category_id}
            currency={settings.currency || "INR"}
          />
        </Suspense>
      </div>

      {/* Recently Viewed excluding current item */}
      <div className="border-t border-border-subtle">
        <RecentlyViewedSection excludeSlug={product.slug} />
      </div>
    </div>
  );
}
