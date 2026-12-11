import { NextResponse } from "next/server";
import {
  createAttributesFingerprint,
  findDuplicateVariants,
  formatVariantTitle,
  normalizeVariantAttributes,
  productSchema,
} from "@spread/shared";
import { requireOwnerApi, requireOwnerOrStaffApi } from "@/lib/owner-auth";
import { getProductForEdit } from "@/lib/owner-data";
import { revalidateStorefront } from "@/lib/revalidate-storefront";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwnerOrStaffApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const detail = await getProductForEdit(auth.supabase, id);
  if (!detail) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  return NextResponse.json(detail);
}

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

  const parsed = productSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        error: firstIssue?.message || "Invalid product update payload.",
        issues: parsed.error.issues,
      },
      { status: 400 }
    );
  }

  const input = parsed.data;

  // Verify product exists
  const existing = await getProductForEdit(auth.supabase, id);
  if (!existing) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  if (input.product_status === "published") {
    if (input.selling_price <= 0) {
      return NextResponse.json(
        { error: "Published products must have a selling price greater than zero." },
        { status: 400 }
      );
    }
    if (input.variants.length === 0) {
      return NextResponse.json(
        { error: "Published products require at least one variant." },
        { status: 400 }
      );
    }
  }

  // Validate no duplicate SKUs or option combinations
  const dupes = findDuplicateVariants(input.variants);
  if (dupes.duplicateSkus.length > 0) {
    return NextResponse.json(
      { error: `Duplicate variant SKU(s): ${dupes.duplicateSkus.join(", ")}` },
      { status: 400 }
    );
  }
  if (dupes.duplicateFingerprints.length > 0) {
    return NextResponse.json(
      {
        error: `Duplicate variant option combination(s): ${dupes.duplicateFingerprints.join(", ")}`,
      },
      { status: 400 }
    );
  }

  // Normalize images & determine primary
  const normalizedImages = input.images.map((img, index) => ({
    image_url: img.image_url,
    alt_text: img.alt_text ?? null,
    display_order: index,
    is_primary: img.is_primary,
  }));

  if (normalizedImages.length > 0 && !normalizedImages.some((i) => i.is_primary)) {
    normalizedImages[0]!.is_primary = true;
  }

  const primaryImageUrl =
    normalizedImages.find((i) => i.is_primary)?.image_url ?? input.main_image_url ?? null;

  // 1. Update parent product
  const { data: updatedProduct, error: updateError } = await auth.supabase
    .from("products")
    .update({
      category_id: input.category_id,
      name: input.name,
      slug: input.slug,
      short_description: input.short_description,
      description: input.description,
      brand: input.brand,
      tags: input.tags,
      specifications: input.specifications,
      materials: input.materials,
      size_guide: input.size_guide ?? null,
      selling_price: input.selling_price,
      original_price: input.original_price ?? null,
      cost_price: input.cost_price ?? null,
      main_image_url: primaryImageUrl,
      product_status: input.product_status,
      is_featured: input.is_featured,
      is_bestseller: input.is_bestseller,
      sku: input.sku,
      track_inventory: input.track_inventory,
      continue_selling_out_of_stock: input.continue_selling_out_of_stock,
      low_stock_threshold: input.low_stock_threshold,
      weight: input.weight ?? null,
      length_cm: input.length_cm ?? null,
      width_cm: input.width_cm ?? null,
      height_cm: input.height_cm ?? null,
      requires_shipping: input.requires_shipping,
      seo_title: input.seo_title,
      seo_description: input.seo_description,
    })
    .eq("id", id)
    .select("*")
    .single();

  if (updateError || !updatedProduct) {
    const status = updateError?.code === "23505" ? 409 : 400;
    const message =
      updateError?.code === "23505"
        ? "Another product already uses this slug or SKU."
        : updateError?.message || "Failed to update product.";
    return NextResponse.json({ error: message }, { status });
  }

  // 2. Reconcile product images cleanly
  const { error: delImgErr } = await auth.supabase
    .from("product_images")
    .delete()
    .eq("product_id", id);

  if (delImgErr) {
    return NextResponse.json(
      { error: delImgErr.message || "Failed to update product images." },
      { status: 400 }
    );
  }

  if (normalizedImages.length > 0) {
    const { error: insImgErr } = await auth.supabase.from("product_images").insert(
      normalizedImages.map((img) => ({
        product_id: id,
        image_url: img.image_url,
        alt_text: img.alt_text,
        display_order: img.display_order,
        is_primary: img.is_primary,
      }))
    );

    if (insImgErr) {
      return NextResponse.json(
        { error: insImgErr.message || "Failed to save updated product images." },
        { status: 400 }
      );
    }
  }

  // 3. Reconcile variants IN-PLACE to preserve existing variant IDs & stock quantities!
  const existingIds = new Set(existing.variants.map((v) => v.id));
  const incomingExistingIds = new Set(
    input.variants.map((v) => v.id).filter((vid): vid is string => Boolean(vid && existingIds.has(vid)))
  );

  // Delete variants explicitly removed by owner
  const variantIdsToDelete = existing.variants
    .map((v) => v.id)
    .filter((vid) => !incomingExistingIds.has(vid));

  if (variantIdsToDelete.length > 0) {
    const { error: delVarErr } = await auth.supabase
      .from("product_variants")
      .delete()
      .in("id", variantIdsToDelete);

    if (delVarErr) {
      return NextResponse.json(
        { error: delVarErr.message || "Failed to remove deleted variants." },
        { status: 400 }
      );
    }
  }

  // Update retained existing variants in-place
  for (const variant of input.variants) {
    if (!variant.id || !existingIds.has(variant.id)) continue;

    const normalizedAttrs = normalizeVariantAttributes(variant.attributes);
    const { error: updVarErr } = await auth.supabase
      .from("product_variants")
      .update({
        title: variant.title.trim() || formatVariantTitle(normalizedAttrs),
        sku: variant.sku.trim().toUpperCase(),
        attributes: normalizedAttrs,
        attributes_fingerprint: createAttributesFingerprint(normalizedAttrs),
        price_override: variant.price_override ?? null,
        original_price_override: variant.original_price_override ?? null,
        stock_quantity: variant.stock_quantity,
        is_available: variant.is_available,
      })
      .eq("id", variant.id)
      .eq("product_id", id);

    if (updVarErr) {
      const status = updVarErr.code === "23505" ? 409 : 400;
      const message =
        updVarErr.code === "23505"
          ? `Variant SKU "${variant.sku}" or attribute combination conflicts with an existing variant.`
          : updVarErr.message || "Failed to update product variant.";
      return NextResponse.json({ error: message }, { status });
    }
  }

  // Insert newly added variants
  const newVariants = input.variants.filter((v) => !v.id || !existingIds.has(v.id));
  if (newVariants.length > 0) {
    const { error: insVarErr } = await auth.supabase.from("product_variants").insert(
      newVariants.map((variant) => {
        const normalizedAttrs = normalizeVariantAttributes(variant.attributes);
        return {
          product_id: id,
          title: variant.title.trim() || formatVariantTitle(normalizedAttrs),
          sku: variant.sku.trim().toUpperCase(),
          attributes: normalizedAttrs,
          attributes_fingerprint: createAttributesFingerprint(normalizedAttrs),
          price_override: variant.price_override ?? null,
          original_price_override: variant.original_price_override ?? null,
          stock_quantity: variant.stock_quantity,
          is_available: variant.is_available,
        };
      })
    );

    if (insVarErr) {
      const status = insVarErr.code === "23505" ? 409 : 400;
      const message =
        insVarErr.code === "23505"
          ? "A new variant SKU or option combination already exists."
          : insVarErr.message || "Failed to create new product variants.";
      return NextResponse.json({ error: message }, { status });
    }
  }

  // Trigger storefront cache revalidation for both old and new slugs
  const { data: categories } = await auth.supabase
    .from("categories")
    .select("id, slug")
    .in("id", Array.from(new Set([existing.product.category_id, updatedProduct.category_id])));

  const extraPaths = [
    `/product/${existing.product.slug}`,
    `/product/${updatedProduct.slug}`,
    ...(categories ?? []).map((c) => `/category/${c.slug}`),
  ];

  void revalidateStorefront({
    paths: extraPaths,
    productSlug: updatedProduct.slug,
    type: "product",
  });

  const refreshed = await getProductForEdit(auth.supabase, id);
  return NextResponse.json(refreshed);
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwnerApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;

  const { data: existing } = await auth.supabase
    .from("products")
    .select("id, slug, category_id")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  const { error: deleteError } = await auth.supabase.from("products").delete().eq("id", id);

  if (deleteError) {
    return NextResponse.json(
      { error: deleteError.message || "Failed to delete product." },
      { status: 400 }
    );
  }

  const { data: category } = await auth.supabase
    .from("categories")
    .select("slug")
    .eq("id", existing.category_id)
    .maybeSingle();

  void revalidateStorefront({
    productSlug: existing.slug,
    categorySlug: category?.slug ?? null,
    type: "product",
  });

  return NextResponse.json({ deleted: true, id });
}
