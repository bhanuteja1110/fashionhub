"use client";

import * as React from "react";
import { ProductCardSkeleton } from "@spread/ui";
import { pushRecentlyViewedSlug, readRecentlyViewedSlugs } from "@/lib/guest-cart";
import type { StorefrontProduct } from "@/lib/types";
import { ProductCard } from "./product-card";

export function RecentlyViewedTracker({ slug }: { slug: string }) {
  React.useEffect(() => {
    if (slug) {
      pushRecentlyViewedSlug(slug);
    }
  }, [slug]);

  return null;
}

export interface RecentlyViewedSectionProps {
  excludeSlug?: string;
  limit?: number;
  title?: string;
}

export function RecentlyViewedSection({
  excludeSlug,
  limit = 4,
  title = "Recently Viewed",
}: RecentlyViewedSectionProps) {
  const [products, setProducts] = React.useState<StorefrontProduct[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [hasHistory, setHasHistory] = React.useState(false);

  React.useEffect(() => {
    const slugs = readRecentlyViewedSlugs()
      .filter((s) => s !== excludeSlug)
      .slice(0, limit);

    if (slugs.length === 0) {
      setHasHistory(false);
      setLoading(false);
      return;
    }

    setHasHistory(true);
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch(
          `/api/products/by-slugs?slugs=${encodeURIComponent(slugs.join(","))}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { products?: StorefrontProduct[] };
        if (!cancelled) {
          setProducts(data.products ?? []);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [excludeSlug, limit]);

  if (!hasHistory || (!loading && products.length === 0)) {
    return null;
  }

  return (
    <section className="border-t border-border-subtle bg-white py-12 lg:py-16">
      <div className="spread-container">
        <div className="mb-7 border-b border-border-subtle pb-4">
          <div className="inline-flex items-center gap-2.5">
            <span className="h-[2px] w-6 bg-accent" aria-hidden="true" />
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-accent">
              Your History
            </p>
          </div>
          <h2 className="mt-1.5 font-editorial spread-balance text-2xl font-bold uppercase tracking-[0.02em] text-ink-primary sm:text-3xl">
            {title}
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Pick up where you left off.
          </p>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
            {Array.from({ length: Math.min(4, limit) }).map((_, idx) => (
              <ProductCardSkeleton key={idx} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
