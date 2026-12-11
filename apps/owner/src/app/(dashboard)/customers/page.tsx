import { cookies } from "next/headers";
import { createOwnerServerClient } from "@/lib/supabase-server";
import { requireOwnerOrStaff } from "@/lib/owner-auth";
import { getCustomersListData } from "@/lib/owner-data";
import { CustomersClient } from "@/components/customers/customers-client";

export const dynamic = "force-dynamic";

export default async function CustomersPage() {
  await requireOwnerOrStaff("/customers");
  const cookieStore = await cookies();
  const supabase = createOwnerServerClient(cookieStore);
  const { currency, customers } = await getCustomersListData(supabase);

  return <CustomersClient customers={customers} currency={currency} />;
}
