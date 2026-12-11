import { cookies } from "next/headers";
import { createOwnerServerClient } from "@/lib/supabase-server";
import { requireOwnerOrStaff } from "@/lib/owner-auth";
import { getInventoryPageData } from "@/lib/owner-data";
import { InventoryClient } from "@/components/inventory/inventory-client";

export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  const session = await requireOwnerOrStaff("/inventory");
  const cookieStore = await cookies();
  const supabase = createOwnerServerClient(cookieStore);
  const data = await getInventoryPageData(supabase);

  return <InventoryClient initialData={data} canMutate={session.isOwner} />;
}
