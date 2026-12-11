import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@spread/shared";
import { getActiveCategories, getPublishedProducts } from "@/lib/storefront-data";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ products: [], categories: [], configured: false });
  }

  if (!q) {
    const categories = await getActiveCategories();
    return NextResponse.json({
      products: [],
      categories: categories.slice(0, 6),
      configured: true,
    });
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

  return NextResponse.json({
    products: catalog.products,
    categories: matchedCategories,
    total: catalog.total,
    configured: true,
  });
}
