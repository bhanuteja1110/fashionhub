"use client";

import * as React from "react";
import { ToastProvider } from "@spread/ui";
import { CartWishlistProvider } from "./cart-wishlist-provider";
import { CatalogRealtimeSync } from "./catalog-realtime-sync";
import { NavigationProgress } from "./navigation-progress";
import type { HydratedCartItem } from "@/lib/types";

export interface StorefrontProvidersProps {
  children: React.ReactNode;
  initialCartItems?: HydratedCartItem[];
  initialWishlistIds?: string[];
  initialIsAuthenticated?: boolean;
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
      <NavigationProgress />
      <CartWishlistProvider
        initialCartItems={initialCartItems}
        initialWishlistIds={initialWishlistIds}
        initialIsAuthenticated={initialIsAuthenticated}
        currency={currency}
      >
        <CatalogRealtimeSync />
        {children}
      </CartWishlistProvider>
    </ToastProvider>
  );
}
