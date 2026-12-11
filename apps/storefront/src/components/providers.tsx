"use client";

import * as React from "react";
import { ToastProvider } from "@spread/ui";
import { CartWishlistProvider } from "./cart-wishlist-provider";
import type { HydratedCartItem } from "@/lib/types";

export interface StorefrontProvidersProps {
  children: React.ReactNode;
  initialCartItems: HydratedCartItem[];
  initialWishlistIds: string[];
  initialIsAuthenticated: boolean;
  currency: string;
}

export function StorefrontProviders({
  children,
  initialCartItems,
  initialWishlistIds,
  initialIsAuthenticated,
  currency,
}: StorefrontProvidersProps) {
  return (
    <ToastProvider position="bottom-right">
      <CartWishlistProvider
        initialCartItems={initialCartItems}
        initialWishlistIds={initialWishlistIds}
        initialIsAuthenticated={initialIsAuthenticated}
        currency={currency}
      >
        {children}
      </CartWishlistProvider>
    </ToastProvider>
  );
}
