import { NextResponse } from "next/server";
import {
  PUBLIC_PRODUCT_COLUMNS,
  createAttributesFingerprint,
  findDuplicateVariants,
  formatVariantTitle,
  normalizeVariantAttributes,
  productSchema,
} from "@spread/shared";
import { requireOwnerApi, requireOwnerOrStaffApi } from "@/lib/owner-auth";
import { getProductsPageData } from "@/lib/owner-data";
import { revalidateStorefront } from "@/lib/revalidate-storefront";

export async function GET() {
  const auth = await requireOwnerOrStaffApi();
  if (!auth.ok) return auth.response;

  const data = await getProductsPageData(auth.supabase, {
    includeCostPrice: auth.session.isOwner,
  });

  // SECURITY: Strip wholesale cost_price from responses for non-owner (staff) callers
  if (!auth.session.isOwner) {
    const redactedProducts = data.products.map((product) => {
      const rest: Partial<typeof product> = { ...product };
      delete rest.cost_price;
      return rest;
    });
    return NextResponse.json({
      ...data,
      products: redactedProducts,
    });
  }

  return NextResponse.json(data);
}

export async function POST(request: Request) {
  const auth = await requireOwnerApi();
  if (!auth.ok) return auth.response;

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
        error: firstIssue?.message || "Invalid product data.",
        issues: parsed.error.issues,
      },
      { status: 400 }
    );
  }

  const input = parsed.data;

  // Enforce publish completeness requirements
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

  // Prevent duplicate SKUs or duplicate attribute combinations within the submitted variants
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

  // Resolve primary image cleanly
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

  // 1. Insert parent product
  const { data: createdProduct, error: productError } = await auth.supabase
    .from("products")
    .insert({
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
    .select(PUBLIC_PRODUCT_COLUMNS)
    .single();

  if (productError || !createdProduct) {
    const status = productError?.code === "23505" ? 409 : 400;
    const message =
      productError?.code === "23505"
        ? "A product with this slug or SKU already exists."
        : productError?.message || "Failed to create product.";
    return NextResponse.json({ error: message }, { status });
  }

  // 2 & 3. Insert product images, variants, and resolve category slug in parallel
  const variantRows = input.variants.map((variant) => {
    const normalizedAttrs = normalizeVariantAttributes(variant.attributes);
    return {
      product_id: createdProduct.id,
      title: variant.title.trim() || formatVariantTitle(normalizedAttrs),
      sku: variant.sku.trim().toUpperCase(),
      attributes: normalizedAttrs,
      attributes_fingerprint: createAttributesFingerprint(normalizedAttrs),
      price_override: variant.price_override ?? null,
      original_price_override: variant.original_price_override ?? null,
      stock_quantity: variant.stock_quantity,
      is_available: variant.is_available,
    };
  });

  const [imagesRes, variantsRes, categoryRes] = await Promise.all([
    normalizedImages.length > 0
      ? auth.supabase.from("product_images").insert(
          normalizedImages.map((img) => ({
            product_id: createdProduct.id,
            image_url: img.image_url,
            alt_text: img.alt_text,
            color: img.color,
            display_order: img.display_order,
            is_primary: img.is_primary,
          }))
        )
      : Promise.resolve({ error: null }),
    auth.supabase.from("product_variants").insert(variantRows).select("*"),
    auth.supabase
      .from("categories")
      .select("slug")
      .eq("id", createdProduct.category_id)
      .maybeSingle(),
  ]);

  if (imagesRes.error) {
    await auth.supabase.from("products").delete().eq("id", createdProduct.id);
    const isMissingColorCol =
      (imagesRes.error.code === "42703" || imagesRes.error.code === "PGRST204") &&
      /color/i.test(imagesRes.error.message ?? "");
    return NextResponse.json(
      {
        error: isMissingColorCol
          ? "Database migration for product_images.color has not been applied yet. Please run the latest Supabase migration."
          : imagesRes.error.message || "Failed to save product images.",
      },
      { status: isMissingColorCol ? 500 : 400 }
    );
  }

  if (variantsRes.error) {
    await auth.supabase.from("products").delete().eq("id", createdProduct.id);
    const status = variantsRes.error.code === "23505" ? 409 : 400;
    const message =
      variantsRes.error.code === "23505"
        ? "One or more variant SKUs already exist in the catalog."
        : variantsRes.error.message || "Failed to save product variants.";
    return NextResponse.json({ error: message }, { status });
  }

  const createdVariants = variantsRes.data;
  const categorySlug = categoryRes.data?.slug ?? null;

  // Purge storefront cache & notify connected shoppers before returning so newly
  // published products appear immediately without delay or manual refresh.
  await revalidateStorefront({
    productId: createdProduct.id,
    productSlug: createdProduct.slug,
    categorySlug,
    status: createdProduct.product_status,
    type: "product",
    changeType: "product_created",
  });

  return NextResponse.json(
    {
      product: {
        ...createdProduct,
        cost_price: input.cost_price ?? null,
      },
      variants: createdVariants ?? [],
    },
    { status: 201 }
  );
}
