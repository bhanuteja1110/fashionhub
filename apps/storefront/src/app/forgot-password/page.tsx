import type { Metadata } from "next";
import { BrandLogo } from "@spread/ui";
import { ForgotPasswordForm } from "@/components/auth-forms";

export const metadata: Metadata = {
  title: "Forgot Password",
  description: "Reset your SPREAD account password.",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return (
    <div className="spread-container flex min-h-[70vh] items-center justify-center py-12">
      <div className="w-full max-w-md rounded-xl border border-border-subtle bg-bg-primary p-7 shadow-card sm:p-8">
        <div className="mb-6 space-y-2 text-center">
          <div className="flex justify-center">
            <BrandLogo size="sm" />
          </div>
          <h1 className="pt-2 font-display spread-balance text-2xl font-semibold tracking-[-0.03em] text-ink-primary">
            Reset your password
          </h1>
          <p className="text-sm text-ink-secondary">
            Enter your email and we will send you a secure password recovery link.
          </p>
        </div>

        <ForgotPasswordForm />
      </div>
    </div>
  );
}
