import { ShieldBan } from "lucide-react";
import { getStoreUrl, isSupabaseConfigured } from "@spread/shared";
import { Badge, BrandLogo, Card, CardContent } from "@spread/ui";
import { getAuthContext } from "@/lib/owner-auth";
import { UnauthorizedActions } from "@/components/auth/unauthorized-actions";
import { SetupScreen } from "@/components/setup-screen";

export const dynamic = "force-dynamic";

export default async function UnauthorizedPage() {
  if (!isSupabaseConfigured()) {
    return <SetupScreen />;
  }

  const ctx = await getAuthContext();
  const storeUrl = getStoreUrl();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg-secondary px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <BrandLogo size="lg" subtitle="Owner" />
        </div>

        <Card>
          <CardContent className="space-y-5 p-6 text-center">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]">
              <ShieldBan className="h-6 w-6" aria-hidden="true" />
            </div>

            <div className="space-y-2">
              <h1 className="text-xl font-semibold tracking-[-0.02em] text-ink-primary">
                Access Denied
              </h1>
              <p className="text-sm leading-relaxed text-ink-secondary">
                Owner or authorized staff privileges are required to access the Famous Fashion Hub Owner
                Management Dashboard. Customer accounts cannot view or modify store operations.
              </p>
            </div>

            {ctx.authenticated && ctx.user ? (
              <div className="rounded-md border border-border-subtle bg-bg-secondary px-4 py-3 text-left text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink-secondary">Signed in as</span>
                  <Badge variant="secondary" size="sm">
                    {ctx.profile?.role ?? "customer"}
                  </Badge>
                </div>
                <p className="mt-1 truncate font-medium text-ink-primary">
                  {ctx.user.email || ctx.user.phone || "Customer account"}
                </p>
              </div>
            ) : null}

            <UnauthorizedActions storeUrl={storeUrl} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
