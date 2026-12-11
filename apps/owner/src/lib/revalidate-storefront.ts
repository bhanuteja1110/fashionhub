import { getServerEnv, getStoreUrl } from "@spread/shared";

export interface RevalidateStorefrontParams {
  paths?: string[];
  productSlug?: string | null;
  categorySlug?: string | null;
  type?: "product" | "category" | "settings" | "inventory";
}

/**
 * Non-blocking cache revalidation ping to the Famous Fashion Hub Storefront (`POST /api/revalidate`).
 * Never crashes owner operations if the storefront is offline or `REVALIDATION_SECRET` is unset.
 */
export async function revalidateStorefront(
  params: RevalidateStorefrontParams = {}
): Promise<{ ok: boolean; reason?: string }> {
  if (typeof window !== "undefined") {
    return { ok: false, reason: "Revalidation must only run on the server." };
  }

  const env = getServerEnv();
  const secret = env.revalidationSecret;

  if (!secret) {
    return { ok: false, reason: "REVALIDATION_SECRET is not configured." };
  }

  const paths = new Set<string>(["/", "/shop", ...(params.paths ?? [])]);
  if (params.productSlug) {
    paths.add(`/product/${params.productSlug}`);
  }
  if (params.categorySlug) {
    paths.add(`/category/${params.categorySlug}`);
  }

  const endpoint = `${getStoreUrl()}/api/revalidate`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);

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
