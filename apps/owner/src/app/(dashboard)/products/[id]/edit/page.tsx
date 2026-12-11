import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getStoreUrl } from "@spread/shared";
import { createOwnerServerClient } from "@/lib/supabase-server";
import { requireOwnerOrStaff } from "@/lib/owner-auth";
import { getProductForEdit, getStoreMeta } from "@/lib/owner-data";
import { ProductForm } from "@/components/products/product-form";

export const dynamic = "force-dynamic";

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await requireOwnerOrStaff(`/products/${id}/edit`);
  const cookieStore = await cookies();
  const supabase = createOwnerServerClient(cookieStore);

  const [storeMeta, detail, categoriesRes] = await Promise.all([
    getStoreMeta(supabase),
    getProductForEdit(supabase, id, { includeCostPrice: session.isOwner }),
    supabase.from("categories").select("*").order("display_order", { ascending: true }),
  ]);

  if (!detail) {
    notFound();
  }

  return (
    <ProductForm
      mode="edit"
      categories={categoriesRes.data ?? []}
      currency={storeMeta.currency}
      storeUrl={getStoreUrl()}
      canMutate={session.isOwner}
      initialProduct={detail.product}
      initialImages={detail.images}
      initialVariants={detail.variants}
    />
  );
}
