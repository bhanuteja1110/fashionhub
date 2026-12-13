import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  createSupabaseAdminClient,
  isPartialCodOrder,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
} from "@spread/shared";
import { getRequestSupabaseClient, getSafeErrorMessage } from "@/lib/supabase-helpers";
import { syncLocalCatalogChange } from "@/lib/catalog-sync-server";
import {
  GUEST_ORDER_COOKIE_NAME,
  verifyGuestOrderFromCookieValue,
} from "@/lib/guest-order-access";

const failSchema = z.object({
  order_id: z.string().uuid(),
  gateway_payment_id: z.string().trim().optional().nullable(),
  reason: z.string().trim().max(300).optional(),
});

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured() || !isSupabaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Payment service is not configured." },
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const parsed = failSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid order_id is required." }, { status: 400 });
  }

  const guestAccess = !user
    ? verifyGuestOrderFromCookieValue(
        request.cookies.get(GUEST_ORDER_COOKIE_NAME)?.value,
        parsed.data.order_id
      )
    : null;

  const authorizedUserId = user?.id ?? guestAccess?.userId ?? null;
  if (!authorizedUserId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const orderLookupClient = user ? supabase : admin;

  // Confirm order belongs to the authorized customer and is eligible for online payment failure
  const { data: order } = await orderLookupClient
    .from("orders")
    .select("id, payment_method, cod_advance_amount, order_status, payment_status")
    .eq("id", parsed.data.order_id)
    .eq("user_id", authorizedUserId)
    .maybeSingle();

  if (!order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  if (order.payment_method !== "razorpay" && !isPartialCodOrder(order)) {
    return NextResponse.json(
      { error: "Payment failure reporting is only valid for online or Partial COD advance orders." },
      { status: 400 }
    );
  }

  if (order.payment_status === "paid" || order.payment_status === "partially_paid") {
    return NextResponse.json(
      { error: "Cannot mark an already paid or advance-verified order as failed." },
      { status: 400 }
    );
  }

  if (order.order_status !== "pending") {
    return NextResponse.json(
      { error: "Only pending orders awaiting payment can be marked as failed." },
      { status: 400 }
    );
  }

  const { data, error } = await admin.rpc("mark_payment_failed_transactional", {
    p_order_id: parsed.data.order_id,
    p_gateway_payment_id: parsed.data.gateway_payment_id ?? null,
    p_reason: parsed.data.reason || "Online payment cancelled or failed by customer",
  });

  if (error) {
    return NextResponse.json(
      { error: getSafeErrorMessage(error, "Unable to update payment failure status.") },
      { status: 400 }
    );
  }

  await syncLocalCatalogChange("inventory_updated");

  return NextResponse.json({ result: data });
}
