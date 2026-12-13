"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  CATALOG_SYNC_CHANNEL,
  CATALOG_SYNC_DOM_EVENT,
  CATALOG_SYNC_EVENT,
  type CatalogChangePayload,
} from "@spread/shared/domain";
import { isSupabaseConfigured } from "@spread/shared/env";
import { createSupabaseBrowserClient } from "@spread/shared/supabase";
import { useCartWishlist } from "./cart-wishlist-provider";

const DEBOUNCE_MS = 220;
const VISIBILITY_RESYNC_MS = 20_000;

/**
 * Subscribes to live catalog updates via Supabase Realtime (Broadcast + Postgres Changes)
 * so product creations, deletions, price changes, image updates, availability changes,
 * and category updates synchronize across all connected Customer sessions automatically
 * without manual page refreshes.
 */
export function CatalogRealtimeSync() {
  const router = useRouter();
  const pathname = usePathname();
  const { refreshCart, cartCount } = useCartWishlist();

  const routerRef = React.useRef(router);
  const pathnameRef = React.useRef(pathname);
  const refreshCartRef = React.useRef(refreshCart);
  const cartCountRef = React.useRef(cartCount);

  React.useEffect(() => {
    routerRef.current = router;
    pathnameRef.current = pathname;
    refreshCartRef.current = refreshCart;
    cartCountRef.current = cartCount;
  }, [router, pathname, refreshCart, cartCount]);

  React.useEffect(() => {
    if (!isSupabaseConfigured()) return;

    let disposed = false;
    let channel: ReturnType<ReturnType<typeof createSupabaseBrowserClient>["channel"]> | null =
      null;
    const seenIds = new Set<string>();
    let debounceTimer: number | null = null;
    let connectTimer: number | null = null;
    let idleCallbackId: number | null = null;
    let pendingPayload: CatalogChangePayload | null = null;
    let hasSubscribedOnce = false;
    let hiddenAt: number | null = null;

    const flushSync = () => {
      debounceTimer = null;
      const detail = pendingPayload ?? {
        id: `sync-${Date.now()}`,
        type: "product_updated" as const,
        ts: Date.now(),
      };
      pendingPayload = null;

      // Refresh current Server Component route cleanly in-place (no full reload)
      routerRef.current.refresh();

      // Refresh live cart whenever items exist or on cart/checkout routes
      const currentPath = pathnameRef.current ?? "";
      const isCartOrCheckout =
        currentPath.startsWith("/cart") || currentPath.startsWith("/checkout");
      if (cartCountRef.current > 0 || isCartOrCheckout) {
        void refreshCartRef.current();
      }

      // Notify client-only widgets (Recently Viewed, Search Modal, etc.)
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(CATALOG_SYNC_DOM_EVENT, { detail }));
      }
    };

    const scheduleSync = (payload: CatalogChangePayload) => {
      if (payload.id && seenIds.has(payload.id)) {
        return;
      }
      if (payload.id) {
        seenIds.add(payload.id);
        if (seenIds.size > 100) {
          const oldest = seenIds.values().next().value;
          if (oldest) seenIds.delete(oldest);
        }
      }

      pendingPayload = payload;
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(flushSync, DEBOUNCE_MS);
    };

    const connectRealtime = () => {
      if (disposed) return;
      const supabase = createSupabaseBrowserClient();
      channel = supabase
        .channel(CATALOG_SYNC_CHANNEL, {
          config: { broadcast: { self: false } },
        })
        .on("broadcast", { event: CATALOG_SYNC_EVENT }, ({ payload }) => {
          const data = (payload ?? {}) as Partial<CatalogChangePayload>;
          scheduleSync({
            id: typeof data.id === "string" ? data.id : `bc-${Date.now()}`,
            type: data.type ?? "product_updated",
            productId: data.productId,
            productSlug: data.productSlug,
            previousProductSlug: data.previousProductSlug,
            categorySlug: data.categorySlug,
            status: data.status,
            ts: typeof data.ts === "number" ? data.ts : Date.now(),
          });
        })
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "products" },
          (change) => {
            const record = (change.new || change.old || {}) as Record<string, unknown>;
            const type =
              change.eventType === "DELETE"
                ? "product_deleted"
                : change.eventType === "INSERT"
                  ? "product_created"
                  : "product_updated";
            scheduleSync({
              id: `pg-prod-${change.commit_timestamp ?? Date.now()}-${String(record.id ?? "")}`,
              type,
              productId: typeof record.id === "string" ? record.id : undefined,
              productSlug: typeof record.slug === "string" ? record.slug : undefined,
              ts: Date.now(),
            });
          }
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "product_variants" },
          (change) => {
            const record = (change.new || change.old || {}) as Record<string, unknown>;
            scheduleSync({
              id: `pg-var-${change.commit_timestamp ?? Date.now()}-${String(record.id ?? "")}`,
              type: "inventory_updated",
              productId: typeof record.product_id === "string" ? record.product_id : undefined,
              ts: Date.now(),
            });
          }
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "product_images" },
          (change) => {
            const record = (change.new || change.old || {}) as Record<string, unknown>;
            scheduleSync({
              id: `pg-img-${change.commit_timestamp ?? Date.now()}-${String(record.id ?? "")}`,
              type: "product_updated",
              productId: typeof record.product_id === "string" ? record.product_id : undefined,
              ts: Date.now(),
            });
          }
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "categories" },
          (change) => {
            const record = (change.new || change.old || {}) as Record<string, unknown>;
            scheduleSync({
              id: `pg-cat-${change.commit_timestamp ?? Date.now()}-${String(record.id ?? "")}`,
              type: "category_changed",
              categorySlug: typeof record.slug === "string" ? record.slug : undefined,
              ts: Date.now(),
            });
          }
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            if (hasSubscribedOnce) {
              // Reconnected after a network interruption — catch up on missed updates
              scheduleSync({
                id: `reconnect-${Date.now()}`,
                type: "product_updated",
                ts: Date.now(),
              });
            }
            hasSubscribedOnce = true;
          }
        });
    };

    // Defer WebSocket setup until main thread is idle so initial LCP & hydration stay fast
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === "function") {
      idleCallbackId = win.requestIdleCallback(connectRealtime, { timeout: 1500 });
    } else {
      connectTimer = window.setTimeout(connectRealtime, 900);
    }

    const handleOnline = () => {
      scheduleSync({
        id: `online-${Date.now()}`,
        type: "product_updated",
        ts: Date.now(),
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
      } else if (
        document.visibilityState === "visible" &&
        hiddenAt !== null &&
        Date.now() - hiddenAt >= VISIBILITY_RESYNC_MS
      ) {
        hiddenAt = null;
        scheduleSync({
          id: `visible-${Date.now()}`,
          type: "product_updated",
          ts: Date.now(),
        });
      }
    };

    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      disposed = true;
      if (idleCallbackId !== null && typeof win.cancelIdleCallback === "function") {
        win.cancelIdleCallback(idleCallbackId);
      }
      if (connectTimer !== null) {
        window.clearTimeout(connectTimer);
      }
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (channel) {
        const supabase = createSupabaseBrowserClient();
        void supabase.removeChannel(channel);
      }
    };
  }, []);

  return null;
}
