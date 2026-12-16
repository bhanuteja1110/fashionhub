"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { isSupabaseConfigured } from "@spread/shared/env";
import { createSupabaseBrowserClient } from "@spread/shared/supabase";
import { useToast } from "@spread/ui";
import {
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
  mergeGuestCart: () => Promise<void>;
  addToCart: (variantId: string, quantity?: number) => Promise<boolean>;
  updateCartQuantity: (variantId: string, quantity: number) => Promise<boolean>;
  removeFromCart: (variantId: string) => Promise<boolean>;
  toggleWishlist: (productId: string, productName?: string) => Promise<boolean>;
  isWishlisted: (productId: string) => boolean;
}

export interface ProductCardActionsContextValue {
  currency: string;
  wishlistSet: ReadonlySet<string>;
  addToCart: (variantId: string, quantity?: number) => Promise<boolean>;
  toggleWishlist: (productId: string, productName?: string) => Promise<boolean>;
}

const CartWishlistContext = React.createContext<CartWishlistContextValue | null>(null);
const ProductCardActionsContext = React.createContext<ProductCardActionsContextValue | null>(null);

const EMPTY_CART_ITEMS: HydratedCartItem[] = [];
const EMPTY_WISHLIST_IDS: string[] = [];
const SESSION_SNAPSHOT_KEY = "ffh_cart_wishlist_snapshot_v1";

interface CartWishlistSnapshot {
  items: HydratedCartItem[];
  wishlistIds: string[];
  isAuthenticated: boolean;
}

function readSessionSnapshot(): CartWishlistSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CartWishlistSnapshot> | null;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      items: Array.isArray(parsed.items) ? (parsed.items as HydratedCartItem[]) : [],
      wishlistIds: Array.isArray(parsed.wishlistIds)
        ? parsed.wishlistIds.filter((id): id is string => typeof id === "string")
        : [],
      isAuthenticated: Boolean(parsed.isAuthenticated),
    };
  } catch {
    return null;
  }
}

function writeSessionSnapshot(snapshot: CartWishlistSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(SESSION_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota or private browsing restrictions
  }
}

export interface CartWishlistProviderProps {
  children: React.ReactNode;
  initialCartItems?: HydratedCartItem[];
  initialWishlistIds?: string[];
  initialIsAuthenticated?: boolean;
  currency: string;
}

