import { NextResponse, type NextRequest } from "next/server";
import {
  addToCartSchema,
  isSupabaseConfigured,
  updateCartItemSchema,
} from "@spread/shared";
import {
  getPublicSupabaseClient,
  getRequestSupabaseClient,
  getSafeErrorMessage,
} from "@/lib/supabase-helpers";
import { getUserCart, hydrateVariantsForCart } from "@/lib/storefront-data";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        authenticated: false,
        items: [],
        count: 0,
        configured: false,
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = await getRequestSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      {
        authenticated: false,
        items: [],
        count: 0,
        configured: false,
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const items = await getUserCart(user.id);
    const count = items.reduce((sum, item) => sum + item.quantity, 0);
    return NextResponse.json(
      {
        authenticated: true,
        items,
        count,
        configured: true,
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  // Optional guest cart hydration: ?variants=<uuid>:<qty>,<uuid>:<qty>
  const variantsParam = request.nextUrl.searchParams.get("variants")?.trim();
  if (variantsParam) {
    const publicClient = getPublicSupabaseClient();
    if (publicClient) {
      const entries = variantsParam
        .split(",")
        .map((pair) => {
          const [variantId, rawQty] = pair.split(":");
          const quantity = Number.parseInt(rawQty ?? "1", 10);
          return {
            variant_id: variantId?.trim() ?? "",
            quantity: Number.isFinite(quantity) && quantity > 0 ? Math.min(50, quantity) : 1,
          };
        })
        .filter((e) => UUID_REGEX.test(e.variant_id))
        .slice(0, 30);

      const items = await hydrateVariantsForCart(publicClient, entries);
      const count = items.reduce((sum, item) => sum + item.quantity, 0);
      return NextResponse.json(
        {
          authenticated: false,
          items,
          count,
          configured: true,
        },
        { headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
  }

  return NextResponse.json(
    {
      authenticated: false,
      items: [],
      count: 0,
      configured: true,
    },
    { headers: PRIVATE_NO_STORE_HEADERS }
  );
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Store backend is not configured yet." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = await getRequestSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Store backend unavailable." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const parsed = addToCartSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid cart item data." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { data, error } = await supabase.rpc("upsert_cart_item_transactional", {
    p_user_id: user.id,
    p_variant_id: parsed.data.variant_id,
    p_quantity: parsed.data.quantity,
    p_mode: "add",
  });

  if (error) {
    return NextResponse.json(
      { error: getSafeErrorMessage(error, "Unable to add item to cart.") },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const items = await getUserCart(user.id);
  const count = items.reduce((sum, item) => sum + item.quantity, 0);

  return NextResponse.json({ result: data, items, count }, { headers: PRIVATE_NO_STORE_HEADERS });
}

export async function PATCH(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Store backend is not configured yet." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = await getRequestSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Store backend unavailable." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const parsed = updateCartItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid cart update." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { data, error } = await supabase.rpc("upsert_cart_item_transactional", {
    p_user_id: user.id,
    p_variant_id: parsed.data.variant_id,
    p_quantity: parsed.data.quantity,
    p_mode: "set",
  });

  if (error) {
    return NextResponse.json(
      { error: getSafeErrorMessage(error, "Unable to update cart quantity.") },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const items = await getUserCart(user.id);
  const count = items.reduce((sum, item) => sum + item.quantity, 0);

  return NextResponse.json({ result: data, items, count }, { headers: PRIVATE_NO_STORE_HEADERS });
}

export async function DELETE(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Store backend is not configured yet." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = await getRequestSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Store backend unavailable." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const variantIdParam = request.nextUrl.searchParams.get("variant_id")?.trim();

  if (variantIdParam) {
    if (!UUID_REGEX.test(variantIdParam)) {
      return NextResponse.json(
        { error: "Invalid variant ID." },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const { error } = await supabase.rpc("upsert_cart_item_transactional", {
      p_user_id: user.id,
      p_variant_id: variantIdParam,
      p_quantity: 0,
      p_mode: "set",
    });

    if (error) {
      return NextResponse.json(
        { error: getSafeErrorMessage(error, "Unable to remove item from cart.") },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
  } else {
    const { data: cart } = await supabase
      .from("carts")
      .select("id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (cart) {
      await supabase.from("cart_items").delete().eq("cart_id", cart.id);
    }
  }

  const items = await getUserCart(user.id);
  const count = items.reduce((sum, item) => sum + item.quantity, 0);

  return NextResponse.json({ items, count }, { headers: PRIVATE_NO_STORE_HEADERS });
}
