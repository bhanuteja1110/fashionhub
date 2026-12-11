import { after, NextResponse } from "next/server";
import { z } from "zod";
import { PUBLIC_PRODUCT_COLUMNS, productStatusSchema } from "@spread/shared";
import { requireOwnerApi } from "@/lib/owner-auth";
import { revalidateStorefront } from "@/lib/revalidate-storefront";

const statusBodySchema = z.object({
  product_status: productStatusSchema,
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwnerApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = statusBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid product status." }, { status: 400 });
  }

  const { data: product } = await auth.supabase
    .from("products")
    .select("id, slug, category_id, selling_price")
    .eq("id", id)
    .maybeSingle();

  if (!product) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  if (parsed.data.product_status === "published") {
    if (product.selling_price <= 0) {
      return NextResponse.json(
        { error: "Cannot publish a product with selling price of 0." },
        { status: 400 }
      );
    }

    const { count } = await auth.supabase
      .from("product_variants")
      .select("id", { count: "exact", head: true })
      .eq("product_id", id);

    if (!count || count < 1) {
      return NextResponse.json(
        { error: "Add at least one variant before publishing this product." },
        { status: 400 }
      );
    }
  }

  const { data: updated, error } = await auth.supabase
    .from("products")
    .update({ product_status: parsed.data.product_status })
    .eq("id", id)
    .select(PUBLIC_PRODUCT_COLUMNS)
    .single();

  if (error || !updated) {
    return NextResponse.json(
      { error: error?.message || "Failed to update product status." },
      { status: 400 }
    );
  }

  const { data: category } = await auth.supabase
    .from("categories")
    .select("slug")
    .eq("id", product.category_id)
    .maybeSingle();

  const categorySlug = category?.slug ?? null;
  after(async () => {
    try {
      await revalidateStorefront({
        productSlug: product.slug,
        categorySlug,
        type: "product",
      });
    } catch (err) {
      console.error("[owner/api/products/[id]/status] Storefront revalidation failed:", err);
    }
  });

  return NextResponse.json({ product: updated });
}
