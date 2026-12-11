import { Suspense } from "react";
import type { Metadata } from "next";
import { BrandLogo, Skeleton } from "@spread/ui";
import { LoginForm } from "@/components/auth-forms";

export const metadata: Metadata = {
  title: "Sign In",
  description: "Sign in to your Famous Fashion Hub account to manage orders, addresses, and wishlist.",
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <div className="spread-container flex min-h-[70vh] items-center justify-center py-12">
      <div className="w-full max-w-md rounded-xl border border-border-subtle bg-bg-primary p-7 shadow-card sm:p-8">
        <div className="mb-6 space-y-2 text-center">
          <div className="flex justify-center">
            <BrandLogo size="sm" />
          </div>
          <h1 className="pt-2 font-display spread-balance text-2xl font-semibold tracking-[-0.03em] text-ink-primary">
            Sign in to Famous Fashion Hub
          </h1>
          <p className="text-sm text-ink-secondary">
            Enter your mobile number to receive a one-time SMS verification code.
          </p>
        </div>

        <Suspense fallback={<Skeleton className="h-56 w-full" />}>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
