import { after, NextResponse } from "next/server";
import {
  canTransitionOrderStatus,
  orderStatusUpdateSchema,
  sendOrderDeliveredNotification,
  sendOrderShippedNotification,
} from "@spread/shared";
import { requireOwnerOrStaffApi } from "@/lib/owner-auth";
import { revalidateStorefront } from "@/lib/revalidate-storefront";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwnerOrStaffApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = orderStatusUpdateSchema.safeParse({
    ...body,
    order_id: id,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid status update request." },
      { status: 400 }
    );
  }

  const { new_status, note, courier_name, tracking_number } = parsed.data;

  // Read current order before updating to validate transition & grab snapshot data for email
  const { data: order } = await auth.supabase
    .from("orders")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  if (!canTransitionOrderStatus(order.order_status, new_status)) {
    return NextResponse.json(
      {
        error: `Cannot transition order from "${order.order_status}" to "${new_status}".`,
      },
      { status: 400 }
    );
  }

  const { data: result, error: rpcError } = await auth.supabase.rpc(
    "update_order_status_transactional",
    {
      p_order_id: id,
      p_new_status: new_status,
      p_note: note ?? null,
      p_courier_name: courier_name ?? null,
      p_tracking_number: tracking_number ?? null,
      p_actor_id: auth.session.user.id,
    }
  );

  if (rpcError || !result) {
    const httpStatus = rpcError?.code === "42501" ? 403 : 400;
    const message =
      rpcError?.code === "42501" || rpcError?.code === "P0001" || rpcError?.code === "22023"
        ? rpcError.message
        : "Unable to update order status. Please check order payment state and try again.";
    return NextResponse.json({ error: message }, { status: httpStatus });
  }

  // Prepare customer notification & storefront inventory revalidation safely inside after()
  let notificationTask: (() => Promise<unknown>) | null = null;

  if (order.customer_email_snapshot && (new_status === "shipped" || new_status === "delivered")) {
    const { data: settings } = await auth.supabase
      .from("store_settings")
      .select("store_name, currency")
      .limit(1)
      .maybeSingle();

    const basePayload = {
      orderNumber: order.order_number,
      customerName: order.customer_name_snapshot,
      customerEmail: order.customer_email_snapshot,
      totalAmount: order.total_amount,
      currency: settings?.currency || "INR",
      paymentMethod: order.payment_method,
      storeName: settings?.store_name || "Famous Fashion Hub",
    };

    if (new_status === "shipped") {
      const shippedPayload = {
        ...basePayload,
        courierName: courier_name || order.courier_name,
        trackingNumber: tracking_number || order.tracking_number,
      };
      notificationTask = () => sendOrderShippedNotification(shippedPayload);
    } else if (new_status === "delivered") {
      notificationTask = () => sendOrderDeliveredNotification(basePayload);
    }
  }

  const stockRestored = Boolean(result.stock_restored);
  if (stockRestored) {
    await revalidateStorefront({
      type: "inventory",
      changeType: "inventory_updated",
    });
  }

  if (notificationTask) {
    after(async () => {
      try {
        await notificationTask();
      } catch (err) {
        console.error("[owner/api/orders/[id]/status] Notification failed:", err);
      }
    });
  }

  return NextResponse.json({ result });
}
