import * as React from "react";
import { getStoreUrl, isSupabaseConfigured } from "@spread/shared";
import { LoginForm } from "@/components/auth/login-form";
import { SetupScreen } from "@/components/setup-screen";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  if (!isSupabaseConfigured()) {
    return <SetupScreen />;
  }

  return (
    <React.Suspense fallback={<div className="min-h-screen bg-bg-secondary" />}>
      <LoginForm storeUrl={getStoreUrl()} />
    </React.Suspense>
  );
}
