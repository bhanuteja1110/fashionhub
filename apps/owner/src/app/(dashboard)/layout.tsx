import { cookies } from "next/headers";
import { getStoreUrl, isSupabaseConfigured } from "@spread/shared";
import { createOwnerServerClient } from "@/lib/supabase-server";
import { requireOwnerOrStaff } from "@/lib/owner-auth";
import { getStoreMeta } from "@/lib/owner-data";
import { OwnerShell } from "@/components/layout/owner-shell";
import { SetupScreen } from "@/components/setup-screen";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isSupabaseConfigured()) {
    return <SetupScreen />;
  }

  const session = await requireOwnerOrStaff("/dashboard");
  const cookieStore = await cookies();
  const supabase = createOwnerServerClient(cookieStore);
  const storeMeta = await getStoreMeta(supabase);

  return (
    <OwnerShell
      storeName={storeMeta.storeName}
      storeUrl={getStoreUrl()}
      ownerName={session.profile.full_name || "Store Owner"}
      ownerEmail={session.user.email}
      role={session.role}
    >
      {children}
    </OwnerShell>
  );
}
