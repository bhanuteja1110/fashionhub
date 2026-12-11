import type { Metadata } from "next";
import { WishlistPageClient } from "@/components/wishlist-page-client";
import {
  getStoreSettings,
  getUserWishlistProducts,
} from "@/lib/storefront-data";
import { getCurrentUser } from "@/lib/supabase-helpers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My Wishlist",
};

export default async function AccountWishlistPage() {
  const user = await getCurrentUser();
  if (!user) return null;

  const [products, settings] = await Promise.all([
    getUserWishlistProducts(user.id),
    getStoreSettings(),
  ]);

  return (
    <div className="space-y-6">
      <div className="border-b border-border-subtle pb-5">
        <h1 className="font-display spread-balance text-2xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-[26px]">
          Saved Wishlist
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Items you saved for quick access and stock checks.
        </p>
      </div>

      <WishlistPageClient
        initialProducts={products}
        currency={settings.currency || "INR"}
      />
    </div>
  );
}
