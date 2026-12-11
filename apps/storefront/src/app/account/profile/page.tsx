import type { Metadata } from "next";
import { formatPhoneForDisplay } from "@spread/shared";
import { ProfileForm } from "@/components/profile-form";
import { getUserProfile } from "@/lib/storefront-data";
import { getCurrentUser } from "@/lib/supabase-helpers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Profile Settings",
};

export default async function AccountProfilePage() {
  const user = await getCurrentUser();
  if (!user) return null;

  const profile = await getUserProfile(user.id);

  return (
    <div className="space-y-6">
      <div className="border-b border-border-subtle pb-5">
        <h1 className="font-display spread-balance text-2xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-[26px]">
          Profile Settings
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Keep your personal and contact information up to date.
        </p>
      </div>

      <ProfileForm
        profile={profile}
        phone={formatPhoneForDisplay(profile?.phone || user.phone || "")}
        email={profile?.email || user.email || ""}
        isPhoneAuth={Boolean(user.phone)}
      />
    </div>
  );
}
