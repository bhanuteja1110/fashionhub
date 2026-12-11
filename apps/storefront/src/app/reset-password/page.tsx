import type { Metadata } from "next";
import { BrandLogo } from "@spread/ui";
import { ResetPasswordForm } from "@/components/auth-forms";

export const metadata: Metadata = {
  title: "Set New Password",
  description: "Choose a new password for your SPREAD account.",
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage() {
  return (
    <div className="spread-container flex min-h-[70vh] items-center justify-center py-12">
      <div className="w-full max-w-md rounded-xl border border-border-subtle bg-bg-primary p-7 shadow-card sm:p-8">
        <div className="mb-6 space-y-2 text-center">
          <div className="flex justify-center">
            <BrandLogo size="sm" />
          </div>
          <h1 className="pt-2 font-display spread-balance text-2xl font-semibold tracking-[-0.03em] text-ink-primary">
            Choose a new password
          </h1>
          <p className="text-sm text-ink-secondary">
            Enter a strong password to secure your SPREAD account.
          </p>
        </div>

        <ResetPasswordForm />
      </div>
    </div>
  );
}
