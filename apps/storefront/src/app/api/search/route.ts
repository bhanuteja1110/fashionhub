import { NextResponse, type NextRequest } from "next/server";
import {
  buildRateLimitHeaders,
  createRateLimiter,
  getClientIp,
  isSupabaseConfigured,
} from "@spread/shared";
import { getActiveCategories, getPublishedProducts } from "@/lib/storefront-data";

const searchRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
});

export async function GET(request: NextRequest) {
  const rateLimit = searchRateLimiter.check(`search:${getClientIp(request)}`);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many search requests. Please slow down and try again." },
      { status: 429, headers: buildRateLimitHeaders(rateLimit) }
    );
  }

  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ products: [], categories: [], configured: false });
  }

  if (!q) {
    const categories = await getActiveCategories();
    return NextResponse.json(
      {
        products: [],
        categories: categories.slice(0, 6),
        configured: true,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
        },
      }
    );
  }

  const [catalog, allCategories] = await Promise.all([
    getPublishedProducts({ q, page: 1, pageSize: 6, sort: "recommended" }),
    getActiveCategories(),
  ]);

  const lowerQ = q.toLowerCase();
  const matchedCategories = allCategories
    .filter(
      (cat) =>
        cat.name.toLowerCase().includes(lowerQ) ||
        (cat.description ?? "").toLowerCase().includes(lowerQ)
    )
    .slice(0, 4);

  return NextResponse.json(
    {
      products: catalog.products,
      categories: matchedCategories,
      total: catalog.total,
      configured: true,
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30",
      },
    }
  );
}
