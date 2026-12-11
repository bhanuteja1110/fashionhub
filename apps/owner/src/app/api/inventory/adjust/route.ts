import { after, NextResponse } from "next/server";
import {
  inventoryAdjustmentSchema,
  sendLowStockOwnerAlert,
} from "@spread/shared";
import { requireOwnerApi } from "@/lib/owner-auth";
import { revalidateStorefront } from "@/lib/revalidate-storefront";

export async function POST(request: Request) {
  const auth = await requireOwnerApi();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = inventoryAdjustmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid inventory adjustment." },
      { status: 400 }
    );
  }

  const { variant_id, adjustment_quantity, reason } = parsed.data;

  const { data: rpcResult, error: rpcError } = await auth.supabase.rpc(
    "adjust_inventory_transactional",
    {
      p_variant_id: variant_id,
      p_adjustment: adjustment_quantity,
      p_reason: reason,
      p_actor_id: auth.session.user.id,
    }
  );

  if (rpcError || !rpcResult) {
    const status = rpcError?.code === "P0001" ? 400 : rpcError?.code === "P0002" ? 404 : 400;
    return NextResponse.json(
      { error: rpcError?.message || "Failed to adjust inventory." },
      { status }
    );
  }

  // Fetch product & variant details for revalidation and optional low-stock email alert
  const [{ data: product }, { data: variant }, { data: settings }] = await Promise.all([
    auth.supabase
      .from("products")
      .select("name, slug, low_stock_threshold, track_inventory")
      .eq("id", rpcResult.product_id)
      .maybeSingle(),
    auth.supabase
      .from("product_variants")
      .select("title, sku")
      .eq("id", variant_id)
      .maybeSingle(),
    auth.supabase.from("store_settings").select("store_name").limit(1).maybeSingle(),
  ]);

  const shouldSendLowStockAlert = Boolean(
    product &&
      variant &&
      product.track_inventory &&
      adjustment_quantity < 0 &&
      rpcResult.new_quantity <= product.low_stock_threshold
  );

  const productSlug = product?.slug ?? null;
  const lowStockPayload =
    shouldSendLowStockAlert && product && variant
      ? {
          productName: product.name,
          variantTitle: variant.title,
          sku: variant.sku,
          currentStock: rpcResult.new_quantity,
          lowStockThreshold: product.low_stock_threshold,
          storeName: settings?.store_name || "Famous Fashion Hub",
        }
      : null;

  after(async () => {
    const tasks: Promise<unknown>[] = [
      revalidateStorefront({
        productSlug,
        type: "inventory",
      }),
    ];

    if (lowStockPayload) {
      tasks.push(sendLowStockOwnerAlert(lowStockPayload));
    }

    const results = await Promise.allSettled(tasks);
    for (const r of results) {
      if (r.status === "rejected") {
        console.error("[owner/api/inventory/adjust] Background task failed:", r.reason);
      }
    }
  });

  return NextResponse.json({ adjustment: rpcResult });
}
