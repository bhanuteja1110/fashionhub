import { Suspense } from "react";
import type { Metadata } from "next";
import { BrandLogo, Skeleton } from "@spread/ui";
import { LoginForm } from "@/components/auth-forms";

export const metadata: Metadata = {
  title: "Sign In",
  description: "Sign in to your Famous Fashion Hub account.",
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <div className="bg-bg-secondary/50">
      <div className="spread-container flex min-h-[72vh] items-center justify-center py-12">
        <div className="w-full max-w-[400px] rounded-2xl border border-border-subtle bg-white p-7 shadow-editorial sm:p-8">
          <div className="mb-6 text-center">
            <div className="flex justify-center">
              <BrandLogo size="sm" compact />
            </div>
            <h1 className="mt-4 font-editorial text-3xl font-bold uppercase tracking-[0.02em] text-ink-primary">
              Sign in
            </h1>
          </div>

          <Suspense fallback={<Skeleton className="h-52 w-full" />}>
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
