import { randomUUID } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import {
  CATALOG_SYNC_CHANNEL,
  CATALOG_SYNC_EVENT,
  getServerEnv,
  type CatalogChangePayload,
  type CatalogChangeType,
} from "@spread/shared";

/**
 * Purges local Storefront Next.js caches and broadcasts a Realtime catalog-sync
 * event after storefront-originated stock changes (checkout, cancel, payment fail).
 */
export async function syncLocalCatalogChange(
  type: CatalogChangeType = "inventory_updated"
): Promise<void> {
  try {
    revalidateTag("products");
    revalidateTag("categories");
    revalidatePath("/");
    revalidatePath("/shop");
    revalidatePath("/product/[slug]", "page");
    revalidatePath("/category/[slug]", "page");
  } catch (err) {
    console.warn("[storefront:sync] Local revalidation skipped:", err);
  }

  const env = getServerEnv();
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) return;

  const payload: CatalogChangePayload = {
    id: randomUUID(),
    type,
    ts: Date.now(),
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);
  try {
    await fetch(`${env.supabaseUrl.replace(/\/+$/, "")}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: env.supabaseServiceRoleKey,
        Authorization: `Bearer ${env.supabaseServiceRoleKey}`,
      },
      body: JSON.stringify({
        messages: [
          {
            topic: CATALOG_SYNC_CHANNEL,
            event: CATALOG_SYNC_EVENT,
            payload,
          },
        ],
      }),
      signal: controller.signal,
    });
  } catch {
    // Non-fatal: local cache was already invalidated
  } finally {
    clearTimeout(timeout);
  }
}
