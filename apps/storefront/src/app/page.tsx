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
import { buttonVariants, EmptyState } from "@spread/ui";
import { NewsletterForm } from "@/components/newsletter-form";
import { ProductCard } from "@/components/product-card";
import { RecentlyViewedSection } from "@/components/recently-viewed";
import { StoreImage } from "@/components/store-image";
import { getHomepageData } from "@/lib/storefront-data";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { settings, categories, newArrivals, bestsellers, featured, isConfigured } =
    await getHomepageData();

  const currency = settings.currency || "INR";
  const hasCatalog =
    newArrivals.length > 0 || bestsellers.length > 0 || featured.length > 0;

  return (
    <div className="bg-bg-primary">
      {/* 1. Configurable Editorial Hero Banner */}
      <section className="border-b border-border-subtle bg-bg-secondary">
        <div className="spread-container py-12 lg:py-20">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="space-y-6 lg:col-span-6">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">
                {settings.store_name || "SPREAD"}
              </p>
              <h1 className="text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-ink-primary sm:text-5xl lg:text-[54px]">
                {settings.hero_title || "Everything you love. One place."}
              </h1>
              {settings.hero_description ? (
                <p className="max-w-xl text-base leading-relaxed text-ink-secondary sm:text-lg">
                  {settings.hero_description}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href={settings.hero_cta_href || "/shop"}
                  className={buttonVariants({ variant: "primary", size: "lg" })}
                >
                  {settings.hero_cta_label || "Shop Collection"}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                {settings.hero_secondary_label && settings.hero_secondary_href ? (
                  <Link
                    href={settings.hero_secondary_href}
                    className={buttonVariants({ variant: "outline", size: "lg" })}
                  >
                    {settings.hero_secondary_label}
                  </Link>
                ) : null}
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-border-subtle bg-bg-primary shadow-card">
                {settings.hero_image_url ? (
                  <StoreImage
                    src={settings.hero_image_url}
                    alt={settings.hero_title || "SPREAD editorial showcase"}
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 50vw"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-bg-primary p-8 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-border-subtle bg-bg-secondary text-ink-primary">
                      <ShoppingBag className="h-6 w-6 stroke-[1.5]" aria-hidden="true" />
                    </div>
                    <p className="mt-4 text-sm font-semibold text-ink-primary">
                      {settings.store_name || "SPREAD"}
                    </p>
                    <p className="mt-1 max-w-xs text-xs leading-relaxed text-ink-secondary">
                      Configure a hero campaign image anytime from your SPREAD Owner Console settings.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Featured Categories with live counts */}
      <section className="py-12 lg:py-16">
        <div className="spread-container">
          <div className="mb-7 flex items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold tracking-[-0.02em] text-ink-primary sm:text-2xl">
                Shop by Category
              </h2>
              <p className="mt-1 text-sm text-ink-secondary">
                Curated departments across the store.
              </p>
            </div>
            <Link
              href="/shop"
              className="inline-flex items-center gap-1 text-sm font-medium text-accent transition-colors hover:text-accent-hover"
            >
              View all
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {categories.length > 0 ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {categories.slice(0, 8).map((category) => (
                <Link
                  key={category.id}
                  href={`/category/${category.slug}`}
                  className="group flex flex-col overflow-hidden rounded-lg border border-border-subtle bg-bg-primary transition-all duration-150 hover:border-[#D5D9E2] hover:shadow-card"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-bg-secondary">
                    <StoreImage
                      src={category.image_url || category.banner_url}
                      alt={category.name}
                      fill
                      sizes="(max-width: 640px) 50vw, 25vw"
                      className="transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 px-4 py-3.5">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-ink-primary group-hover:text-accent">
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
          ) : (
            <EmptyState
              compact
              icon={<ShoppingBag className="h-5 w-5" />}
              title={isConfigured ? "No active categories yet" : "Categories ready once connected"}
              description={
                isConfigured
                  ? "Publish categories in the SPREAD Owner Console and they will appear here automatically."
                  : "Connect Supabase to display live categories and product counts."
              }
            />
          )}
        </div>
      </section>

      {/* 3. New Arrivals */}
      <section className="border-t border-border-subtle py-12 lg:py-16">
        <div className="spread-container">
          <div className="mb-7 flex items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold tracking-[-0.02em] text-ink-primary sm:text-2xl">
                New Arrivals
              </h2>
              <p className="mt-1 text-sm text-ink-secondary">
                Fresh additions to our latest catalogue.
              </p>
            </div>
            <Link
              href="/shop?sort=newest"
              className="inline-flex items-center gap-1 text-sm font-medium text-accent transition-colors hover:text-accent-hover"
            >
              Shop new
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {newArrivals.length > 0 ? (
            <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
              {newArrivals.slice(0, 4).map((product, index) => (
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
              title={isConfigured ? "No products published yet" : "Live catalogue ready"}
              description={
                isConfigured
                  ? "Published products from the SPREAD Owner Console will appear here in real time."
                  : "Configure your Supabase environment variables to load live products."
              }
              action={
                <Link
                  href="/shop"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Visit Shop
                </Link>
              }
            />
          )}
        </div>
      </section>

      {/* 4. Best-Selling Products */}
      {(bestsellers.length > 0 || hasCatalog) ? (
        <section className="border-t border-border-subtle bg-bg-secondary py-12 lg:py-16">
          <div className="spread-container">
            <div className="mb-7 flex items-end justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold tracking-[-0.02em] text-ink-primary sm:text-2xl">
                  Best-Selling Products
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  Most-loved essentials chosen by SPREAD shoppers.
                </p>
              </div>
              <Link
                href="/shop?bestseller=true"
                className="inline-flex items-center gap-1 text-sm font-medium text-accent transition-colors hover:text-accent-hover"
              >
                View bestsellers
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            {bestsellers.length > 0 ? (
              <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
                {bestsellers.slice(0, 4).map((product) => (
                  <ProductCard key={product.id} product={product} currency={currency} />
                ))}
              </div>
            ) : (
              <EmptyState
                compact
                title="No bestsellers flagged yet"
                description="Mark top products as bestsellers in the Owner Console to feature them here."
              />
            )}
          </div>
        </section>
      ) : null}

      {/* 5. Featured Collection */}
      {(featured.length > 0 || hasCatalog) ? (
        <section className="border-t border-border-subtle py-12 lg:py-16">
          <div className="spread-container">
            <div className="mb-7 flex items-end justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold tracking-[-0.02em] text-ink-primary sm:text-2xl">
                  Featured Collection
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  Handpicked signature pieces for every season.
                </p>
              </div>
              <Link
                href="/shop?featured=true"
                className="inline-flex items-center gap-1 text-sm font-medium text-accent transition-colors hover:text-accent-hover"
              >
                Explore featured
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            {featured.length > 0 ? (
              <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
                {featured.slice(0, 4).map((product) => (
                  <ProductCard key={product.id} product={product} currency={currency} />
                ))}
              </div>
            ) : (
              <EmptyState
                compact
                title="No featured products selected yet"
                description="Mark items as featured in the Owner Console to showcase them here."
              />
            )}
          </div>
        </section>
      ) : null}

      {/* 6. Promotional Campaign Section */}
      <section className="border-t border-border-subtle py-12 lg:py-16">
        <div className="spread-container">
          <div className="overflow-hidden rounded-xl border border-border-subtle bg-[#111318] text-white">
            <div className="grid grid-cols-1 items-center lg:grid-cols-12">
              <div className="space-y-4 p-8 sm:p-10 lg:col-span-7 lg:p-14">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#93C5FD]">
                  Seasonal Edit
                </p>
                <h2 className="text-2xl font-semibold tracking-[-0.02em] sm:text-3xl">
                  {settings.promo_banner_title ||
                    "Designed for daily versatility. Crafted to last."}
                </h2>
                <p className="max-w-lg text-sm leading-relaxed text-[#C7CCD6] sm:text-base">
                  {settings.promo_banner_description ||
                    (settings.free_shipping_threshold > 0
                      ? `Enjoy complimentary shipping on orders above ${formatCurrency(
                          settings.free_shipping_threshold,
                          currency
                        )} across our entire collection.`
                      : "Explore essentials across apparel, accessories, electronics, and home.")}
                </p>
                <div className="pt-2">
                  <Link
                    href={settings.promo_banner_cta_href || "/shop"}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-white px-5 text-sm font-semibold text-[#111318] transition-colors hover:bg-[#F3F4F6]"
                  >
                    {settings.promo_banner_cta_label || "Explore the Collection"}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>

              {settings.promo_banner_image_url ? (
                <div className="relative aspect-[16/10] w-full lg:col-span-5 lg:aspect-auto lg:h-full lg:min-h-[300px]">
                  <StoreImage
                    src={settings.promo_banner_image_url}
                    alt={settings.promo_banner_title || "SPREAD campaign"}
                    fill
                    sizes="(max-width: 1024px) 100vw, 42vw"
                  />
                </div>
              ) : (
                <div className="hidden border-l border-white/10 p-10 lg:col-span-5 lg:flex lg:flex-col lg:justify-center lg:gap-4">
                  <div className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
                    <p className="text-xs font-medium uppercase tracking-[0.1em] text-[#93C5FD]">
                      Shipping Privilege
                    </p>
                    <p className="mt-1.5 text-lg font-semibold text-white">
                      {settings.free_shipping_threshold > 0
                        ? `Free shipping over ${formatCurrency(settings.free_shipping_threshold, currency)}`
                        : "Transparent flat-rate delivery"}
                    </p>
                    {settings.expected_delivery_text ? (
                      <p className="mt-1 text-xs text-[#C7CCD6]">
                        Estimated delivery: {settings.expected_delivery_text}
                      </p>
                    ) : null}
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
              <h2 className="text-xl font-semibold tracking-[-0.02em] text-ink-primary sm:text-2xl">
                Stay in the loop
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                Receive new product releases, restock notifications, and private subscriber offers from{" "}
                {settings.store_name || "SPREAD"}. No clutter.
              </p>
            </div>
            <NewsletterForm />
          </div>
        </div>
      </section>

      {/* 9. Brand Values / Info */}
      <section className="border-t border-border-subtle bg-bg-primary py-12 lg:py-14">
        <div className="spread-container">
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-start gap-3.5 rounded-lg border border-border-subtle p-5">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-bg-secondary text-ink-primary">
                <Truck className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-ink-primary">Reliable Delivery</h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  {settings.free_shipping_threshold > 0
                    ? `Free shipping on orders above ${formatCurrency(settings.free_shipping_threshold, currency)}.`
                    : "Carefully packed and dispatched straight to your door."}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 rounded-lg border border-border-subtle p-5">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-bg-secondary text-ink-primary">
                <ShieldCheck className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-ink-primary">Verified Checkout</h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  Server-verified pricing, live inventory checks, and trusted payment options.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 rounded-lg border border-border-subtle p-5">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-bg-secondary text-ink-primary">
                <RefreshCw className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-ink-primary">Easy Cancellations</h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  Transparent returns and self-service cancellation before fulfillment begins.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 rounded-lg border border-border-subtle p-5">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-bg-secondary text-ink-primary">
                <PackageCheck className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-ink-primary">Quality Assured</h3>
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
