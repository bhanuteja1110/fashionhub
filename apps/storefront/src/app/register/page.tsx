import { Suspense } from "react";
import type { Metadata } from "next";
import { BrandLogo, Skeleton } from "@spread/ui";
import { RegisterForm } from "@/components/auth-forms";

export const metadata: Metadata = {
  title: "Create Account",
  description: "Create a Famous Fashion Hub customer account for faster checkout and live order tracking.",
  robots: { index: false, follow: false },
};

export default function RegisterPage() {
  return (
    <div className="spread-container flex min-h-[70vh] items-center justify-center py-12">
      <div className="w-full max-w-md rounded-xl border border-border-subtle bg-bg-primary p-7 shadow-card sm:p-8">
        <div className="mb-6 space-y-2 text-center">
          <div className="flex justify-center">
            <BrandLogo size="sm" />
          </div>
          <h1 className="pt-2 font-display spread-balance text-2xl font-semibold tracking-[-0.03em] text-ink-primary">
            Create your account
          </h1>
          <p className="text-sm text-ink-secondary">
            Verify your mobile number via SMS for faster checkout and live order updates.
          </p>
        </div>

        <Suspense fallback={<Skeleton className="h-72 w-full" />}>
          <RegisterForm />
        </Suspense>
      </div>
    </div>
  );
}
