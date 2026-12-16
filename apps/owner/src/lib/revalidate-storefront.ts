import { randomUUID } from "node:crypto";
import {
  CATALOG_SYNC_CHANNEL,
  CATALOG_SYNC_EVENT,
  getServerEnv,
  getStoreUrl,
  type CatalogChangePayload,
  type CatalogChangeType,
} from "@spread/shared";

export interface RevalidateStorefrontParams {
  paths?: string[];
  productId?: string | null;
  productSlug?: string | null;
  previousProductSlug?: string | null;
  categorySlug?: string | null;
  status?: string | null;
  type?: "product" | "category" | "settings" | "inventory";
  changeType?: CatalogChangeType;
}

function resolveChangeType(params: RevalidateStorefrontParams): CatalogChangeType {
  if (params.changeType) return params.changeType;
  switch (params.type) {
    case "category":
      return "category_changed";
    case "settings":
      return "settings_updated";
    case "inventory":
      return "inventory_updated";
    case "product":
    default:
      return "product_updated";
  }
}

/**
 * Broadcasts a public-safe catalog synchronization event via Supabase Realtime
 * HTTP Broadcast API so all connected customer & owner sessions refresh immediately
 * without manual reload. Never includes `cost_price`, draft secrets, or PII.
 */
async function broadcastCatalogEvent(
  payload: CatalogChangePayload
): Promise<{ ok: boolean; reason?: string }> {
  const env = getServerEnv();
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    return { ok: false, reason: "Supabase service credentials not configured." };
  }

  const endpoint = `${env.supabaseUrl.replace(/\/+$/, "")}/realtime/v1/api/broadcast`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2000);

  try {
    const response = await fetch(endpoint, {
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

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      console.warn(
        `[owner:realtime] Broadcast returned ${response.status}: ${body || response.statusText}`
      );
      return { ok: false, reason: `HTTP ${response.status}` };
    }

    return { ok: true };
  } catch (err) {
    console.warn(
      "[owner:realtime] Broadcast skipped:",
      err instanceof Error ? err.message : String(err)
    );
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "Network error",
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function pingStorefrontRevalidate(
  params: RevalidateStorefrontParams
): Promise<{ ok: boolean; reason?: string }> {
  const env = getServerEnv();
  const secret = env.revalidationSecret;

  if (!secret) {
    return { ok: false, reason: "REVALIDATION_SECRET is not configured." };
  }

  const paths = new Set<string>(["/", "/shop", ...(params.paths ?? [])]);
  if (params.productSlug) {
    paths.add(`/product/${params.productSlug}`);
  }
  if (params.previousProductSlug) {
    paths.add(`/product/${params.previousProductSlug}`);
  }
  if (params.categorySlug) {
    paths.add(`/category/${params.categorySlug}`);
  }

  const productSlugs = [params.productSlug, params.previousProductSlug].filter(
    (s): s is string => Boolean(s && s.trim())
  );

  const endpoint = `${getStoreUrl()}/api/revalidate`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-revalidation-secret": secret,
      },
      body: JSON.stringify({
        paths: Array.from(paths),
        productSlug: params.productSlug ?? undefined,
        productSlugs: productSlugs.length > 0 ? productSlugs : undefined,
        categorySlug: params.categorySlug ?? undefined,
        type: params.type ?? "product",
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      console.warn(
        `[owner:revalidate] Storefront revalidation returned ${response.status}: ${body || response.statusText}`
      );
      return { ok: false, reason: `HTTP ${response.status}` };
    }

    return { ok: true };
  } catch (err) {
    console.warn(
      "[owner:revalidate] Storefront revalidation skipped (storefront unreachable):",
      err instanceof Error ? err.message : String(err)
    );
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "Network error",
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Purges the Storefront Next.js cache AND broadcasts a Supabase Realtime event
 * in parallel (bounded to 2s) so connected shoppers see creates, updates, price
 * changes, availability changes, and deletions immediately with zero manual reload.
 */
export async function revalidateStorefront(
  params: RevalidateStorefrontParams = {}
): Promise<{ ok: boolean; revalidated: boolean; broadcasted: boolean; reason?: string }> {
  if (typeof window !== "undefined") {
    return {
      ok: false,
      revalidated: false,
      broadcasted: false,
      reason: "Revalidation must only run on the server.",
    };
  }

  const payload: CatalogChangePayload = {
    id: randomUUID(),
    type: resolveChangeType(params),
    ...(params.productId ? { productId: params.productId } : {}),
    ...(params.productSlug ? { productSlug: params.productSlug } : {}),
    ...(params.previousProductSlug
      ? { previousProductSlug: params.previousProductSlug }
      : {}),
    ...(params.categorySlug ? { categorySlug: params.categorySlug } : {}),
    ...(params.status ? { status: params.status } : {}),
    ts: Date.now(),
  };

  // Run Storefront cache purge FIRST (or concurrently) — wait for revalidation before
  // broadcasting when possible so connected clients never refresh into a stale cache!
  const revalResult = await pingStorefrontRevalidate(params);
  const broadcastResult = await broadcastCatalogEvent(payload);

  return {
    ok: revalResult.ok || broadcastResult.ok,
    revalidated: revalResult.ok,
    broadcasted: broadcastResult.ok,
    reason: !revalResult.ok ? revalResult.reason : broadcastResult.reason,
  };
}
