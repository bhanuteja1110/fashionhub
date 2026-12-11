import Link from "next/link";
import {
  ArrowRight,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { formatCurrency } from "@spread/shared";
import { buttonVariants, cn, EmptyState } from "@spread/ui";
import { NewsletterForm } from "@/components/newsletter-form";
import { ProductCard } from "@/components/product-card";
import { RecentlyViewedSection } from "@/components/recently-viewed";
import { StoreImage } from "@/components/store-image";
import { getProductDisplayPrice } from "@/lib/product-pricing";
import { getHomepageData, sanitizeHref } from "@/lib/storefront-data";
import type { CategoryWithCount, StorefrontProduct } from "@/lib/types";

export const revalidate = 60;

function getPrimaryProductImage(product: StorefrontProduct): string | null {
  return (
    product.main_image_url ||
    product.images.find((i) => i.is_primary)?.image_url ||
    product.images[0]?.image_url ||
    null
  );
}

function getProductGridClass(count: number): string {
  if (count <= 1) {
    return "grid grid-cols-1 gap-5 sm:max-w-sm";
  }
  if (count === 2) {
    return "grid grid-cols-2 gap-4 sm:gap-6 lg:max-w-2xl";
  }
  if (count === 3) {
    return "grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3";
  }
  return "grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4";
}

function getCategoryGridClass(count: number): string {
  if (count <= 2) {
    return "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:max-w-3xl";
  }
  if (count === 3) {
    return "grid grid-cols-2 gap-4 sm:grid-cols-3";
  }
  return "grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4";
}

interface HeroEditorialFeature {
  kind: "product" | "category";
  imageUrl: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  href: string;
}

function pickHeroEditorialFeature(params: {
  featured: StorefrontProduct[];
  bestsellers: StorefrontProduct[];
  newArrivals: StorefrontProduct[];
  categories: CategoryWithCount[];
  currency: string;
}): HeroEditorialFeature | null {
  const { featured, bestsellers, newArrivals, categories, currency } = params;

  const productCandidates: { item: StorefrontProduct; eyebrow: string }[] = [
    ...featured.map((item) => ({ item, eyebrow: "Featured Edit" })),
    ...bestsellers.map((item) => ({ item, eyebrow: "Bestseller" })),
    ...newArrivals.map((item) => ({ item, eyebrow: "New Arrival" })),
  ];

  for (const candidate of productCandidates) {
    const img = getPrimaryProductImage(candidate.item);
    if (img) {
      const { sellingPrice } = getProductDisplayPrice(candidate.item);
      return {
        kind: "product",
        imageUrl: img,
        eyebrow: candidate.eyebrow,
        title: candidate.item.name,
        subtitle: formatCurrency(sellingPrice, currency),
        href: `/product/${candidate.item.slug}`,
      };
    }
  }

  for (const category of categories) {
    const img = category.banner_url || category.image_url;
    if (img) {
      return {
        kind: "category",
        imageUrl: img,
        eyebrow: "Curated Department",
        title: category.name,
        subtitle: `${category.product_count} ${category.product_count === 1 ? "piece" : "pieces"}`,
        href: `/category/${category.slug}`,
      };
    }
  }

  return null;
}

export default async function HomePage() {
  const { settings, categories, newArrivals, bestsellers, featured } =
    await getHomepageData();

  const storeName = settings.store_name || "Famous Fashion Hub";
  const currency = settings.currency || "INR";

  const heroCtaHref = sanitizeHref(settings.hero_cta_href, "/shop");
  const heroSecondaryHref = settings.hero_secondary_href
    ? sanitizeHref(settings.hero_secondary_href, "/shop?sort=newest")
    : null;
  const promoCtaHref = sanitizeHref(settings.promo_banner_cta_href, "/shop");

  const heroFallbackFeature = !settings.hero_image_url
    ? pickHeroEditorialFeature({
        featured,
        bestsellers,
        newArrivals,
        categories,
        currency,
      })
    : null;

  const displayedCategories = categories.slice(0, 8);
  const displayedNewArrivals = newArrivals.slice(0, 4);
  const displayedBestsellers = bestsellers.slice(0, 4);
  const displayedFeatured = featured.slice(0, 4);

  const monogramLetter = storeName.trim().charAt(0).toUpperCase() || "S";

  return (
    <div className="bg-bg-primary">
      {/* 1. Editorial Hero Banner */}
      <section className="border-b border-border-subtle bg-bg-secondary">
        <div className="spread-container py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-14">
            <div className="space-y-6 lg:col-span-6">
              <p className="text-[11.5px] font-semibold uppercase tracking-[0.16em] text-accent">
                {storeName}
              </p>
              <h1 className="font-display spread-balance text-4xl font-semibold leading-[1.06] tracking-[-0.03em] text-ink-primary sm:text-5xl lg:text-[56px]">
                {settings.hero_title || "Everything you love. One place."}
              </h1>
              {settings.hero_description ? (
                <p className="spread-pretty max-w-xl text-base leading-relaxed text-ink-secondary sm:text-[17px]">
                  {settings.hero_description}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href={heroCtaHref}
                  className={buttonVariants({ variant: "primary", size: "lg" })}
                >
                  {settings.hero_cta_label || "Shop Collection"}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                {settings.hero_secondary_label && heroSecondaryHref ? (
                  <Link
                    href={heroSecondaryHref}
                    className={buttonVariants({ variant: "outline", size: "lg" })}
                  >
                    {settings.hero_secondary_label}
                  </Link>
                ) : null}
              </div>
            </div>

            <div className="lg:col-span-6">
              {settings.hero_image_url ? (
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-border-subtle bg-bg-primary shadow-card lg:aspect-[5/4]">
                  <StoreImage
                    src={settings.hero_image_url}
                    alt={settings.hero_title || `${storeName} editorial showcase`}
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    className="object-top"
                  />
                </div>
              ) : heroFallbackFeature ? (
                <Link
                  href={heroFallbackFeature.href}
                  className="group relative block aspect-[4/4] w-full overflow-hidden rounded-xl border border-border-subtle bg-bg-primary shadow-card sm:aspect-[4/3] lg:aspect-[5/4]"
                >
                  <StoreImage
                    src={heroFallbackFeature.imageUrl}
                    alt={heroFallbackFeature.title}
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    className="object-top transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/50 via-black/15 to-transparent"
                    aria-hidden="true"
                  />
                  <div className="absolute inset-x-3.5 bottom-3.5 sm:inset-x-5 sm:bottom-5">
                    <div className="flex items-center justify-between gap-4 rounded-lg border border-border-subtle/80 bg-bg-primary/95 px-4 py-3 shadow-elevated backdrop-blur-md">
                      <div className="min-w-0">
                        <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-secondary">
                          {heroFallbackFeature.eyebrow}
                        </p>
                        <p className="mt-0.5 truncate font-display text-sm font-semibold text-ink-primary sm:text-[15px]">
                          {heroFallbackFeature.title}
                        </p>
                        <p className="spread-tabular mt-0.5 text-xs font-medium text-ink-secondary">
                          {heroFallbackFeature.subtitle}
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-ink-primary transition-colors group-hover:text-accent sm:text-[13px]">
                        Explore
                        <ArrowRight
                          className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                  </div>
                </Link>
              ) : (
                <div className="relative flex aspect-[4/3] w-full flex-col justify-between overflow-hidden rounded-xl border border-[#232730] bg-[#111318] p-7 text-white shadow-card sm:p-10 lg:aspect-[5/4]">
                  <div
                    className="pointer-events-none absolute inset-0 opacity-[0.07]"
                    style={{
                      backgroundImage:
                        "linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)",
                      backgroundSize: "48px 48px",
                    }}
                    aria-hidden="true"
                  />
                  <div className="relative flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF]">
                      Atelier Edition
                    </span>
                    <span className="h-2 w-2 rounded-full bg-white/70" aria-hidden="true" />
                  </div>
                  <div className="relative my-auto py-4 text-center">
                    <span className="font-display text-7xl font-semibold tracking-[-0.06em] text-white/95 sm:text-8xl">
                      {monogramLetter}
                    </span>
                    <p className="mt-3 font-display text-sm font-medium uppercase tracking-[0.26em] text-white/80">
                      {storeName}
                    </p>
                  </div>
                  <div className="relative flex items-center justify-between border-t border-white/10 pt-4 text-xs text-[#D1D5DB]">
                    <span>Curated Essentials</span>
                    <Link
                      href="/shop"
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-medium text-white transition-opacity hover:opacity-80"
                    >
                      Explore Store
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Shop by Category (only shown when active categories exist) */}
      {displayedCategories.length > 0 ? (
        <section className="py-12 lg:py-16">
          <div className="spread-container">
            <div className="mb-7 flex items-end justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-display spread-balance text-xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-2xl">
                  Shop by Category
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  Curated departments across the store.
                </p>
              </div>
              <Link
                href="/shop"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-medium text-accent transition-colors hover:text-accent-hover"
              >
                View all
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className={getCategoryGridClass(displayedCategories.length)}>
              {displayedCategories.map((category) => (
                <Link
                  key={category.id}
                  href={`/category/${category.slug}`}
                  className="spread-hover-lift group flex flex-col overflow-hidden rounded-lg border border-border-subtle bg-bg-primary hover:border-border-strong hover:shadow-card"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-bg-secondary">
                    <StoreImage
                      src={category.image_url || category.banner_url}
                      alt={category.name}
                      fill
                      sizes="(max-width: 640px) 50vw, 25vw"
                      className="object-top transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 px-3.5 py-3 sm:px-4 sm:py-3.5">
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-sm font-semibold text-ink-primary transition-colors group-hover:text-accent">
                        {category.name}
                      </h3>
                      <p className="spread-tabular mt-0.5 text-xs text-ink-secondary">
                        {category.product_count}{" "}
                        {category.product_count === 1 ? "item" : "items"}
                      </p>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-ink-secondary transition-transform group-hover:translate-x-0.5 group-hover:text-ink-primary"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* 3. New Arrivals */}
      <section
        className={cn(
          "py-12 lg:py-16",
          displayedCategories.length > 0 && "border-t border-border-subtle"
        )}
      >
        <div className="spread-container">
          <div className="mb-7 flex items-end justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-display spread-balance text-xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-2xl">
                New Arrivals
              </h2>
              <p className="mt-1 text-sm text-ink-secondary">
                Fresh additions to our latest catalogue.
              </p>
            </div>
            <Link
              href="/shop?sort=newest"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-medium text-accent transition-colors hover:text-accent-hover"
            >
              Shop new
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {displayedNewArrivals.length > 0 ? (
            <div className={getProductGridClass(displayedNewArrivals.length)}>
              {displayedNewArrivals.map((product, index) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  currency={currency}
                  priority={index < 2}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              icon={<ShoppingBag className="h-5 w-5" />}
              title="New collections arriving soon"
              description={`We are curating the next drop for ${storeName}. Explore the shop or subscribe below to be notified first.`}
              action={
                <Link
                  href="/shop"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Browse Shop
                </Link>
              }
            />
          )}
        </div>
      </section>

      {/* 4. Best-Selling Products (strictly hidden when empty) */}
      {displayedBestsellers.length > 0 ? (
        <section className="border-t border-border-subtle bg-bg-secondary py-12 lg:py-16">
          <div className="spread-container">
            <div className="mb-7 flex items-end justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-display spread-balance text-xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-2xl">
                  Best-Selling Products
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  Most-loved essentials chosen by {storeName} shoppers.
                </p>
              </div>
              <Link
                href="/shop?bestseller=true"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-medium text-accent transition-colors hover:text-accent-hover"
              >
                View all
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className={getProductGridClass(displayedBestsellers.length)}>
              {displayedBestsellers.map((product) => (
                <ProductCard key={product.id} product={product} currency={currency} />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* 5. Featured Collection (strictly hidden when empty) */}
      {displayedFeatured.length > 0 ? (
        <section className="border-t border-border-subtle bg-bg-primary py-12 lg:py-16">
          <div className="spread-container">
            <div className="mb-7 flex items-end justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-display spread-balance text-xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-2xl">
                  Featured Collection
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  Handpicked signature pieces for every season.
                </p>
              </div>
              <Link
                href="/shop?featured=true"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-medium text-accent transition-colors hover:text-accent-hover"
              >
                Explore all
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className={getProductGridClass(displayedFeatured.length)}>
              {displayedFeatured.map((product) => (
                <ProductCard key={product.id} product={product} currency={currency} />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* 6. Promotional Campaign Section */}
      <section className="border-t border-border-subtle py-12 lg:py-16">
        <div className="spread-container">
          <div className="overflow-hidden rounded-xl border border-[#232730] bg-[#111318] text-white shadow-card">
            <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
              <div className="flex flex-col justify-center space-y-5 p-8 sm:p-10 lg:col-span-7 lg:p-14">
                <p className="text-[11.5px] font-semibold uppercase tracking-[0.16em] text-[#93C5FD]">
                  Seasonal Edit
                </p>
                <h2 className="font-display spread-balance text-2xl font-semibold leading-[1.15] tracking-[-0.03em] text-white sm:text-3xl lg:text-[34px]">
                  {settings.promo_banner_title ||
                    "Designed for daily versatility. Crafted to last."}
                </h2>
                <p className="spread-pretty max-w-lg text-sm leading-relaxed text-[#D1D5DB] sm:text-base">
                  {settings.promo_banner_description ||
                    (settings.free_shipping_threshold > 0
                      ? `Enjoy complimentary shipping on orders above ${formatCurrency(
                          settings.free_shipping_threshold,
                          currency
                        )} across our entire collection.`
                      : "Explore essentials across apparel, accessories, electronics, and home.")}
                </p>
                <div className="pt-1">
                  <Link
                    href={promoCtaHref}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-white px-5 text-sm font-semibold text-[#111318] transition-colors hover:bg-[#F3F4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#111318]"
                  >
                    {settings.promo_banner_cta_label || "Explore the Collection"}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>

              {settings.promo_banner_image_url ? (
                <div className="relative aspect-[16/10] w-full lg:col-span-5 lg:aspect-auto lg:min-h-[320px]">
                  <StoreImage
                    src={settings.promo_banner_image_url}
                    alt={settings.promo_banner_title || `${storeName} campaign`}
                    fill
                    sizes="(max-width: 1024px) 100vw, 42vw"
                    className="object-top"
                  />
                </div>
              ) : (
                <div className="hidden border-l border-white/10 p-10 lg:col-span-5 lg:flex lg:flex-col lg:justify-center lg:gap-4">
                  <div className="rounded-lg border border-white/15 bg-white/[0.04] p-6">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#93C5FD]">
                      Shipping Privilege
                    </p>
                    <p className="mt-2 font-display text-xl font-semibold tracking-[-0.02em] text-white">
                      {settings.free_shipping_threshold > 0
                        ? `Free shipping over ${formatCurrency(settings.free_shipping_threshold, currency)}`
                        : "Transparent flat-rate delivery"}
                    </p>
                    {settings.expected_delivery_text ? (
                      <p className="mt-1.5 text-xs leading-relaxed text-[#D1D5DB]">
                        Estimated delivery: {settings.expected_delivery_text}
                      </p>
                    ) : (
                      <p className="mt-1.5 text-xs leading-relaxed text-[#D1D5DB]">
                        Dispatched directly with live order tracking from checkout to doorstep.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 7. Recently Viewed Products (Client-hydrated from live DB) */}
      <RecentlyViewedSection />

      {/* 8. Newsletter Subscription */}
      <section className="border-t border-border-subtle bg-bg-secondary py-14 lg:py-16">
        <div className="spread-container">
          <div className="flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
            <div className="max-w-lg">
              <h2 className="font-display spread-balance text-xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-2xl">
                Stay in the loop
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                Receive new product releases, restock notifications, and private subscriber offers from{" "}
                {storeName}. No clutter.
              </p>
            </div>
            <NewsletterForm />
          </div>
        </div>
      </section>

      {/* 9. Brand Values Strip (architectural hairline-divided layout) */}
      <section className="border-t border-border-subtle bg-bg-primary py-10 lg:py-12">
        <div className="spread-container">
          <div className="grid grid-cols-1 divide-y divide-border-subtle sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            <div className="flex items-start gap-3.5 py-5 first:pt-2 sm:p-5 lg:py-2 lg:pl-0 lg:pr-6">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-bg-secondary text-ink-primary">
                <Truck className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold text-ink-primary">
                  Reliable Delivery
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  {settings.free_shipping_threshold > 0
                    ? `Free shipping on orders above ${formatCurrency(settings.free_shipping_threshold, currency)}.`
                    : "Carefully packed and dispatched straight to your door."}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 py-5 sm:p-5 lg:px-6 lg:py-2">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-bg-secondary text-ink-primary">
                <ShieldCheck className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold text-ink-primary">
                  Verified Checkout
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  Server-verified pricing, live inventory checks, and trusted payment options.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 py-5 sm:p-5 lg:px-6 lg:py-2">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-bg-secondary text-ink-primary">
                <RefreshCw className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold text-ink-primary">
                  Easy Cancellations
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  Transparent returns and self-service cancellation before fulfillment begins.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 py-5 last:pb-2 sm:p-5 lg:py-2 lg:pl-6 lg:pr-0">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-bg-secondary text-ink-primary">
                <PackageCheck className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold text-ink-primary">
                  Quality Assured
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  Every product is inspected for finish, durability, and everyday comfort.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
