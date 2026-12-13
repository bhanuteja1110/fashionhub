import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured } from "@spread/shared";
import { getRequestSupabaseClient, getSafeErrorMessage } from "@/lib/supabase-helpers";
import { getUserWishlistIds, getUserWishlistProducts } from "@/lib/storefront-data";

const wishlistPayloadSchema = z.object({
  product_id: z.string().uuid("Invalid product identifier."),
});

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { authenticated: false, productIds: [], products: [] },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = await getRequestSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { authenticated: false, productIds: [], products: [] },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { authenticated: false, productIds: [], products: [] },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const includeProducts = request.nextUrl.searchParams.get("include") === "products";
  const productIds = await getUserWishlistIds(user.id);
  const products = includeProducts ? await getUserWishlistProducts(user.id) : [];

  return NextResponse.json(
    { authenticated: true, productIds, products },
    { headers: PRIVATE_NO_STORE_HEADERS }
  );
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Store backend is not configured yet." },
      { status: 503 }
    );
  }

  const supabase = await getRequestSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Store backend unavailable." }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Please sign in to save items to your wishlist." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const parsed = wishlistPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid product ID." },
      { status: 400 }
    );
  }

  // Ensure user's wishlist exists
  let { data: wishlist } = await supabase
    .from("wishlists")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!wishlist) {
    const { data: created, error: createError } = await supabase
      .from("wishlists")
      .insert({ user_id: user.id })
      .select("id")
      .single();

    if (createError) {
      return NextResponse.json(
        { error: getSafeErrorMessage(createError, "Unable to initialize wishlist.") },
        { status: 400 }
      );
    }
    wishlist = created;
  }

  const { error: insertError } = await supabase.from("wishlist_items").upsert(
    {
      wishlist_id: wishlist.id,
      product_id: parsed.data.product_id,
    },
    { onConflict: "wishlist_id,product_id", ignoreDuplicates: true }
  );

  if (insertError) {
    return NextResponse.json(
      { error: getSafeErrorMessage(insertError, "Unable to save to wishlist.") },
      { status: 400 }
    );
  }

  const productIds = await getUserWishlistIds(user.id);
  return NextResponse.json({ productIds });
}

export async function DELETE(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Store backend is not configured yet." },
      { status: 503 }
    );
  }

  const supabase = await getRequestSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Store backend unavailable." }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  let productId = request.nextUrl.searchParams.get("product_id")?.trim() ?? "";
  if (!productId) {
    try {
      const body = (await request.json()) as { product_id?: string };
      productId = body.product_id ?? "";
    } catch {
      // ignore
    }
  }

  const parsed = wishlistPayloadSchema.safeParse({ product_id: productId });
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid product_id is required." }, { status: 400 });
  }

  const { data: wishlist } = await supabase
    .from("wishlists")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (wishlist) {
    await supabase
      .from("wishlist_items")
      .delete()
      .eq("wishlist_id", wishlist.id)
      .eq("product_id", parsed.data.product_id);
  }

  const productIds = await getUserWishlistIds(user.id);
  return NextResponse.json({ productIds });
}
