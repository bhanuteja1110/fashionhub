import { timingSafeEqual } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { getServerEnv } from "@spread/shared";
import {
  STATIC_STOREFRONT_PATHS,
  STOREFRONT_REVALIDATE_PATHS,
} from "@/lib/revalidate-paths";

function secretsMatch(expected: string, provided: string): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const { revalidationSecret } = getServerEnv();
  const providedSecret = request.headers.get("x-revalidation-secret")?.trim() ?? "";

  if (!revalidationSecret || !secretsMatch(revalidationSecret, providedSecret)) {
    return NextResponse.json({ error: "Unauthorized revalidation request." }, { status: 401 });
  }

  let body: {
    paths?: string[];
    categorySlug?: string;
    productSlug?: string;
    categorySlugs?: string[];
    productSlugs?: string[];
    type?: string;
  } = {};

  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const pathsToRevalidate = new Set<string>([
    STOREFRONT_REVALIDATE_PATHS.home,
    STOREFRONT_REVALIDATE_PATHS.shop,
  ]);

  const productSlugsToRevalidate = new Set<string>();

  if (Array.isArray(body.paths)) {
    for (const p of body.paths) {
      if (typeof p === "string" && p.startsWith("/")) {
        pathsToRevalidate.add(p);
        const productMatch = p.match(/^\/product\/([^/?#]+)$/);
        if (productMatch?.[1]) {
          productSlugsToRevalidate.add(decodeURIComponent(productMatch[1]).trim());
        }
      }
    }
  } else if (!body.categorySlug && !body.productSlug && !body.categorySlugs && !body.productSlugs) {
    for (const staticPath of STATIC_STOREFRONT_PATHS) {
      pathsToRevalidate.add(staticPath);
    }
  }

  if (typeof body.categorySlug === "string" && body.categorySlug.trim()) {
    pathsToRevalidate.add(STOREFRONT_REVALIDATE_PATHS.category(body.categorySlug.trim()));
  }

  if (Array.isArray(body.categorySlugs)) {
    for (const slug of body.categorySlugs) {
      if (typeof slug === "string" && slug.trim()) {
        pathsToRevalidate.add(STOREFRONT_REVALIDATE_PATHS.category(slug.trim()));
      }
    }
  }

  if (typeof body.productSlug === "string" && body.productSlug.trim()) {
    const cleanSlug = body.productSlug.trim();
    pathsToRevalidate.add(STOREFRONT_REVALIDATE_PATHS.product(cleanSlug));
    productSlugsToRevalidate.add(cleanSlug);
  }

  if (Array.isArray(body.productSlugs)) {
    for (const slug of body.productSlugs) {
      if (typeof slug === "string" && slug.trim()) {
        const cleanSlug = slug.trim();
        pathsToRevalidate.add(STOREFRONT_REVALIDATE_PATHS.product(cleanSlug));
        productSlugsToRevalidate.add(cleanSlug);
      }
    }
  }

  const tagsToRevalidate = new Set<string>([
    "store-settings",
    "categories",
    "products",
  ]);

  for (const slug of productSlugsToRevalidate) {
    if (slug) {
      tagsToRevalidate.add(`product:${slug}`);
    }
  }

  for (const tag of tagsToRevalidate) {
    revalidateTag(tag);
  }

  for (const path of pathsToRevalidate) {
    revalidatePath(path);
  }

  // Always purge dynamic product/category templates and sitemap so deletes,
  // renames, price edits, and inventory changes never serve stale ISR entries.
  revalidatePath("/product/[slug]", "page");
  revalidatePath("/category/[slug]", "page");
  revalidatePath("/sitemap.xml");

  return NextResponse.json(
    {
      revalidated: true,
      tags: Array.from(tagsToRevalidate),
      paths: Array.from(pathsToRevalidate),
      timestamp: new Date().toISOString(),
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
