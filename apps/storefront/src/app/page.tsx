import type { Metadata } from "next";
import Image from "next/image";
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
import { LazyCrackerFireworks } from "@/components/cracker-fireworks-lazy";
import { EditorialMarquee } from "@/components/editorial-marquee";
import { NewsletterForm } from "@/components/newsletter-form";
import { ProductCard } from "@/components/product-card";
import { RecentlyViewedSection } from "@/components/recently-viewed";
import { StoreImage } from "@/components/store-image";
import {
  getHomepageData,
  sanitizeHref,
} from "@/lib/storefront-data";

export const revalidate = 60;

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
};

function getProductGridClass(): string {
  return "grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5";
}

function SectionHeader({
  title,
  subtitle,
  ctaLabel,
  ctaHref,
}: {
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
}) {
  return (
    <div className="mb-8 flex flex-col justify-between gap-4 border-b border-border-subtle pb-5 sm:flex-row sm:items-end">
      <div className="min-w-0">
        <h2 className="font-editorial spread-balance text-3xl font-bold uppercase leading-[1.02] tracking-[0.02em] text-ink-primary sm:text-4xl">
          {title}
        </h2>
        <p className="mt-1.5 text-sm text-ink-secondary">{subtitle}</p>
      </div>
      <Link
        href={ctaHref}
        className="group inline-flex shrink-0 items-center gap-1.5 self-start whitespace-nowrap border-b-2 border-accent pb-1 font-mono text-[11.5px] font-bold uppercase tracking-[0.12em] text-accent transition-colors hover:border-accent-hover hover:text-accent-hover sm:self-auto"
      >
        {ctaLabel}
        <ArrowRight
          className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </Link>
    </div>
  );
}

