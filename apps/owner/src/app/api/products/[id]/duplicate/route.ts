import { NextResponse } from "next/server";
import { generateUniqueSlugCandidate } from "@spread/shared";
import { requireOwnerApi } from "@/lib/owner-auth";
import { getProductForEdit } from "@/lib/owner-data";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwnerApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const source = await getProductForEdit(auth.supabase, id);
  if (!source) {
    return NextResponse.json({ error: "Source product not found." }, { status: 404 });
  }

  // Gather existing slugs & SKUs to guarantee collision-free uniqueness
  const [slugsRes, productSkusRes, variantSkusRes] = await Promise.all([
    auth.supabase.from("products").select("slug"),
    auth.supabase.from("products").select("sku"),
    auth.supabase.from("product_variants").select("sku"),
  ]);

  const existingSlugs = (slugsRes.data ?? []).map((r) => r.slug);
  const existingProductSkus = new Set((productSkusRes.data ?? []).map((r) => r.sku.toUpperCase()));
  const existingVariantSkus = new Set((variantSkusRes.data ?? []).map((r) => r.sku.toUpperCase()));

  const uniqueSlug = generateUniqueSlugCandidate(`${source.product.slug}-copy`, existingSlugs);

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

  const uniqueBaseSku = generateUniqueSku(source.product.sku, existingProductSkus);

  const { data: duplicatedProduct, error: insertError } = await auth.supabase
    .from("products")
    .insert({
      category_id: source.product.category_id,
      name: `${source.product.name} (Copy)`,
      slug: uniqueSlug,
      short_description: source.product.short_description,
      description: source.product.description,
      brand: source.product.brand,
      tags: source.product.tags,
      specifications: source.product.specifications,
      materials: source.product.materials,
      size_guide: source.product.size_guide,
      selling_price: source.product.selling_price,
      original_price: source.product.original_price,
      cost_price: source.product.cost_price,
      main_image_url: source.product.main_image_url,
      product_status: "draft",
      is_featured: false,
      is_bestseller: false,
      sku: uniqueBaseSku,
      track_inventory: source.product.track_inventory,
      continue_selling_out_of_stock: source.product.continue_selling_out_of_stock,
      low_stock_threshold: source.product.low_stock_threshold,
      weight: source.product.weight,
      length_cm: source.product.length_cm,
      width_cm: source.product.width_cm,
      height_cm: source.product.height_cm,
      requires_shipping: source.product.requires_shipping,
      seo_title: source.product.seo_title,
      seo_description: source.product.seo_description,
    })
    .select("*")
    .single();

  if (insertError || !duplicatedProduct) {
    return NextResponse.json(
      { error: insertError?.message || "Failed to duplicate product." },
      { status: 400 }
    );
  }

  if (source.images.length > 0) {
    await auth.supabase.from("product_images").insert(
      source.images.map((img) => ({
        product_id: duplicatedProduct.id,
        image_url: img.image_url,
        alt_text: img.alt_text,
        display_order: img.display_order,
        is_primary: img.is_primary,
      }))
    );
  }

  if (source.variants.length > 0) {
    const { error: variantsError } = await auth.supabase.from("product_variants").insert(
      source.variants.map((variant) => ({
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

  return NextResponse.json({ product: duplicatedProduct }, { status: 201 });
}
