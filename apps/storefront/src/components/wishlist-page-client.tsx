"use client";

import * as React from "react";
import Link from "next/link";
import { Heart } from "lucide-react";
import { buttonVariants, EmptyState } from "@spread/ui";
import type { StorefrontProduct } from "@/lib/types";
import { useCartWishlist } from "./cart-wishlist-provider";
import { ProductCard } from "./product-card";

export function WishlistPageClient({
  initialProducts,
  currency,
}: {
  initialProducts: StorefrontProduct[];
  currency: string;
}) {
  const { wishlistIds } = useCartWishlist();
  const visibleProducts = React.useMemo(
    () => initialProducts.filter((product) => wishlistIds.includes(product.id)),
    [initialProducts, wishlistIds]
  );

  if (visibleProducts.length === 0) {
    return (
      <EmptyState
        icon={<Heart className="h-6 w-6" />}
        title="Your wishlist is empty"
        description="Tap the heart icon on any product to save it here for later."
        action={
          <Link href="/shop" className={buttonVariants({ variant: "primary" })}>
            Browse Products
          </Link>
        }
      />
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
      {visibleProducts.map((product) => (
        <ProductCard key={product.id} product={product} currency={currency} />
      ))}
    </div>
  );
}
