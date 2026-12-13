import { NextResponse } from "next/server";
import { z } from "zod";
import { PUBLIC_PRODUCT_COLUMNS, generateUniqueSlugCandidate } from "@spread/shared";
import { requireOwnerApi } from "@/lib/owner-auth";

const productIdSchema = z.string().uuid("Invalid product identifier.");

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwnerApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!productIdSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid product identifier." }, { status: 400 });
  }

  const [productRes, imagesRes, variantsRes, costRes] = await Promise.all([
    auth.supabase
      .from("products")
      .select(PUBLIC_PRODUCT_COLUMNS)
      .eq("id", id)
      .maybeSingle(),
    auth.supabase
      .from("product_images")
      .select("*")
      .eq("product_id", id)
      .order("display_order", { ascending: true }),
    auth.supabase
      .from("product_variants")
      .select("*")
      .eq("product_id", id)
      .order("created_at", { ascending: true }),
    auth.supabase.rpc("get_owner_product_costs", { p_product_ids: [id] }),
  ]);

  if (!productRes.data) {
    return NextResponse.json({ error: "Source product not found." }, { status: 404 });
  }

  const sourceProduct = productRes.data;
  const sourceImages = imagesRes.data ?? [];
  const sourceVariants = variantsRes.data ?? [];
  const sourceCostPrice = Array.isArray(costRes.data) ? (costRes.data[0]?.cost_price ?? null) : null;

  // Gather existing slugs & SKUs to guarantee collision-free uniqueness
  const [slugsRes, productSkusRes, variantSkusRes] = await Promise.all([
    auth.supabase.from("products").select("slug"),
    auth.supabase.from("products").select("sku"),
    auth.supabase.from("product_variants").select("sku"),
  ]);

  const existingSlugs = (slugsRes.data ?? []).map((r) => r.slug);
  const existingProductSkus = new Set((productSkusRes.data ?? []).map((r) => r.sku.toUpperCase()));
  const existingVariantSkus = new Set((variantSkusRes.data ?? []).map((r) => r.sku.toUpperCase()));

  const uniqueSlug = generateUniqueSlugCandidate(`${sourceProduct.slug}-copy`, existingSlugs);

  function generateUniqueSku(base: string, taken: Set<string>): string {
    const cleanBase = base.trim().toUpperCase();
    let idx = 1;
    let candidate = `${cleanBase}-COPY`;
    while (taken.has(candidate)) {
      idx += 1;
      candidate = `${cleanBase}-COPY-${idx}`;
    }
    taken.add(candidate);
    return candidate;
  }

  const uniqueBaseSku = generateUniqueSku(sourceProduct.sku, existingProductSkus);

  const { data: duplicatedProduct, error: insertError } = await auth.supabase
    .from("products")
    .insert({
      category_id: sourceProduct.category_id,
      name: `${sourceProduct.name} (Copy)`,
      slug: uniqueSlug,
      short_description: sourceProduct.short_description,
      description: sourceProduct.description,
      brand: sourceProduct.brand,
      tags: sourceProduct.tags,
      specifications: sourceProduct.specifications,
      materials: sourceProduct.materials,
      size_guide: sourceProduct.size_guide,
      selling_price: sourceProduct.selling_price,
      original_price: sourceProduct.original_price,
      cost_price: sourceCostPrice,
      main_image_url: sourceProduct.main_image_url,
      product_status: "draft",
      is_featured: false,
      is_bestseller: false,
      sku: uniqueBaseSku,
      track_inventory: sourceProduct.track_inventory,
      continue_selling_out_of_stock: sourceProduct.continue_selling_out_of_stock,
      low_stock_threshold: sourceProduct.low_stock_threshold,
      weight: sourceProduct.weight,
      length_cm: sourceProduct.length_cm,
      width_cm: sourceProduct.width_cm,
      height_cm: sourceProduct.height_cm,
      requires_shipping: sourceProduct.requires_shipping,
      seo_title: sourceProduct.seo_title,
      seo_description: sourceProduct.seo_description,
    })
    .select(PUBLIC_PRODUCT_COLUMNS)
    .single();

  if (insertError || !duplicatedProduct) {
    return NextResponse.json(
      { error: insertError?.message || "Failed to duplicate product." },
      { status: 400 }
    );
  }

  if (sourceImages.length > 0) {
    const { error: imagesError } = await auth.supabase.from("product_images").insert(
      sourceImages.map((img) => ({
        product_id: duplicatedProduct.id,
        image_url: img.image_url,
        alt_text: img.alt_text,
        color: img.color ?? null,
        display_order: img.display_order,
        is_primary: img.is_primary,
      }))
    );

    if (imagesError) {
      await auth.supabase.from("products").delete().eq("id", duplicatedProduct.id);
      return NextResponse.json(
        { error: imagesError.message || "Failed to duplicate product images." },
        { status: 400 }
      );
    }
  }

  if (sourceVariants.length > 0) {
    const { error: variantsError } = await auth.supabase.from("product_variants").insert(
      sourceVariants.map((variant) => ({
        product_id: duplicatedProduct.id,
        title: variant.title,
        sku: generateUniqueSku(variant.sku, existingVariantSkus),
        attributes: variant.attributes,
        attributes_fingerprint: variant.attributes_fingerprint,
        price_override: variant.price_override,
        original_price_override: variant.original_price_override,
        stock_quantity: variant.stock_quantity,
        is_available: variant.is_available,
      }))
    );

    if (variantsError) {
      await auth.supabase.from("products").delete().eq("id", duplicatedProduct.id);
      return NextResponse.json(
        { error: variantsError.message || "Failed to duplicate product variants." },
        { status: 400 }
      );
    }
  }

  return NextResponse.json(
    { product: { ...duplicatedProduct, cost_price: sourceCostPrice } },
    { status: 201 }
  );
}
