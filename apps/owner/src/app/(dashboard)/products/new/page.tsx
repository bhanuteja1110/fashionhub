import { cookies } from "next/headers";
import { getStoreUrl } from "@spread/shared";
import { createOwnerServerClient } from "@/lib/supabase-server";
import { requireOwner } from "@/lib/owner-auth";
import { getStoreMeta } from "@/lib/owner-data";
import { ProductForm } from "@/components/products/product-form";

export const dynamic = "force-dynamic";

export default async function NewProductPage() {
  const session = await requireOwner("/products/new");
  const cookieStore = await cookies();
  const supabase = createOwnerServerClient(cookieStore);

  const [storeMeta, categoriesRes] = await Promise.all([
    getStoreMeta(supabase),
    supabase.from("categories").select("*").order("display_order", { ascending: true }),
  ]);

  return (
    <ProductForm
      mode="create"
      categories={categoriesRes.data ?? []}
      currency={storeMeta.currency}
      storeUrl={getStoreUrl()}
      canMutate={session.isOwner}
    />
  );
}
