import { NextResponse } from "next/server";
import { z } from "zod";
import {
  PUBLIC_PRODUCT_COLUMNS,
  createAttributesFingerprint,
  findDuplicateVariants,
  formatVariantTitle,
  normalizeVariantAttributes,
  productSchema,
  type Product,
  type ProductImage,
  type ProductVariant,
  type TypedSupabaseClient,
} from "@spread/shared";
import { requireOwnerApi, requireOwnerOrStaffApi } from "@/lib/owner-auth";
import { revalidateStorefront } from "@/lib/revalidate-storefront";

const productIdSchema = z.string().uuid("Invalid product identifier.");

async function loadProductRecord(
  supabase: TypedSupabaseClient,
  productId: string,
  includeCostPrice: boolean
): Promise<{
  product: Omit<Product, "cost_price"> & { cost_price?: number | null };
  images: ProductImage[];
  variants: ProductVariant[];
} | null> {
  const [productRes, imagesRes, variantsRes, costRes] = await Promise.all([
    supabase
      .from("products")
      .select(PUBLIC_PRODUCT_COLUMNS)
      .eq("id", productId)
      .maybeSingle(),
    supabase
      .from("product_images")
      .select("*")
      .eq("product_id", productId)
      .order("display_order", { ascending: true }),
    supabase
      .from("product_variants")
      .select("*")
      .eq("product_id", productId)
      .order("created_at", { ascending: true }),
    includeCostPrice
      ? supabase.rpc("get_owner_product_costs", { p_product_ids: [productId] })
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (!productRes.data) return null;

  const baseProduct = productRes.data;
  const images = imagesRes.data ?? [];
  const variants = variantsRes.data ?? [];

  if (!includeCostPrice) {
    return {
      product: baseProduct,
      images,
      variants,
    };
  }

  const costRow = Array.isArray(costRes.data) ? costRes.data[0] : null;
  return {
    product: {
      ...baseProduct,
      cost_price: costRow?.cost_price ?? null,
    },
    images,
    variants,
  };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwnerOrStaffApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!productIdSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid product identifier." }, { status: 400 });
  }

  // SECURITY: Only owners may read wholesale cost_price; staff callers never receive it
  const detail = await loadProductRecord(auth.supabase, id, auth.session.isOwner);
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
  if (!productIdSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid product identifier." }, { status: 400 });
  }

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

  // Verify product exists (skip cost_price RPC during write validation)
  const existing = await loadProductRecord(auth.supabase, id, false);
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
    color: img.color ?? null,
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
    .select(PUBLIC_PRODUCT_COLUMNS)
    .single();

  if (updateError || !updatedProduct) {
    const status = updateError?.code === "23505" ? 409 : 400;
    const message =
      updateError?.code === "23505"
        ? "Another product already uses this slug or SKU."
        : updateError?.message || "Failed to update product.";
    return NextResponse.json({ error: message }, { status });
  }

  // 2. Reconcile product images safely: INSERT new images BEFORE deleting previous ones
  // so a failed insert never leaves the product with zero images.
  const previousImageIds = existing.images.map((img) => img.id);
  let insertedImageIds: string[] = [];

  if (normalizedImages.length > 0) {
    const { data: insertedImages, error: insImgErr } = await auth.supabase
      .from("product_images")
      .insert(
        normalizedImages.map((img) => ({
          product_id: id,
          image_url: img.image_url,
          alt_text: img.alt_text,
          color: img.color,
          display_order: img.display_order,
          is_primary: img.is_primary,
        }))
      )
      .select("id");

    if (insImgErr) {
      const isMissingColorCol =
        (insImgErr.code === "42703" || insImgErr.code === "PGRST204") &&
        /color/i.test(insImgErr.message ?? "");
      return NextResponse.json(
        {
          error: isMissingColorCol
            ? "Database migration for product_images.color has not been applied yet. Please run the latest Supabase migration."
            : insImgErr.message || "Failed to save updated product images.",
        },
        { status: isMissingColorCol ? 500 : 400 }
      );
    }

    insertedImageIds = (insertedImages ?? []).map((row) => row.id);
  }

  if (previousImageIds.length > 0) {
    const { error: delImgErr } = await auth.supabase
      .from("product_images")
      .delete()
      .eq("product_id", id)
      .in("id", previousImageIds);

    if (delImgErr) {
      // Roll back newly inserted images to avoid duplicating the gallery
      if (insertedImageIds.length > 0) {
        await auth.supabase
          .from("product_images")
          .delete()
          .eq("product_id", id)
          .in("id", insertedImageIds);
      }
      return NextResponse.json(
        { error: delImgErr.message || "Failed to clean up previous product images." },
        { status: 400 }
      );
    }
  }

  // 3. Reconcile variants IN-PLACE while protecting live order stock from blind overwrites
  const existingVariantMap = new Map(existing.variants.map((v) => [v.id, v]));
  const incomingExistingIds = new Set(
    input.variants
      .map((v) => v.id)
      .filter((vid): vid is string => Boolean(vid && existingVariantMap.has(vid)))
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

  // Update retained existing variants IN PARALLEL (eliminates N+1 sequential round-trips)
  const retainedVariants = input.variants.filter(
    (v): v is typeof v & { id: string } => Boolean(v.id && existingVariantMap.has(v.id))
  );

  if (retainedVariants.length > 0) {
    const updateResults = await Promise.all(
      retainedVariants.map(async (variant) => {
        const existingVariant = existingVariantMap.get(variant.id)!;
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
          return { error: message, status };
        }

        // Route any explicit stock change through the atomic FOR UPDATE adjustment RPC
        const baselineStock =
          variant.initial_stock_quantity !== undefined
            ? variant.initial_stock_quantity
            : existingVariant.stock_quantity;
        const stockDelta = variant.stock_quantity - baselineStock;

        if (stockDelta !== 0) {
          const { error: stockRpcErr } = await auth.supabase.rpc(
            "adjust_inventory_transactional",
            {
              p_variant_id: variant.id,
              p_adjustment: stockDelta,
              p_reason: "Stock updated via product editor",
              p_actor_id: auth.session.user.id,
            }
          );

          if (stockRpcErr) {
            return {
              error:
                stockRpcErr.message ||
                `Failed to apply stock adjustment for variant "${variant.sku}".`,
              status: 400,
            };
          }
        }

        return null;
      })
    );

    const firstFailure = updateResults.find((r) => r !== null);
    if (firstFailure) {
      return NextResponse.json({ error: firstFailure.error }, { status: firstFailure.status });
    }
  }

  // Insert newly added variants
  const newVariants = input.variants.filter((v) => !v.id || !existingVariantMap.has(v.id));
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

  // Trigger immediate storefront cache purge + Realtime broadcast before responding
  const { data: categories } = await auth.supabase
    .from("categories")
    .select("id, slug")
    .in("id", Array.from(new Set([existing.product.category_id, updatedProduct.category_id])));

  const extraPaths = [
    `/product/${existing.product.slug}`,
    `/product/${updatedProduct.slug}`,
    ...(categories ?? []).map((c) => `/category/${c.slug}`),
  ];

  const reval = await revalidateStorefront({
    paths: extraPaths,
    productId: updatedProduct.id,
    productSlug: updatedProduct.slug,
    previousProductSlug:
      existing.product.slug !== updatedProduct.slug ? existing.product.slug : null,
    status: updatedProduct.product_status,
    type: "product",
    changeType:
      existing.product.product_status !== updatedProduct.product_status
        ? "product_status_changed"
        : "product_updated",
  });

  return NextResponse.json({
    product: {
      ...updatedProduct,
      cost_price: input.cost_price ?? null,
    },
    ...(reval.ok
      ? {}
      : {
          revalidationWarning:
            "Product saved, but storefront cache refresh timed out. Changes will sync shortly.",
        }),
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwnerApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!productIdSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid product identifier." }, { status: 400 });
  }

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

  const categorySlug = category?.slug ?? null;
  await revalidateStorefront({
    productId: existing.id,
    productSlug: existing.slug,
    categorySlug,
    type: "product",
    changeType: "product_deleted",
  });

  return NextResponse.json({ deleted: true, id });
}
