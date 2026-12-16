import { NextResponse, type NextRequest } from "next/server";
import {
  cancelOrderSchema,
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
} from "@spread/shared";
import { getRequestSupabaseClient, getSafeErrorMessage } from "@/lib/supabase-helpers";
import { syncLocalCatalogChange } from "@/lib/catalog-sync-server";
import {
  GUEST_ORDER_COOKIE_NAME,
  verifyGuestOrderFromCookieValue,
} from "@/lib/guest-order-access";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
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

  const { id } = await context.params;
  let rawBody: Record<string, unknown> = {};
  try {
    rawBody = (await request.json()) as Record<string, unknown>;
  } catch {
    rawBody = {};
  }

  const parsed = cancelOrderSchema.safeParse({
    order_id: id,
    reason:
      typeof rawBody.reason === "string" && rawBody.reason.trim().length > 0
        ? rawBody.reason
        : "Cancelled by customer",
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid cancellation request." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const guestAccess = !user
    ? verifyGuestOrderFromCookieValue(
        request.cookies.get(GUEST_ORDER_COOKIE_NAME)?.value,
        parsed.data.order_id
      )
    : null;

  if (!user && !guestAccess) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  if (user) {
    const { data, error } = await supabase.rpc("update_order_status_transactional", {
      p_order_id: parsed.data.order_id,
      p_new_status: "cancelled",
      p_note: parsed.data.reason,
      p_actor_id: user.id,
    });

    if (error) {
      return NextResponse.json(
        { error: getSafeErrorMessage(error, "Unable to cancel this order.") },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    await syncLocalCatalogChange("inventory_updated");
    return NextResponse.json({ result: data }, { headers: PRIVATE_NO_STORE_HEADERS });
  }

  if (!isSupabaseAdminConfigured() || !guestAccess) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: guestOrder } = await admin
    .from("orders")
    .select("id, user_id, order_status")
    .eq("id", parsed.data.order_id)
    .eq("user_id", guestAccess.userId)
    .maybeSingle();

  if (!guestOrder) {
    return NextResponse.json(
      { error: "Order not found." },
      { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  if (guestOrder.order_status !== "pending" && guestOrder.order_status !== "confirmed") {
    return NextResponse.json(
      { error: "This order can no longer be cancelled online." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { data, error } = await admin.rpc("update_order_status_transactional", {
    p_order_id: parsed.data.order_id,
    p_new_status: "cancelled",
    p_note: parsed.data.reason,
    p_actor_id: guestAccess.userId,
  });

  if (error) {
    return NextResponse.json(
      { error: getSafeErrorMessage(error, "Unable to cancel this order.") },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  await syncLocalCatalogChange("inventory_updated");

  return NextResponse.json({ result: data }, { headers: PRIVATE_NO_STORE_HEADERS });
}
