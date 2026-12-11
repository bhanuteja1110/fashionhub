import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { formatPhoneForDisplay, isSupabaseConfigured } from "@spread/shared";
import { Alert, buttonVariants } from "@spread/ui";
import { AccountNav } from "@/components/account-nav";
import { getUserProfile } from "@/lib/storefront-data";
import { getCurrentUser } from "@/lib/supabase-helpers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isSupabaseConfigured()) {
    return (
      <div className="spread-container py-14">
        <Alert
          variant="info"
          title="Account requires Supabase configuration"
          description="Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to access customer accounts."
          action={
            <Link href="/" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Back to Home
            </Link>
          }
        />
      </div>
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?next=/account");
  }

  const profile = await getUserProfile(user.id);

  return (
    <div className="spread-container py-10 lg:py-12">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <AccountNav
            fullName={profile?.full_name || ""}
            phone={formatPhoneForDisplay(profile?.phone || user.phone || "")}
            email={profile?.email || user.email || ""}
          />
        </div>
        <div className="lg:col-span-9">{children}</div>
      </div>
    </div>
  );
}
