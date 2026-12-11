"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient, isSupabaseConfigured } from "@spread/shared";
import { useToast } from "@spread/ui";
import {
  clearGuestCart,
  readGuestCart,
  writeGuestCart,
  type GuestCartEntry,
} from "@/lib/guest-cart";
import type { HydratedCartItem } from "@/lib/types";

export interface CartWishlistContextValue {
  items: HydratedCartItem[];
  cartCount: number;
  wishlistIds: string[];
  isAuthenticated: boolean;
  isLoadingCart: boolean;
  currency: string;
  refreshCart: () => Promise<void>;
  refreshWishlist: () => Promise<void>;
  addToCart: (variantId: string, quantity?: number) => Promise<boolean>;
  updateCartQuantity: (variantId: string, quantity: number) => Promise<boolean>;
  removeFromCart: (variantId: string) => Promise<boolean>;
  toggleWishlist: (productId: string, productName?: string) => Promise<boolean>;
  isWishlisted: (productId: string) => boolean;
}

const CartWishlistContext = React.createContext<CartWishlistContextValue | null>(null);

export interface CartWishlistProviderProps {
  children: React.ReactNode;
  initialCartItems: HydratedCartItem[];
  initialWishlistIds: string[];
  initialIsAuthenticated: boolean;
  currency: string;
}

