import Link from "next/link";
import {
  ArrowRight,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
} from "lucide-react";
import { formatCurrency } from "@spread/shared";
import { buttonVariants, cn, EmptyState } from "@spread/ui";
import { CrackerFireworksOverlay } from "@/components/cracker-fireworks";
import { EditorialMarquee } from "@/components/editorial-marquee";
import { NewsletterForm } from "@/components/newsletter-form";
import { ProductCard } from "@/components/product-card";
import { RecentlyViewedSection } from "@/components/recently-viewed";
import { StoreImage } from "@/components/store-image";
import {
  StyleDiscoveryWheel,
  type StyleWheelOption,
} from "@/components/style-discovery-wheel";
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
    return "grid grid-cols-1 gap-5 sm:grid-cols-2 lg:max-w-3xl";
  }
  if (count === 3) {
    return "grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5";
  }
  return "grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4";
}

/**
 * Splits a dynamic hero headline into a bold condensed uppercase lead
 * and an italic serif royal-blue accent tail for editorial contrast.
 */
function splitHeroEditorialTitle(rawTitle: string): {
  lead: string;
  accent: string | null;
} {
  const clean = rawTitle.trim();
  if (!clean) {
    return { lead: "Everything you love.", accent: "One place." };
  }

  // Prefer splitting on sentence boundary if two short clauses exist
  const periodIdx = clean.indexOf(".");
  if (periodIdx > 2 && periodIdx < clean.length - 2) {
    const left = clean.slice(0, periodIdx + 1).trim();
    const right = clean.slice(periodIdx + 1).trim();
    if (right.length > 0 && right.length <= 28) {
      return { lead: left, accent: right };
    }
  }

  const words = clean.split(/\s+/);
  if (words.length >= 3) {
    const splitAt = words.length > 4 ? words.length - 2 : words.length - 1;
    return {
      lead: words.slice(0, splitAt).join(" "),
      accent: words.slice(splitAt).join(" "),
    };
  }

  return { lead: clean, accent: null };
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
    ...newArrivals.map((item) => ({ item, eyebrow: "New Drop" })),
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

function EditorialSectionHeader({
  index,
  title,
  subtitle,
  ctaLabel,
  ctaHref,
}: {
  index: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
}) {
  return (
    <div className="mb-8 flex flex-col justify-between gap-4 border-b border-border-subtle pb-5 sm:flex-row sm:items-end">
      <div className="min-w-0">
        <div className="inline-flex items-center gap-2.5">
          <span className="h-[2px] w-6 bg-accent" aria-hidden="true" />
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-accent">
            Index — {index}
          </p>
        </div>
        <h2 className="mt-1.5 font-editorial spread-balance text-3xl font-bold uppercase leading-[1.02] tracking-[0.02em] text-ink-primary sm:text-4xl">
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

const BARCODE_WIDTHS = [2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 2, 1, 1, 3, 1, 2, 1, 2];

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

  const heroTitleParts = splitHeroEditorialTitle(
    settings.hero_title || "Everything you love. One place."
  );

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

  const monogramLetter = storeName.trim().charAt(0).toUpperCase() || "F";

  // Sequential editorial section numbering so indices never skip
  let sectionNum = 0;
  const nextIndex = () => {
    sectionNum += 1;
    return String(sectionNum).padStart(2, "0");
  };
  const categoriesIndex = displayedCategories.length > 0 ? nextIndex() : null;
  const newArrivalsIndex = nextIndex();
  const bestsellersIndex = displayedBestsellers.length > 0 ? nextIndex() : null;
  const featuredIndex = displayedFeatured.length > 0 ? nextIndex() : null;

  // Dynamic marquee highlights derived from live store settings
  const codMinAdvance = Math.max(
    0,
    Number(settings.payment_settings.cod_min_advance_amount ?? 0)
  );
  const marqueeItems = [
    settings.announcement_text?.trim() || "FESTIVE SEASON EDIT",
    storeName.toUpperCase(),
    settings.free_shipping_threshold > 0
      ? `FREE SHIPPING OVER ${formatCurrency(settings.free_shipping_threshold, currency)}`
      : "EXPRESS NATIONWIDE DELIVERY",
    settings.payment_settings.cod_enabled && codMinAdvance > 0
      ? `PARTIAL COD · ${formatCurrency(codMinAdvance, currency)} MIN ADVANCE`
      : "NEW ARRIVALS LIVE",
    "CURATED EVERYDAY STYLE",
  ];

  // Live category options for the interactive Style Discovery Wheel
  const wheelOptions: StyleWheelOption[] = categories.slice(0, 6).map((cat) => ({
    label: cat.name,
    href: `/category/${cat.slug}`,
    subtitle: `${cat.product_count} ${cat.product_count === 1 ? "piece" : "pieces"}`,
  }));

  return (
    <div className="relative bg-bg-primary">
      {/* Light-theme Festive Cracker Fireworks Overlay + Interactive Brand Seal */}
      <CrackerFireworksOverlay storeName={storeName} />

      {/* 1. Framed Editorial White & Royal Blue Hero */}
      <section className="bg-gradient-to-b from-[#F4F8FF]/70 via-white to-white py-6 sm:py-8 lg:py-10">
        <div className="spread-container">
          <div className="ffh-hero-frame relative overflow-hidden rounded-2xl border border-[#C7DAFA] bg-gradient-to-br from-white via-[#F6F9FF] to-[#E5EFFF]">
            {/* Architectural light blueprint grid + soft sapphire radial light */}
            <div
              aria-hidden="true"
              className="ffh-blueprint-grid pointer-events-none absolute inset-0 opacity-85"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#2563EB]/10 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-[#38BDF8]/10 blur-3xl"
            />

            <div className="relative grid grid-cols-1 items-center gap-10 p-6 sm:p-10 lg:grid-cols-12 lg:gap-12 lg:p-14">
              {/* Left Editorial Typography Column */}
              <div className="space-y-6 lg:col-span-6">
                <div className="ffh-rise-1 inline-flex items-center gap-3">
                  <span className="h-[2px] w-9 bg-accent" aria-hidden="true" />
                  <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-accent">
                    Season Edit · {storeName}
                  </p>
                </div>

                <h1 className="ffh-rise-2 spread-balance leading-[0.96]">
                  <span className="block font-editorial text-5xl font-bold uppercase tracking-[0.015em] text-ink-primary sm:text-6xl lg:text-[68px]">
                    {heroTitleParts.lead}
                  </span>
                  {heroTitleParts.accent ? (
                    <span className="mt-1 block font-serif text-4xl font-semibold italic tracking-[-0.02em] text-accent sm:text-5xl lg:text-[56px]">
                      {heroTitleParts.accent}
                    </span>
                  ) : null}
                </h1>

                {settings.hero_description ? (
                  <p className="ffh-rise-3 spread-pretty max-w-xl text-base leading-relaxed text-ink-secondary sm:text-[17px]">
                    {settings.hero_description}
                  </p>
                ) : null}

                <div className="ffh-rise-3 flex flex-wrap items-center gap-3 pt-1">
                  <Link
                    href={heroCtaHref}
                    className={buttonVariants({
                      variant: "primary",
                      size: "lg",
                      className:
                        "h-12 rounded-lg px-6 font-mono text-xs font-bold uppercase tracking-[0.12em] shadow-[4px_4px_0px_rgba(15,38,92,0.18)] hover:-translate-y-0.5 hover:shadow-[6px_6px_0px_rgba(15,38,92,0.22)]",
                    })}
                  >
                    {settings.hero_cta_label || "Shop Collection"}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  {settings.hero_secondary_label && heroSecondaryHref ? (
                    <Link
                      href={heroSecondaryHref}
                      className={buttonVariants({
                        variant: "outline",
                        size: "lg",
                        className:
                          "h-12 rounded-lg border-accent/30 bg-white/90 px-6 font-mono text-xs font-bold uppercase tracking-[0.12em] text-ink-primary hover:border-accent hover:bg-accent-soft hover:text-accent",
                      })}
                    >
                      {settings.hero_secondary_label}
                    </Link>
                  ) : null}
                </div>

                {/* Editorial Barcode Strip & Live Store Privilege */}
                <div className="ffh-rise-4 flex flex-wrap items-center gap-3 border-t border-border-subtle/80 pt-5">
                  <div
                    aria-hidden="true"
                    className="flex h-5 items-stretch gap-[3px] opacity-60"
                  >
                    {BARCODE_WIDTHS.map((w, idx) => (
                      <span
                        key={idx}
                        className="rounded-[1px] bg-accent"
                        style={{ width: `${w * 1.4}px` }}
                      />
                    ))}
                  </div>
                  <span className="inline-flex items-center rounded-full border border-[#C7DAFA] bg-white/90 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.11em] text-ink-primary shadow-subtle">
                    {settings.free_shipping_threshold > 0
                      ? `Free shipping over ${formatCurrency(settings.free_shipping_threshold, currency)}`
                      : "Curated everyday essentials"}
                  </span>
                  {settings.payment_settings.cod_enabled && codMinAdvance > 0 ? (
                    <span className="inline-flex items-center rounded-full border border-accent/25 bg-accent-soft/90 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.11em] text-accent shadow-subtle">
                      COD from {formatCurrency(codMinAdvance, currency)} advance
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Right Framed Editorial Showcase Column */}
              <div className="ffh-rise-3 relative lg:col-span-6">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-3 -right-3 left-3 top-3 hidden rounded-2xl border border-accent/20 bg-accent-soft/65 sm:block"
                />
                {settings.hero_image_url ? (
                  <div className="relative rounded-2xl border border-[#C7DAFA] bg-white p-2.5 shadow-floating ring-1 ring-inset ring-white">
                    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-bg-secondary lg:aspect-[5/4]">
                      <StoreImage
                        src={settings.hero_image_url}
                        alt={settings.hero_title || `${storeName} editorial showcase`}
                        fill
                        priority
                        sizes="(max-width: 1024px) 100vw, 50vw"
                        className="object-top"
                      />
                    </div>
                  </div>
                ) : heroFallbackFeature ? (
                  <Link
                    href={heroFallbackFeature.href}
                    className="ffh-editorial-card group relative block rounded-2xl border border-[#C7DAFA] bg-white p-2.5"
                  >
                    <div className="relative aspect-[4/4] w-full overflow-hidden rounded-lg bg-bg-secondary sm:aspect-[4/3] lg:aspect-[5/4]">
                      <StoreImage
                        src={heroFallbackFeature.imageUrl}
                        alt={heroFallbackFeature.title}
                        fill
                        priority
                        sizes="(max-width: 1024px) 100vw, 50vw"
                        className="object-top transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                      />
                      <div
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#0B1736]/45 via-[#0B1736]/10 to-transparent"
                        aria-hidden="true"
                      />
                      <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-accent/20 bg-white/95 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-accent shadow-subtle backdrop-blur-sm">
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        {heroFallbackFeature.eyebrow}
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-4 px-1.5 pb-0.5">
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-semibold text-ink-primary transition-colors group-hover:text-accent sm:text-[15px]">
                          {heroFallbackFeature.title}
                        </p>
                        <p className="spread-tabular mt-0.5 text-xs font-bold text-accent">
                          {heroFallbackFeature.subtitle}
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-accent-soft px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-accent transition-colors group-hover:bg-accent group-hover:text-white">
                        Explore
                        <ArrowRight
                          className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                  </Link>
                ) : (
                  <div className="relative flex aspect-[4/3] w-full flex-col justify-between overflow-hidden rounded-xl border border-[#C7DAFA] bg-white p-7 shadow-editorial sm:p-10 lg:aspect-[5/4]">
                    <div
                      className="ffh-blueprint-grid pointer-events-none absolute inset-0 opacity-75"
                      aria-hidden="true"
                    />
                    <div className="relative flex items-center justify-between">
                      <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.18em] text-accent">
                        Atelier Edition
                      </span>
                      <span
                        className="inline-flex h-2.5 w-2.5 rounded-full bg-accent"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="relative my-auto py-4 text-center">
                      <span className="inline-flex h-24 w-24 items-center justify-center rounded-2xl bg-accent font-editorial text-6xl font-bold text-white shadow-editorial sm:h-28 sm:w-28 sm:text-7xl">
                        {monogramLetter}
                      </span>
                      <p className="mt-4 font-mono text-xs font-bold uppercase tracking-[0.24em] text-ink-primary">
                        {storeName}
                      </p>
                    </div>
                    <div className="relative flex items-center justify-between border-t border-border-subtle pt-4 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-ink-secondary">
                      <span>Curated Essentials</span>
                      <Link
                        href="/shop"
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-accent transition-colors hover:text-accent-hover"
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
        </div>
      </section>

      {/* 2. Signature Royal Blue Editorial Marquee Strip */}
      <EditorialMarquee items={marqueeItems} />

      {/* 3. Shop by Category — The Wardrobe (only shown when active categories exist) */}
      {displayedCategories.length > 0 && categoriesIndex ? (
        <section className="bg-white py-14 lg:py-16">
          <div className="spread-container">
            <EditorialSectionHeader
              index={categoriesIndex}
              title="The Wardrobe"
              subtitle="Curated collections across every department."
              ctaLabel="View All"
              ctaHref="/shop"
            />

            <div className={getCategoryGridClass(displayedCategories.length)}>
              {displayedCategories.map((category) => (
                <Link
                  key={category.id}
                  href={`/category/${category.slug}`}
                  className="ffh-editorial-card group flex flex-col overflow-hidden rounded-xl border border-border-subtle bg-white p-2"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-bg-secondary">
                    <StoreImage
                      src={category.image_url || category.banner_url}
                      alt={category.name}
                      fill
                      sizes="(max-width: 640px) 50vw, 25vw"
                      className="object-top transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0B1736]/30 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 px-2 pb-1 pt-3">
                    <div className="min-w-0">
                      <h3 className="truncate font-editorial text-xl font-bold uppercase tracking-[0.02em] text-ink-primary transition-colors group-hover:text-accent">
                        {category.name}
                      </h3>
                      <p className="spread-tabular mt-0.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-muted">
                        {category.product_count}{" "}
                        {category.product_count === 1 ? "item" : "items"}
                      </p>
                    </div>
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent transition-all duration-150 group-hover:translate-x-0.5 group-hover:bg-accent group-hover:text-white">
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* 4. New Arrivals — Fresh Drops */}
      <section
        className={cn(
          "py-14 lg:py-16",
          displayedCategories.length > 0
            ? "border-t border-border-subtle bg-bg-secondary/65"
            : "bg-white"
        )}
      >
        <div className="spread-container">
          <EditorialSectionHeader
            index={newArrivalsIndex}
            title="Fresh Arrivals"
            subtitle="Latest seasonal additions straight to the catalogue."
            ctaLabel="Shop New"
            ctaHref="/shop?sort=newest"
          />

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

      {/* 5. Best-Selling Products (strictly hidden when empty) */}
      {displayedBestsellers.length > 0 && bestsellersIndex ? (
        <section className="border-t border-border-subtle bg-white py-14 lg:py-16">
          <div className="spread-container">
            <EditorialSectionHeader
              index={bestsellersIndex}
              title="Best-Selling Edits"
              subtitle={`Most-loved essentials chosen by ${storeName} shoppers.`}
              ctaLabel="View All"
              ctaHref="/shop?bestseller=true"
            />

            <div className={getProductGridClass(displayedBestsellers.length)}>
              {displayedBestsellers.map((product) => (
                <ProductCard key={product.id} product={product} currency={currency} />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* 6. Featured Collection (strictly hidden when empty) */}
      {displayedFeatured.length > 0 && featuredIndex ? (
        <section className="border-t border-border-subtle bg-bg-secondary/65 py-14 lg:py-16">
          <div className="spread-container">
            <EditorialSectionHeader
              index={featuredIndex}
              title="Featured Collection"
              subtitle="Handpicked signature pieces tailored for every season."
              ctaLabel="Explore All"
              ctaHref="/shop?featured=true"
            />

            <div className={getProductGridClass(displayedFeatured.length)}>
              {displayedFeatured.map((product) => (
                <ProductCard key={product.id} product={product} currency={currency} />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* 7. Interactive Style Discovery / Promotional Feature Box (Light White & Blue) */}
      <section className="border-t border-border-subtle bg-white py-14 lg:py-16">
        <div className="spread-container">
          <div className="ffh-hero-frame relative overflow-hidden rounded-2xl border border-[#C7DAFA] bg-gradient-to-br from-[#F4F8FF] via-white to-[#E6F0FF]">
            <div
              aria-hidden="true"
              className="ffh-blueprint-grid pointer-events-none absolute inset-0 opacity-70"
            />
            <div className="relative grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              <div className="flex flex-col justify-center space-y-5 p-7 sm:p-10 lg:col-span-7 lg:p-14">
                <div className="inline-flex items-center gap-2.5">
                  <span className="h-[2px] w-7 bg-accent" aria-hidden="true" />
                  <p className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-accent">
                    Curated Spotlight · Style Discovery
                  </p>
                </div>

                {settings.promo_banner_title ? (
                  <h2 className="font-editorial spread-balance text-3xl font-bold uppercase leading-[1.04] tracking-[0.02em] text-ink-primary sm:text-4xl lg:text-[46px]">
                    {settings.promo_banner_title}
                  </h2>
                ) : (
                  <h2 className="font-editorial spread-balance text-3xl font-bold uppercase leading-[1.06] tracking-[0.02em] text-ink-primary sm:text-4xl lg:text-[48px]">
                    Spin Your{" "}
                    <span className="inline-block rounded-md bg-accent px-2.5 py-0.5 text-white shadow-subtle">
                      Signature
                    </span>{" "}
                    Look.
                  </h2>
                )}

                <p className="spread-pretty max-w-lg font-serif text-base italic leading-relaxed text-ink-secondary sm:text-lg">
                  {settings.promo_banner_description ||
                    (settings.free_shipping_threshold > 0
                      ? `Not sure where to start? Spin our live collection wheel or enjoy complimentary shipping on orders above ${formatCurrency(
                          settings.free_shipping_threshold,
                          currency
                        )}.`
                      : "Not sure what to wear next? Spin our live collection wheel to discover your next curated edit in seconds.")}
                </p>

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

              {settings.promo_banner_image_url ? (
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
              ) : (
                <div className="flex flex-col items-center justify-center border-t border-border-subtle/80 bg-white/55 px-6 py-9 lg:col-span-5 lg:border-l lg:border-t-0 lg:p-10">
                  <StyleDiscoveryWheel options={wheelOptions} />
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 8. Recently Viewed Products (Client-hydrated from live DB) */}
      <RecentlyViewedSection />

      {/* 9. Brand Values Strip — Tactile White & Blue Editorial Trust Cards */}
      <section className="border-t border-border-subtle bg-bg-secondary/75 py-14 lg:py-16">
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
                    ? `Secure Razorpay checkout or Partial COD starting at just ${formatCurrency(codMinAdvance, currency)} advance.`
                    : "Server-verified pricing, live inventory checks, and trusted payment options.",
              },
              {
                icon: RefreshCw,
                title: "Easy Cancellations",
                body: "Transparent returns and self-service cancellation before fulfillment begins.",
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
      <section className="border-t border-border-subtle bg-white py-14 lg:py-16">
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
