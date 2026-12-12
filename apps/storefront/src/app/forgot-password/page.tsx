import type { Metadata } from "next";
import { BrandLogo } from "@spread/ui";
import { ForgotPasswordForm } from "@/components/auth-forms";

export const metadata: Metadata = {
  title: "Reset Password",
  description: "Reset your Famous Fashion Hub account password.",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return (
    <div className="bg-bg-secondary/50">
      <div className="spread-container flex min-h-[72vh] items-center justify-center py-12">
        <div className="w-full max-w-[400px] rounded-2xl border border-border-subtle bg-white p-7 shadow-editorial sm:p-8">
          <div className="mb-6 space-y-1.5 text-center">
            <div className="flex justify-center">
              <BrandLogo size="sm" compact />
            </div>
            <h1 className="pt-3 font-editorial text-3xl font-bold uppercase tracking-[0.02em] text-ink-primary">
              Reset password
            </h1>
            <p className="text-sm text-ink-secondary">
              We&apos;ll email you a reset link.
            </p>
          </div>

          <ForgotPasswordForm />
        </div>
      </div>
    </div>
  );
}