export function CartWishlistProvider({
  children,
  initialCartItems,
  initialWishlistIds,
  initialIsAuthenticated,
  currency,
}: CartWishlistProviderProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [items, setItems] = React.useState<HydratedCartItem[]>(initialCartItems);
  const [wishlistIds, setWishlistIds] = React.useState<string[]>(initialWishlistIds);
  const [isAuthenticated, setIsAuthenticated] = React.useState<boolean>(
    initialIsAuthenticated
  );
  const [isLoadingCart, setIsLoadingCart] = React.useState(false);

  const hydrateGuestEntries = React.useCallback(async (entries: GuestCartEntry[]) => {
    if (entries.length === 0) {
      setItems([]);
      return;
    }

    const query = entries.map((e) => `${e.variant_id}:${e.quantity}`).join(",");
    try {
      const res = await fetch(`/api/cart?variants=${encodeURIComponent(query)}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { items?: HydratedCartItem[] };
      const hydrated = data.items ?? [];
      setItems(hydrated);

      // Keep localStorage tidy with still-valid variants
      if (hydrated.length !== entries.length) {
        writeGuestCart(
          hydrated.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity }))
        );
      }
    } catch {
      // Ignore network hiccup
    }
  }, []);

  const mergeGuestCartIntoServer = React.useCallback(async () => {
    const guestEntries = readGuestCart();
    if (guestEntries.length === 0) return;

    for (const entry of guestEntries) {
      try {
        await fetch("/api/cart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            variant_id: entry.variant_id,
            quantity: entry.quantity,
          }),
        });
      } catch {
        // Continue merging remaining entries
      }
    }
    clearGuestCart();
  }, []);

  const refreshCart = React.useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    setIsLoadingCart(true);
    try {
      const res = await fetch("/api/cart", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        authenticated: boolean;
        items: HydratedCartItem[];
      };

      setIsAuthenticated(data.authenticated);

      if (data.authenticated) {
        const guestEntries = readGuestCart();
        if (guestEntries.length > 0) {
          await mergeGuestCartIntoServer();
          const refreshed = await fetch("/api/cart", { cache: "no-store" });
          if (refreshed.ok) {
            const refreshedData = (await refreshed.json()) as {
              items: HydratedCartItem[];
            };
            setItems(refreshedData.items ?? []);
            return;
          }
        }
        setItems(data.items ?? []);
      } else {
        const guestEntries = readGuestCart();
        await hydrateGuestEntries(guestEntries);
      }
    } finally {
      setIsLoadingCart(false);
    }
  }, [hydrateGuestEntries, mergeGuestCartIntoServer]);

  const refreshWishlist = React.useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    try {
      const res = await fetch("/api/wishlist", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        authenticated: boolean;
        productIds: string[];
      };
      setIsAuthenticated(data.authenticated);
      setWishlistIds(data.productIds ?? []);
    } catch {
      // Ignore
    }
  }, []);

  // Hydrate guest cart on first client load, or merge guest cart if already signed in
  React.useEffect(() => {
    if (!isSupabaseConfigured()) return;
    if (initialIsAuthenticated) {
      if (readGuestCart().length > 0) {
        void refreshCart();
      }
    } else {
      const guestEntries = readGuestCart();
      if (guestEntries.length > 0) {
        void hydrateGuestEntries(guestEntries);
      }
    }
  }, [hydrateGuestEntries, initialIsAuthenticated, refreshCart]);

  // Listen for auth session sign-in / sign-out transitions
  React.useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createSupabaseBrowserClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") {
        setIsAuthenticated(true);
        void refreshCart();
        void refreshWishlist();
      } else if (event === "SIGNED_OUT") {
        setIsAuthenticated(false);
        setWishlistIds([]);
        const guestEntries = readGuestCart();
        void hydrateGuestEntries(guestEntries);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [hydrateGuestEntries, refreshCart, refreshWishlist]);

  const addToCart = React.useCallback(
    async (variantId: string, quantity = 1): Promise<boolean> => {
      if (!isSupabaseConfigured()) {
        toast({
          variant: "warning",
          title: "Backend not configured",
          description: "Connect Supabase to enable cart and checkout.",
        });
        return false;
      }

      const safeQty = Math.max(1, Math.min(50, Math.floor(quantity)));

      if (isAuthenticated) {
        try {
          const res = await fetch("/api/cart", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ variant_id: variantId, quantity: safeQty }),
          });
          const data = (await res.json()) as {
            items?: HydratedCartItem[];
            error?: string;
          };
          if (!res.ok) {
            toast({
              variant: "error",
              title: "Could not add to cart",
              description: data.error ?? "Please check variant availability.",
            });
            return false;
          }
          setItems(data.items ?? []);
          toast({
            variant: "success",
            title: "Added to cart",
            action: {
              label: "View Cart",
              onClick: () => router.push("/cart"),
            },
          });
          return true;
        } catch {
          toast({
            variant: "error",
            title: "Network error",
            description: "Unable to add item right now.",
          });
          return false;
        }
      }

      // Guest cart: verify stock against live DB via hydration query before saving
      const current = readGuestCart();
      const existing = current.find((e) => e.variant_id === variantId);
      const nextQty = (existing?.quantity ?? 0) + safeQty;

      try {
        const probeRes = await fetch(
          `/api/cart?variants=${encodeURIComponent(`${variantId}:${nextQty}`)}`,
          { cache: "no-store" }
        );
        const probeData = (await probeRes.json()) as { items?: HydratedCartItem[] };
        const matched = probeData.items?.[0];

        if (!matched || !matched.is_available) {
          toast({
            variant: "error",
            title: "Variant unavailable",
            description: "This item is no longer available.",
          });
          return false;
        }

        if (
          matched.track_inventory &&
          !matched.continue_selling_out_of_stock &&
          nextQty > matched.stock_quantity
        ) {
          toast({
            variant: "error",
            title: "Stock limit reached",
            description:
              matched.stock_quantity <= 0
                ? "This item is currently out of stock."
                : `Only ${matched.stock_quantity} unit(s) available in stock.`,
          });
          return false;
        }

        const updatedEntries = existing
          ? current.map((e) =>
              e.variant_id === variantId ? { ...e, quantity: nextQty } : e
            )
          : [...current, { variant_id: variantId, quantity: nextQty }];

        writeGuestCart(updatedEntries);
        await hydrateGuestEntries(updatedEntries);
        toast({
          variant: "success",
          title: "Added to cart",
          action: {
            label: "View Cart",
            onClick: () => router.push("/cart"),
          },
        });
        return true;
      } catch {
        toast({
          variant: "error",
          title: "Unable to add to cart",
          description: "Please try again.",
        });
        return false;
      }
    },
    [hydrateGuestEntries, isAuthenticated, router, toast]
  );

  const updateCartQuantity = React.useCallback(
    async (variantId: string, quantity: number): Promise<boolean> => {
      if (!isSupabaseConfigured()) return false;
      const safeQty = Math.max(0, Math.min(50, Math.floor(quantity)));

      if (isAuthenticated) {
        try {
          const res = await fetch("/api/cart", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ variant_id: variantId, quantity: safeQty }),
          });
          const data = (await res.json()) as {
            items?: HydratedCartItem[];
            error?: string;
          };
          if (!res.ok) {
            toast({
              variant: "error",
              title: "Could not update quantity",
              description: data.error ?? "Requested quantity exceeds available stock.",
            });
            return false;
          }
          setItems(data.items ?? []);
          return true;
        } catch {
          toast({ variant: "error", title: "Unable to update cart" });
          return false;
        }
      }

      // Guest cart update with stock check
      const current = readGuestCart();
      if (safeQty <= 0) {
        const remaining = current.filter((e) => e.variant_id !== variantId);
        writeGuestCart(remaining);
        await hydrateGuestEntries(remaining);
        return true;
      }

      const existingItem = items.find((i) => i.variant_id === variantId);
      if (
        existingItem &&
        existingItem.track_inventory &&
        !existingItem.continue_selling_out_of_stock &&
        safeQty > existingItem.stock_quantity
      ) {
        toast({
          variant: "error",
          title: "Stock limit reached",
          description: `Only ${existingItem.stock_quantity} unit(s) available in stock.`,
        });
        return false;
      }

      const updatedEntries = current.map((e) =>
        e.variant_id === variantId ? { ...e, quantity: safeQty } : e
      );
      writeGuestCart(updatedEntries);
      await hydrateGuestEntries(updatedEntries);
      return true;
    },
    [hydrateGuestEntries, isAuthenticated, items, toast]
  );

  const removeFromCart = React.useCallback(
    async (variantId: string): Promise<boolean> => {
      return updateCartQuantity(variantId, 0);
    },
    [updateCartQuantity]
  );

  const toggleWishlist = React.useCallback(
    async (productId: string, productName?: string): Promise<boolean> => {
      if (!isSupabaseConfigured()) {
        toast({
          variant: "warning",
          title: "Backend not configured",
          description: "Connect Supabase to save items to your wishlist.",
        });
        return false;
      }

      if (!isAuthenticated) {
        toast({
          variant: "info",
          title: "Sign in to save items",
          description: "Create an account or sign in to keep your wishlist synced.",
          action: {
            label: "Sign in",
            onClick: () => router.push("/login"),
          },
        });
        return false;
      }

      const currentlySaved = wishlistIds.includes(productId);
      // Optimistic update
      setWishlistIds((prev) =>
        currentlySaved ? prev.filter((id) => id !== productId) : [productId, ...prev]
      );

      try {
        const res = await fetch(
          currentlySaved
            ? `/api/wishlist?product_id=${encodeURIComponent(productId)}`
            : "/api/wishlist",
          {
            method: currentlySaved ? "DELETE" : "POST",
            headers: currentlySaved ? undefined : { "Content-Type": "application/json" },
            body: currentlySaved ? undefined : JSON.stringify({ product_id: productId }),
          }
        );

        const data = (await res.json()) as { productIds?: string[]; error?: string };
        if (!res.ok) {
          // Revert optimistic change
          setWishlistIds((prev) =>
            currentlySaved ? [productId, ...prev] : prev.filter((id) => id !== productId)
          );
          toast({
            variant: "error",
            title: "Wishlist update failed",
            description: data.error ?? "Please try again.",
          });
          return false;
        }

        if (data.productIds) {
          setWishlistIds(data.productIds);
        }

        toast({
          variant: "success",
          title: currentlySaved ? "Removed from wishlist" : "Saved to wishlist",
          description: productName,
        });
        return true;
      } catch {
        setWishlistIds((prev) =>
          currentlySaved ? [productId, ...prev] : prev.filter((id) => id !== productId)
        );
        return false;
      }
    },
    [isAuthenticated, router, toast, wishlistIds]
  );

  const isWishlisted = React.useCallback(
    (productId: string) => wishlistIds.includes(productId),
    [wishlistIds]
  );

  const cartCount = React.useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items]
  );

  const value = React.useMemo<CartWishlistContextValue>(
    () => ({
      items,
      cartCount,
      wishlistIds,
      isAuthenticated,
      isLoadingCart,
      currency,
      refreshCart,
      refreshWishlist,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      toggleWishlist,
      isWishlisted,
    }),
    [
      items,
      cartCount,
      wishlistIds,
      isAuthenticated,
      isLoadingCart,
      currency,
      refreshCart,
      refreshWishlist,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      toggleWishlist,
      isWishlisted,
    ]
  );

  return (
    <CartWishlistContext.Provider value={value}>{children}</CartWishlistContext.Provider>
  );
}

export function useCartWishlist(): CartWishlistContextValue {
  const ctx = React.useContext(CartWishlistContext);
  if (!ctx) {
    throw new Error("useCartWishlist must be used within <CartWishlistProvider>.");
  }
  return ctx;
}
