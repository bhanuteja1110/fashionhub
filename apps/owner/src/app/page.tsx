import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@spread/shared";
import { getAuthContext } from "@/lib/owner-auth";
import { SetupScreen } from "@/components/setup-screen";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  if (!isSupabaseConfigured()) {
    return <SetupScreen />;
  }

  const ctx = await getAuthContext();
  if (!ctx.authenticated) {
    redirect("/login");
  }

  if (!ctx.isOwnerOrStaff) {
    redirect("/unauthorized");
  }

  redirect("/dashboard");
}
