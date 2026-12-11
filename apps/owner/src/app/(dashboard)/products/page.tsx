import { cookies } from "next/headers";
import { getStoreUrl } from "@spread/shared";
import { createOwnerServerClient } from "@/lib/supabase-server";
import { requireOwnerOrStaff } from "@/lib/owner-auth";
import { getProductsPageData } from "@/lib/owner-data";
import { ProductsTableClient } from "@/components/products/products-table-client";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const session = await requireOwnerOrStaff("/products");
  const cookieStore = await cookies();
  const supabase = createOwnerServerClient(cookieStore);
  const data = await getProductsPageData(supabase, { includeCostPrice: session.isOwner });

  return (
    <ProductsTableClient
      initialData={data}
      storeUrl={getStoreUrl()}
      canMutate={session.isOwner}
    />
  );
}
