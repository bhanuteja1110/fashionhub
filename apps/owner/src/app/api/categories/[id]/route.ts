import { NextResponse } from "next/server";
import { z } from "zod";
import { categoryUpdateSchema } from "@spread/shared";
import { requireOwnerApi } from "@/lib/owner-auth";
import { revalidateStorefront } from "@/lib/revalidate-storefront";

const categoryIdSchema = z.string().uuid("Invalid category identifier.");

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwnerApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!categoryIdSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid category identifier." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = categoryUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid category update." },
      { status: 400 }
    );
  }

  const { data: existing } = await auth.supabase
    .from("categories")
    .select("id, slug")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Category not found." }, { status: 404 });
  }

  const { data: category, error } = await auth.supabase
    .from("categories")
    .update(parsed.data)
    .eq("id", id)
    .select("*")
    .single();

  if (error || !category) {
    const status = error?.code === "23505" ? 409 : 400;
    const message =
      error?.code === "23505"
        ? "Another category already uses this slug."
        : error?.message || "Failed to update category.";
    return NextResponse.json({ error: message }, { status });
  }

  await revalidateStorefront({
    paths: [`/category/${existing.slug}`, `/category/${category.slug}`],
    categorySlug: category.slug,
    type: "category",
    changeType: "category_changed",
  });

  return NextResponse.json({ category });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwnerApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!categoryIdSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid category identifier." }, { status: 400 });
  }

  const { data: existing } = await auth.supabase
    .from("categories")
    .select("id, name, slug")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Category not found." }, { status: 404 });
  }

  // Safely block deletion if any products still reference this category
  const { count } = await auth.supabase
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("category_id", id);

  if (count && count > 0) {
    return NextResponse.json(
      {
        error: `Cannot delete "${existing.name}" because ${count} product${count === 1 ? "" : "s"} still belong to this category. Reassign or delete those products first.`,
      },
      { status: 409 }
    );
  }

  const { error } = await auth.supabase.from("categories").delete().eq("id", id);
  if (error) {
    return NextResponse.json(
      { error: error.message || "Failed to delete category." },
      { status: 400 }
    );
  }

  await revalidateStorefront({
    categorySlug: existing.slug,
    type: "category",
    changeType: "category_changed",
  });

  return NextResponse.json({ deleted: true, id });
}
