import type { Metadata } from "next";
import { CartPageClient } from "@/components/cart-page-client";
import { getStoreSettings } from "@/lib/storefront-data";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Shopping Cart",
  description: "Review your selected Famous Fashion Hub items before checkout.",
  robots: { index: false, follow: false },
};

export default async function CartPage() {
  const settings = await getStoreSettings();

  return (
    <div className="spread-container py-10 pb-28 lg:py-12 lg:pb-12">
      <div className="mb-8 border-b border-border-subtle pb-5">
        <h1 className="font-display spread-balance text-3xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-[34px]">
          Shopping Cart
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Live stock validation and shipping calculations.
        </p>
      </div>

      <CartPageClient settings={settings} />
    </div>
  );
}
