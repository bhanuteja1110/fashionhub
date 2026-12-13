import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@spread/shared";
import { getProductsBySlugs } from "@/lib/storefront-data";

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ products: [] });
  }

  const raw = request.nextUrl.searchParams.get("slugs") ?? "";
  const slugs = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12);

  if (slugs.length === 0) {
    return NextResponse.json({ products: [] });
  }

  const products = await getProductsBySlugs(slugs);
  return NextResponse.json(
    { products },
    {
      headers: {
        "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30",
      },
    }
  );
}
