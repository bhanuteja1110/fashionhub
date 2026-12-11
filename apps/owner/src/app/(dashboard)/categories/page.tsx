import { cookies } from "next/headers";
import { createOwnerServerClient } from "@/lib/supabase-server";
import { requireOwnerOrStaff } from "@/lib/owner-auth";
import { getCategoriesWithCounts } from "@/lib/owner-data";
import { CategoriesClient } from "@/components/categories/categories-client";

export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  const session = await requireOwnerOrStaff("/categories");
  const cookieStore = await cookies();
  const supabase = createOwnerServerClient(cookieStore);
  const categories = await getCategoriesWithCounts(supabase);

  return <CategoriesClient initialCategories={categories} canMutate={session.isOwner} />;
}
