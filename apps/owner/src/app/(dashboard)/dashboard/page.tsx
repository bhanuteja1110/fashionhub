import { cookies } from "next/headers";
import { createOwnerServerClient } from "@/lib/supabase-server";
import { requireOwnerOrStaff } from "@/lib/owner-auth";
import { getDashboardData } from "@/lib/owner-data";
import { DashboardClient } from "@/components/analytics/dashboard-client";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  await requireOwnerOrStaff("/dashboard");
  const cookieStore = await cookies();
  const supabase = createOwnerServerClient(cookieStore);
  const data = await getDashboardData(supabase);

  return <DashboardClient data={data} />;
}
