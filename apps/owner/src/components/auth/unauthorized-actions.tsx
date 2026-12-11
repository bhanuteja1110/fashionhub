"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, LogOut } from "lucide-react";
import { createSupabaseBrowserClient, isSupabaseConfigured } from "@spread/shared";
import { Button } from "@spread/ui";

export function UnauthorizedActions({ storeUrl }: { storeUrl: string }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = React.useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      if (isSupabaseConfigured()) {
        const supabase = createSupabaseBrowserClient();
        await supabase.auth.signOut();
      }
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  return (
    <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
      <Button
        variant="primary"
        onClick={handleSignOut}
        loading={signingOut}
        leftIcon={<LogOut className="h-4 w-4" />}
      >
        Sign Out
      </Button>
      <a
        href={storeUrl}
        className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-border-subtle bg-bg-primary px-4 text-sm font-medium text-ink-primary shadow-subtle transition-colors hover:bg-bg-secondary"
      >
        <span>Go to Storefront</span>
        <ExternalLink className="h-4 w-4 text-ink-secondary" />
      </a>
    </div>
  );
}
