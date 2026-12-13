import { NextResponse, type NextRequest } from "next/server";
import { cancelOrderSchema, isSupabaseConfigured } from "@spread/shared";
import { getRequestSupabaseClient, getSafeErrorMessage } from "@/lib/supabase-helpers";
import { syncLocalCatalogChange } from "@/lib/catalog-sync-server";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Store backend is not configured yet." }, { status: 503 });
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
      { status: 400 }
    );
  }

  const { data, error } = await supabase.rpc("update_order_status_transactional", {
    p_order_id: parsed.data.order_id,
    p_new_status: "cancelled",
    p_note: parsed.data.reason,
    p_actor_id: user.id,
  });

  if (error) {
    return NextResponse.json(
      { error: getSafeErrorMessage(error, "Unable to cancel this order.") },
      { status: 400 }
    );
  }

  await syncLocalCatalogChange("inventory_updated");

  return NextResponse.json({ result: data });
}
