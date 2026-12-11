import { after, NextResponse } from "next/server";
import { categorySchema } from "@spread/shared";
import { requireOwnerApi, requireOwnerOrStaffApi } from "@/lib/owner-auth";
import { getCategoriesWithCounts } from "@/lib/owner-data";
import { revalidateStorefront } from "@/lib/revalidate-storefront";

export async function GET() {
  const auth = await requireOwnerOrStaffApi();
  if (!auth.ok) return auth.response;

  const categories = await getCategoriesWithCounts(auth.supabase);
  return NextResponse.json({ categories });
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

  const parsed = categorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid category data." },
      { status: 400 }
    );
  }

  const { data: category, error } = await auth.supabase
    .from("categories")
    .insert(parsed.data)
    .select("*")
    .single();

  if (error || !category) {
    const status = error?.code === "23505" ? 409 : 400;
    const message =
      error?.code === "23505"
        ? "A category with this slug already exists."
        : error?.message || "Failed to create category.";
    return NextResponse.json({ error: message }, { status });
  }

  after(async () => {
    try {
      await revalidateStorefront({
        categorySlug: category.slug,
        type: "category",
      });
    } catch (err) {
      console.error("[owner/api/categories] Storefront revalidation failed:", err);
    }
  });

  return NextResponse.json({ category }, { status: 201 });
}
