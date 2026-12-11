import type { Metadata } from "next";
import { CartPageClient } from "@/components/cart-page-client";
import { getStoreSettings } from "@/lib/storefront-data";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Shopping Cart",
  description: "Review your selected SPREAD items before checkout.",
};

export default async function CartPage() {
  const settings = await getStoreSettings();

  return (
    <div className="spread-container py-10 lg:py-12">
      <div className="mb-8 border-b border-border-subtle pb-5">
        <h1 className="text-3xl font-semibold tracking-[-0.025em] text-ink-primary">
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