export function CartWishlistProvider({
  children,
  initialCartItems = EMPTY_CART_ITEMS,
  initialWishlistIds = EMPTY_WISHLIST_IDS,
  initialIsAuthenticated = false,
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
  const [snapshotHydrated, setSnapshotHydrated] = React.useState(false);

  const itemsRef = React.useRef<HydratedCartItem[]>(items);
  React.useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const wishlistIdsRef = React.useRef<string[]>(wishlistIds);
  React.useEffect(() => {
    wishlistIdsRef.current = wishlistIds;
  }, [wishlistIds]);

  const isAuthenticatedRef = React.useRef<boolean>(isAuthenticated);
  React.useEffect(() => {
    isAuthenticatedRef.current = isAuthenticated;
  }, [isAuthenticated]);

  const mergeInFlightRef = React.useRef<Promise<void> | null>(null);
  const refreshInFlightRef = React.useRef<Promise<void> | null>(null);
  const inFlightCartRef = React.useRef<Set<string>>(new Set());
  const inFlightWishlistRef = React.useRef<Set<string>>(new Set());

  // Restore cached badge/items snapshot on mount so header badges never flash 0 across loads
  React.useEffect(() => {
    const hasServerInitialData =
      initialIsAuthenticated ||
      initialCartItems.length > 0 ||
      initialWishlistIds.length > 0;

    if (!hasServerInitialData) {
      const cached = readSessionSnapshot();
      if (cached) {
        itemsRef.current = cached.items;
        setItems(cached.items);
        setWishlistIds(cached.wishlistIds);
        setIsAuthenticated(cached.isAuthenticated);
      }
    }
    setSnapshotHydrated(true);
    // Intentionally run once on mount to avoid overwriting fresh state with cached snapshots
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist snapshot whenever live state changes (only after mount snapshot restore)
  React.useEffect(() => {
    if (!snapshotHydrated) return;
    writeSessionSnapshot({ items, wishlistIds, isAuthenticated });
  }, [snapshotHydrated, items, wishlistIds, isAuthenticated]);

  const hydrateGuestEntries = React.useCallback(async (entries: GuestCartEntry[]) => {
    if (entries.length === 0) {
      itemsRef.current = [];
      setItems([]);
      return;
    }

    const shouldShowLoading = itemsRef.current.length === 0;
    if (shouldShowLoading) {
      setIsLoadingCart(true);
    }

    const query = entries.map((e) => `${e.variant_id}:${e.quantity}`).join(",");
    try {
      const res = await fetch(`/api/cart?variants=${encodeURIComponent(query)}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { items?: HydratedCartItem[] };
      const hydrated = data.items ?? [];
      itemsRef.current = hydrated;
      setItems(hydrated);

      // Keep localStorage tidy with still-valid variants
      if (hydrated.length !== entries.length) {
        writeGuestCart(
          hydrated.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity }))
        );
      }
    } catch {
      // Ignore network hiccup
    } finally {
      if (shouldShowLoading) {
        setIsLoadingCart(false);
      }
    }
  }, []);

  const mergeGuestCartIntoServer = React.useCallback(async (): Promise<void> => {
    if (mergeInFlightRef.current) {
      return mergeInFlightRef.current;
    }

    const guestEntries = readGuestCart();
    if (guestEntries.length === 0) return;

    const runMerge = (async () => {
      const failedEntries: GuestCartEntry[] = [];
      const failureReasons: string[] = [];
      let latestServerItems: HydratedCartItem[] | null = null;

      for (const entry of guestEntries) {
        try {
          const res = await fetch("/api/cart", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              variant_id: entry.variant_id,
              quantity: entry.quantity,
            }),
          });

          const data = (await res.json().catch(() => ({}))) as {
            items?: HydratedCartItem[];
            error?: string;
          };

          if (res.ok) {
            if (Array.isArray(data.items)) {
              latestServerItems = data.items;
            }
          } else {
            failedEntries.push(entry);
            if (data.error) {
              failureReasons.push(data.error);
            }
          }
        } catch {
          failedEntries.push(entry);
        }
      }

      // Non-destructive: remove only successfully merged entries from localStorage
      writeGuestCart(failedEntries);

      if (latestServerItems) {
        setIsAuthenticated(true);
        itemsRef.current = latestServerItems;
        setItems(latestServerItems);
      }

      if (failedEntries.length > 0) {
        toast({
          variant: "warning",
          title:
            failedEntries.length === 1
              ? "1 guest cart item could not be merged"
              : `${failedEntries.length} guest cart items could not be merged`,
          description:
            failureReasons[0] ??
            "Some items hit current stock limits or are no longer available. Please review your cart.",
        });
      }
    })();

    mergeInFlightRef.current = runMerge;
    try {
      await runMerge;
    } finally {
      mergeInFlightRef.current = null;
    }
  }, [toast]);

  const refreshCart = React.useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }

    const runRefresh = (async () => {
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
              const nextItems = refreshedData.items ?? [];
              itemsRef.current = nextItems;
              setItems(nextItems);
              return;
            }
          }
          const nextItems = data.items ?? [];
          itemsRef.current = nextItems;
          setItems(nextItems);
        } else {
          setWishlistIds([]);
          const guestEntries = readGuestCart();
          if (guestEntries.length > 0) {
            await hydrateGuestEntries(guestEntries);
          } else {
            itemsRef.current = [];
            setItems([]);
          }
        }
      } catch {
        // Ignore transient refresh failure
      } finally {
        setIsLoadingCart(false);
        refreshInFlightRef.current = null;
      }
    })();

    refreshInFlightRef.current = runRefresh;
    return runRefresh;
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
      // Ignore transient refresh failure
    }
  }, []);

  // Non-blocking client hydration: reads local Supabase session first (zero network calls for empty-cart guests)
  React.useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let cancelled = false;

    const hydrateClientState = async () => {
      try {
        const supabase = createSupabaseBrowserClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (cancelled) return;

        if (!session) {
          setIsAuthenticated(false);
          setWishlistIds([]);
          const guestEntries = readGuestCart();
          if (guestEntries.length > 0) {
            await hydrateGuestEntries(guestEntries);
          } else {
            itemsRef.current = [];
            setItems([]);
          }
          return;
        }

        setIsAuthenticated(true);
        await Promise.all([refreshCart(), refreshWishlist()]);
      } catch {
        if (cancelled) return;
        const guestEntries = readGuestCart();
        if (guestEntries.length > 0) {
          await hydrateGuestEntries(guestEntries);
        }
      }
    };

    void hydrateClientState();

    return () => {
      cancelled = true;
    };
  }, [hydrateGuestEntries, refreshCart, refreshWishlist]);

  // Listen for live auth session sign-in / sign-out transitions
  React.useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createSupabaseBrowserClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") {
        setIsAuthenticated(true);
        void Promise.all([refreshCart(), refreshWishlist()]);
      } else if (event === "SIGNED_OUT") {
        setIsAuthenticated(false);
        setWishlistIds([]);
        const guestEntries = readGuestCart();
        if (guestEntries.length > 0) {
          void hydrateGuestEntries(guestEntries);
        } else {
          itemsRef.current = [];
          setItems([]);
        }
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
          title: "Service temporarily unavailable",
          description: "Shopping cart is temporarily unavailable. Please try again shortly.",
        });
        return false;
      }

      if (inFlightCartRef.current.has(variantId)) {
        return false;
      }
      inFlightCartRef.current.add(variantId);

      const safeQty = Math.max(1, Math.min(50, Math.floor(quantity)));

      try {
        if (isAuthenticatedRef.current) {
          try {
            const res = await fetch("/api/cart", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ variant_id: variantId, quantity: safeQty }),
            });
            const data = (await res.json().catch(() => ({}))) as {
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
            const nextItems = data.items ?? [];
            itemsRef.current = nextItems;
            setItems(nextItems);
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
              description: "Check your internet connection and try again.",
            });
            return false;
          }
        }

        // Guest cart: verify live availability/stock on server first, then re-read localStorage cleanly
        const snapshotEntries = readGuestCart();
        const snapshotExisting = snapshotEntries.find((e) => e.variant_id === variantId);
        const requestedQty = Math.min(50, (snapshotExisting?.quantity ?? 0) + safeQty);

        try {
          const probeRes = await fetch(
            `/api/cart?variants=${encodeURIComponent(`${variantId}:${requestedQty}`)}`,
            { cache: "no-store" }
          );
          if (!probeRes.ok) {
            toast({
              variant: "error",
              title: "Unable to add to cart",
              description: "Please try again.",
            });
            return false;
          }

          const probeData = (await probeRes.json().catch(() => ({}))) as {
            items?: HydratedCartItem[];
          };
          const matched = probeData.items?.[0];

          if (!matched || !matched.is_available) {
            toast({
              variant: "error",
              title: "Product unavailable",
              description: "This item has been removed or is no longer available.",
            });
            return false;
          }

          if (
            matched.track_inventory &&
            !matched.continue_selling_out_of_stock &&
            requestedQty > matched.stock_quantity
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

          // Re-read localStorage right before writing so concurrent tabs/actions are preserved
          const latestEntries = readGuestCart();
          const existsInStorage = latestEntries.some((e) => e.variant_id === variantId);
          const updatedEntries = existsInStorage
            ? latestEntries.map((e) =>
                e.variant_id === variantId ? { ...e, quantity: requestedQty } : e
              )
            : [...latestEntries, { variant_id: variantId, quantity: requestedQty }];

          writeGuestCart(updatedEntries);

          const mergedItem: HydratedCartItem = { ...matched, quantity: requestedQty };
          setItems((prev) => {
            const existsInState = prev.some((item) => item.variant_id === variantId);
            const nextItems = existsInState
              ? prev.map((item) => (item.variant_id === variantId ? mergedItem : item))
              : [...prev, mergedItem];
            itemsRef.current = nextItems;
            return nextItems;
          });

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
            description: "Check your internet connection and try again.",
          });
          return false;
        }
      } finally {
        inFlightCartRef.current.delete(variantId);
      }
    },
    [router, toast]
  );

  const updateCartQuantity = React.useCallback(
    async (variantId: string, quantity: number): Promise<boolean> => {
      if (!isSupabaseConfigured()) return false;
      if (inFlightCartRef.current.has(variantId)) return false;
      inFlightCartRef.current.add(variantId);

      const safeQty = Math.max(0, Math.min(50, Math.floor(quantity)));
      const previousItems = itemsRef.current;

      try {
        if (isAuthenticatedRef.current) {
          // Instant optimistic UI update
          const optimisticItems =
            safeQty <= 0
              ? previousItems.filter((item) => item.variant_id !== variantId)
              : previousItems.map((item) =>
                  item.variant_id === variantId ? { ...item, quantity: safeQty } : item
                );
          itemsRef.current = optimisticItems;
          setItems(optimisticItems);

          try {
            const res = await fetch("/api/cart", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ variant_id: variantId, quantity: safeQty }),
            });
            const data = (await res.json().catch(() => ({}))) as {
              items?: HydratedCartItem[];
              error?: string;
            };
            if (!res.ok) {
              itemsRef.current = previousItems;
              setItems(previousItems);
              toast({
                variant: "error",
                title: "Could not update quantity",
                description: data.error ?? "Requested quantity exceeds available stock.",
              });
              return false;
            }
            if (Array.isArray(data.items)) {
              itemsRef.current = data.items;
              setItems(data.items);
            }
            return true;
          } catch {
            itemsRef.current = previousItems;
            setItems(previousItems);
            toast({
              variant: "error",
              title: "Network error",
              description: "Unable to update cart right now. Please check your connection.",
            });
            return false;
          }
        }

        // Guest cart: instant optimistic UI update + localStorage sync + live stock verification
        const previousEntries = readGuestCart();
        if (safeQty <= 0) {
          const remainingEntries = previousEntries.filter((e) => e.variant_id !== variantId);
          const remainingItems = previousItems.filter((item) => item.variant_id !== variantId);
          writeGuestCart(remainingEntries);
          itemsRef.current = remainingItems;
          setItems(remainingItems);
          return true;
        }

        const existingItem = previousItems.find((i) => i.variant_id === variantId);
        // Allow stepping down smoothly when cart qty exceeded live stock (clamping to stock)
        const targetGuestQty =
          existingItem &&
          existingItem.track_inventory &&
          !existingItem.continue_selling_out_of_stock &&
          existingItem.stock_quantity > 0 &&
          safeQty > existingItem.stock_quantity &&
          safeQty < existingItem.quantity
            ? existingItem.stock_quantity
            : safeQty;

        if (
          existingItem &&
          existingItem.track_inventory &&
          !existingItem.continue_selling_out_of_stock &&
          targetGuestQty > existingItem.stock_quantity
        ) {
          toast({
            variant: "error",
            title: "Stock limit reached",
            description: `Only ${existingItem.stock_quantity} unit(s) available in stock.`,
          });
          return false;
        }

        const updatedEntries = previousEntries.some((e) => e.variant_id === variantId)
          ? previousEntries.map((e) =>
              e.variant_id === variantId ? { ...e, quantity: targetGuestQty } : e
            )
          : [...previousEntries, { variant_id: variantId, quantity: targetGuestQty }];

        const optimisticItems = previousItems.map((item) =>
          item.variant_id === variantId ? { ...item, quantity: targetGuestQty } : item
        );
        itemsRef.current = optimisticItems;
        setItems(optimisticItems);
        writeGuestCart(updatedEntries);

        try {
          const res = await fetch(
            `/api/cart?variants=${encodeURIComponent(`${variantId}:${targetGuestQty}`)}`,
            { cache: "no-store" }
          );
          if (!res.ok) {
            itemsRef.current = previousItems;
            setItems(previousItems);
            writeGuestCart(previousEntries);
            toast({ variant: "error", title: "Unable to update cart" });
            return false;
          }

          const data = (await res.json().catch(() => ({}))) as {
            items?: HydratedCartItem[];
          };
          const matched = data.items?.[0];

          if (!matched) {
            // Product/variant was deleted or unpublished — remove stale ghost item cleanly
            const cleanedEntries = readGuestCart().filter((e) => e.variant_id !== variantId);
            const cleanedItems = itemsRef.current.filter((item) => item.variant_id !== variantId);
            writeGuestCart(cleanedEntries);
            itemsRef.current = cleanedItems;
            setItems(cleanedItems);
            toast({
              variant: "warning",
              title: "Item removed from cart",
              description: "This product is no longer available.",
            });
            return false;
          }

          if (!matched.is_available) {
            itemsRef.current = previousItems;
            setItems(previousItems);
            writeGuestCart(previousEntries);
            toast({
              variant: "error",
              title: "Variant unavailable",
              description: "This item is no longer available.",
            });
            return false;
          }

          const finalQty =
            matched.track_inventory &&
            !matched.continue_selling_out_of_stock &&
            matched.stock_quantity > 0 &&
            targetGuestQty > matched.stock_quantity &&
            existingItem &&
            targetGuestQty < existingItem.quantity
              ? matched.stock_quantity
              : targetGuestQty;

          if (
            matched.track_inventory &&
            !matched.continue_selling_out_of_stock &&
            finalQty > matched.stock_quantity
          ) {
            itemsRef.current = previousItems;
            setItems(previousItems);
            writeGuestCart(previousEntries);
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

          if (finalQty !== targetGuestQty) {
            writeGuestCart(
              readGuestCart().map((e) =>
                e.variant_id === variantId ? { ...e, quantity: finalQty } : e
              )
            );
          }

          const reconciledItem: HydratedCartItem = { ...matched, quantity: finalQty };
          setItems((prev) => {
            const nextItems = prev.map((item) =>
              item.variant_id === variantId ? reconciledItem : item
            );
            itemsRef.current = nextItems;
            return nextItems;
          });
          return true;
        } catch {
          itemsRef.current = previousItems;
          setItems(previousItems);
          writeGuestCart(previousEntries);
          toast({
            variant: "error",
            title: "Network error",
            description: "Unable to update cart right now. Please check your connection.",
          });
          return false;
        }
      } finally {
        inFlightCartRef.current.delete(variantId);
      }
    },
    [toast]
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
          title: "Service temporarily unavailable",
          description: "Wishlist is temporarily unavailable. Please try again shortly.",
        });
        return false;
      }

      if (!isAuthenticatedRef.current) {
        const nextUrl =
          typeof window !== "undefined"
            ? `${window.location.pathname}${window.location.search}`
            : "/";
        toast({
          variant: "info",
          title: "Sign in to save items",
          description: "Create an account or sign in to keep your wishlist synced.",
          action: {
            label: "Sign in",
            onClick: () => router.push(`/login?next=${encodeURIComponent(nextUrl)}`),
          },
        });
        return false;
      }

      if (inFlightWishlistRef.current.has(productId)) {
        return false;
      }
      inFlightWishlistRef.current.add(productId);

      const currentlySaved = wishlistIdsRef.current.includes(productId);
      // Instant optimistic update
      const optimisticNext = currentlySaved
        ? wishlistIdsRef.current.filter((id) => id !== productId)
        : [productId, ...wishlistIdsRef.current];
      wishlistIdsRef.current = optimisticNext;
      setWishlistIds(optimisticNext);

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

        const data = (await res.json().catch(() => ({}))) as {
          productIds?: string[];
          error?: string;
        };
        if (!res.ok) {
          // Revert optimistic change
          setWishlistIds((prev) => {
            const reverted = currentlySaved
              ? [productId, ...prev.filter((id) => id !== productId)]
              : prev.filter((id) => id !== productId);
            wishlistIdsRef.current = reverted;
            return reverted;
          });
          toast({
            variant: "error",
            title: "Wishlist update failed",
            description: data.error ?? "Please try again.",
          });
          return false;
        }

        if (data.productIds) {
          wishlistIdsRef.current = data.productIds;
          setWishlistIds(data.productIds);
        }

        toast({
          variant: "success",
          title: currentlySaved ? "Removed from wishlist" : "Saved to wishlist",
          description: productName,
        });
        return true;
      } catch {
        setWishlistIds((prev) => {
          const reverted = currentlySaved
            ? [productId, ...prev.filter((id) => id !== productId)]
            : prev.filter((id) => id !== productId);
          wishlistIdsRef.current = reverted;
          return reverted;
        });
        toast({
          variant: "error",
          title: "Network error",
          description: "Unable to update wishlist. Check your connection.",
        });
        return false;
      } finally {
        inFlightWishlistRef.current.delete(productId);
      }
    },
    [router, toast]
  );

  const wishlistSet = React.useMemo(() => new Set(wishlistIds), [wishlistIds]);

  const isWishlisted = React.useCallback(
    (productId: string) => wishlistSet.has(productId),
    [wishlistSet]
  );

  const cartCount = React.useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items]
  );

  const productCardActionsValue = React.useMemo<ProductCardActionsContextValue>(
    () => ({
      currency,
      wishlistSet,
      addToCart,
      toggleWishlist,
    }),
    [currency, wishlistSet, addToCart, toggleWishlist]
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
      mergeGuestCart: mergeGuestCartIntoServer,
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
      mergeGuestCartIntoServer,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      toggleWishlist,
      isWishlisted,
    ]
  );

  return (
    <ProductCardActionsContext.Provider value={productCardActionsValue}>
      <CartWishlistContext.Provider value={value}>{children}</CartWishlistContext.Provider>
    </ProductCardActionsContext.Provider>
  );
}

export function useCartWishlist(): CartWishlistContextValue {
  const ctx = React.useContext(CartWishlistContext);
  if (!ctx) {
    throw new Error("useCartWishlist must be used within <CartWishlistProvider>.");
  }
  return ctx;
}

export function useProductCardActions(): ProductCardActionsContextValue {
  const ctx = React.useContext(ProductCardActionsContext);
  if (!ctx) {
    throw new Error("useProductCardActions must be used within <CartWishlistProvider>.");
  }
  return ctx;
}
