"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  CATALOG_SYNC_CHANNEL,
  CATALOG_SYNC_EVENT,
  createSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@spread/shared";

const DEBOUNCE_MS = 350;

/**
 * Keeps open Owner Dashboard tabs synchronized when stock changes from customer
 * orders or when another owner session adds/updates/deletes products or categories.
 * Avoids interrupting active product create/edit forms.
 */
export function OwnerRealtimeSync() {
  const router = useRouter();
  const pathname = usePathname();
  const routerRef = React.useRef(router);
  const pathnameRef = React.useRef(pathname);

  React.useEffect(() => {
    routerRef.current = router;
    pathnameRef.current = pathname;
  }, [router, pathname]);

  React.useEffect(() => {
    if (!isSupabaseConfigured()) return;

    const supabase = createSupabaseBrowserClient();
    let timer: number | null = null;

    const scheduleRefresh = () => {
      const currentPath = pathnameRef.current ?? "";
      // Never interrupt unsaved edits while inside product creation/editing or settings forms
      if (
        currentPath.startsWith("/products/new") ||
        currentPath.endsWith("/edit") ||
        currentPath.startsWith("/settings")
      ) {
        return;
      }
      if (timer !== null) {
        window.clearTimeout(timer);
      }
      timer = window.setTimeout(() => {
        timer = null;
        routerRef.current.refresh();
      }, DEBOUNCE_MS);
    };

    const channel = supabase
      .channel(CATALOG_SYNC_CHANNEL)
      .on("broadcast", { event: CATALOG_SYNC_EVENT }, scheduleRefresh)
      .subscribe();

    return () => {
      if (timer !== null) {
        window.clearTimeout(timer);
      }
      void supabase.removeChannel(channel);
    };
  }, []);

  return null;
}
