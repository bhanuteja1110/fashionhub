import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { buttonVariants } from "@spread/ui";
import { getStoreSettings } from "@/lib/storefront-data";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "About Us",
  description:
    "Learn more about Famous Fashion Hub — Premium menswear and everyday wardrobe essentials.",
  alternates: { canonical: "/about" },
};

export default async function AboutPage() {
  const settings = await getStoreSettings();
  const storeName = settings.store_name || "Famous Fashion Hub";

  return (
    <div className="spread-container max-w-3xl py-12 lg:py-16">
      <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-accent">
        Our Story
      </p>
      <h1 className="mt-2 font-display spread-balance text-3xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-4xl">
        About {storeName}
      </h1>
      <p className="mt-3 text-base leading-relaxed text-ink-secondary">
        {settings.description || "Premium menswear and everyday wardrobe essentials."}
      </p>

      <div className="mt-8 border-t border-border-subtle pt-8 text-sm leading-7 text-ink-secondary whitespace-pre-line">
        {settings.about_us ||
          `${storeName} brings thoughtfully designed everyday products together under one clean roof — spanning apparel, accessories, electronics, and modern living essentials.\n\nWe prioritize material quality, honest pricing, real-time inventory transparency, and dependable delivery from checkout to doorstep.`}
      </div>

      <div className="mt-10 flex flex-wrap gap-3 border-t border-border-subtle pt-8">
        <Link href="/shop" className={buttonVariants({ variant: "primary" })}>
          Explore the Store
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <Link href="/contact" className={buttonVariants({ variant: "outline" })}>
          Contact Support
        </Link>
      </div>
    </div>
  );
}