export default async function HomePage() {
  const {
    settings,
    listedProducts,
    totalProducts,
    bestsellers,
    featured,
  } = await getHomepageData();

  const storeName = settings.store_name || "Famous Fashion Hub";
  const currency = settings.currency || "INR";

  const heroCtaHref = sanitizeHref(settings.hero_cta_href, "/shop");
  const promoCtaHref = sanitizeHref(settings.promo_banner_cta_href, "/shop");

  const displayedBestsellers = bestsellers.slice(0, 5);
  const displayedFeatured = featured.slice(0, 5);
  const hasCustomPromoBanner = Boolean(
    settings.promo_banner_title && settings.promo_banner_image_url
  );

  // Dynamic marquee highlights derived from live store settings
  const codMinAdvance = Math.max(
    0,
    Number(settings.payment_settings.cod_min_advance_amount ?? 0)
  );
  const marqueeItems = [
    settings.announcement_text?.trim() || "PREMIUM MENSWEAR",
    storeName.toUpperCase(),
    settings.free_shipping_threshold > 0
      ? `FREE SHIPPING OVER ${formatCurrency(settings.free_shipping_threshold, currency)}`
      : "EXPRESS NATIONWIDE DELIVERY",
    settings.payment_settings.cod_enabled && codMinAdvance > 0
      ? `PARTIAL COD · ${formatCurrency(codMinAdvance, currency)} MIN ADVANCE`
      : "NEW ARRIVALS LIVE",
    "CURATED EVERYDAY STYLE",
  ];

  return (
    <div className="relative bg-bg-primary">
      {/* Light-theme Festive Cracker Fireworks Overlay + Interactive Brand Seal */}
      <LazyCrackerFireworks storeName={storeName} />

      {/* 1. Storefront Hero Banner */}
      <section className="bg-bg-primary py-4 sm:py-6 lg:py-8">
        <div className="spread-container">
          <h1 className="sr-only">{storeName} — Premium Menswear</h1>
          <Link
            href={heroCtaHref}
            aria-label={`${storeName} — Explore Premium Menswear`}
            className="block overflow-hidden rounded-2xl border border-border-subtle bg-bg-primary shadow-subtle transition-shadow hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
          >
            <Image
              src="/images/hero-banner.jpg"
              alt={`${storeName} — Premium Menswear`}
              width={1024}
              height={304}
              priority
              sizes="(max-width: 1320px) 100vw, 1256px"
              className="block h-auto w-full object-cover"
            />
          </Link>
        </div>
      </section>

      {/* 2. Signature Royal Blue Editorial Marquee Strip */}
      <EditorialMarquee items={marqueeItems} />

      {/* 3. Listed Products — Direct Catalog Showcase */}
      <section className="bg-white py-12 lg:py-16">
        <div className="spread-container">
          <SectionHeader
            title="Shop Products"
            subtitle={
              totalProducts > 0
                ? `Explore ${totalProducts} ${totalProducts === 1 ? "style" : "styles"} currently available at ${storeName}.`
                : `Latest additions to the ${storeName} catalogue.`
            }
            ctaLabel="View All"
            ctaHref="/shop"
          />

          {listedProducts.length > 0 ? (
            <>
              <div className={getProductGridClass()}>
                {listedProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    currency={currency}
                  />
                ))}
              </div>

              {totalProducts > listedProducts.length ? (
                <div className="mt-10 flex justify-center">
                  <Link
                    href="/shop"
                    className={buttonVariants({
                      variant: "outline",
                      size: "lg",
                      className:
                        "h-11 rounded-lg border-accent/35 px-7 font-mono text-xs font-bold uppercase tracking-[0.12em] text-ink-primary hover:border-accent hover:bg-accent-soft hover:text-accent",
                    })}
                  >
                    Browse All {totalProducts} Products
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              ) : null}
            </>
          ) : (
            <EmptyState
              compact
              icon={<ShoppingBag className="h-5 w-5 text-accent" />}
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
        <section className="ffh-below-fold border-t border-border-subtle bg-bg-secondary/65 py-12 lg:py-16">
          <div className="spread-container">
            <SectionHeader
              title="Best-Selling Edits"
              subtitle={`Most-loved essentials chosen by ${storeName} shoppers.`}
              ctaLabel="View All"
              ctaHref="/shop?bestseller=true"
            />

            <div className={getProductGridClass()}>
              {displayedBestsellers.map((product) => (
                <ProductCard key={product.id} product={product} currency={currency} />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* 5. Featured Collection (strictly hidden when empty) */}
      {displayedFeatured.length > 0 ? (
        <section className="ffh-below-fold border-t border-border-subtle bg-white py-12 lg:py-16">
          <div className="spread-container">
            <SectionHeader
              title="Featured Collection"
              subtitle="Handpicked signature pieces tailored for every season."
              ctaLabel="Explore All"
              ctaHref="/shop?featured=true"
            />

            <div className={getProductGridClass()}>
              {displayedFeatured.map((product) => (
                <ProductCard key={product.id} product={product} currency={currency} />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* 6. Promotional Banner (only rendered when owner configures custom promo banner + image) */}
      {hasCustomPromoBanner ? (
        <section className="ffh-below-fold border-t border-border-subtle bg-white py-12 lg:py-16">
          <div className="spread-container">
            <div className="ffh-hero-frame relative overflow-hidden rounded-2xl border border-[#C7DAFA] bg-gradient-to-br from-[#F4F8FF] via-white to-[#E6F0FF]">
              <div
                aria-hidden="true"
                className="ffh-blueprint-grid pointer-events-none absolute inset-0 opacity-70"
              />
              <div className="relative grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
                <div className="flex flex-col justify-center space-y-5 p-7 sm:p-10 lg:col-span-7 lg:p-14">
                  <h2 className="font-editorial spread-balance text-3xl font-bold uppercase leading-[1.04] tracking-[0.02em] text-ink-primary sm:text-4xl lg:text-[46px]">
                    {settings.promo_banner_title}
                  </h2>

                  {settings.promo_banner_description ? (
                    <p className="spread-pretty max-w-lg font-serif text-base italic leading-relaxed text-ink-secondary sm:text-lg">
                      {settings.promo_banner_description}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Link
                      href={promoCtaHref}
                      className={buttonVariants({
                        variant: "primary",
                        size: "lg",
                        className:
                          "h-11 rounded-lg px-6 font-mono text-xs font-bold uppercase tracking-[0.12em] shadow-[4px_4px_0px_rgba(15,38,92,0.18)] hover:-translate-y-0.5",
                      })}
                    >
                      {settings.promo_banner_cta_label || "Explore the Collection"}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>

                <div className="relative aspect-[16/10] w-full p-4 lg:col-span-5 lg:aspect-auto lg:min-h-[340px] lg:p-6">
                  <div className="relative h-full min-h-[240px] w-full overflow-hidden rounded-xl border border-border-subtle bg-white shadow-editorial">
                    <StoreImage
                      src={settings.promo_banner_image_url}
                      alt={settings.promo_banner_title || `${storeName} campaign`}
                      fill
                      sizes="(max-width: 1024px) 100vw, 42vw"
                      className="object-top"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* 8. Recently Viewed Products (Client-hydrated from live DB) */}
      <RecentlyViewedSection />

      {/* 9. Brand Values Strip — Tactile White & Blue Editorial Trust Cards */}
      <section className="ffh-below-fold border-t border-border-subtle bg-bg-secondary/75 py-14 lg:py-16">
        <div className="spread-container">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: Truck,
                title: "Reliable Delivery",
                body:
                  settings.free_shipping_threshold > 0
                    ? `Free shipping on orders above ${formatCurrency(settings.free_shipping_threshold, currency)}.`
                    : "Carefully packed and dispatched straight to your door.",
              },
              {
                icon: ShieldCheck,
                title: "Verified Checkout",
                body:
                  settings.payment_settings.cod_enabled && codMinAdvance > 0
                    ? `Secure online checkout or Partial COD starting at just ${formatCurrency(codMinAdvance, currency)} advance.`
                    : "Server-verified pricing, live inventory checks, and trusted payment options.",
              },
              {
                icon: RefreshCw,
                title: "Easy Cancellations",
                body: "Self-service order cancellation before fulfillment begins.",
              },
              {
                icon: PackageCheck,
                title: "Quality Assured",
                body: "Every piece is inspected for finish, durability, and everyday comfort.",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="ffh-editorial-card group flex flex-col items-start rounded-xl border border-border-subtle bg-white p-6"
                >
                  <div className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-accent/20 bg-accent-soft text-accent transition-transform duration-200 group-hover:rotate-6 group-hover:scale-110">
                    <Icon className="h-5 w-5 stroke-[1.8]" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 font-editorial text-xl font-bold uppercase tracking-[0.03em] text-ink-primary">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary sm:text-[13px]">
                    {item.body}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 10. Newsletter Subscription */}
      <section className="ffh-below-fold border-t border-border-subtle bg-white py-14 lg:py-16">
        <div className="spread-container">
          <div className="ffh-surface-elevated flex flex-col items-start justify-between gap-8 rounded-2xl border border-[#C7DAFA] bg-gradient-to-br from-[#F5F8FF] via-white to-[#EEF4FF] p-7 sm:p-10 lg:flex-row lg:items-center">
            <div className="max-w-lg">
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-accent">
                Private Dispatch
              </p>
              <h2 className="mt-1 font-editorial spread-balance text-3xl font-bold uppercase tracking-[0.02em] text-ink-primary sm:text-4xl">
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
    </div>
  );
}
