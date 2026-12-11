import { cookies } from "next/headers";
import { createOwnerServerClient } from "@/lib/supabase-server";
import { requireOwnerOrStaff } from "@/lib/owner-auth";
import { getServerIntegrationStatus, getStoreMeta } from "@/lib/owner-data";
import { SettingsClient } from "@/components/settings/settings-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await requireOwnerOrStaff("/settings");
  const cookieStore = await cookies();
  const supabase = createOwnerServerClient(cookieStore);
  const storeMeta = await getStoreMeta(supabase);
  const integrations = getServerIntegrationStatus();

  return (
    <SettingsClient
      initialSettings={storeMeta.settings}
      integrations={integrations}
      canMutate={session.isOwner}
    />
  );
}
