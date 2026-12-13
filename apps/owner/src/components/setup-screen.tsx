import { Database, KeyRound, Terminal } from "lucide-react";
import { BrandLogo, Card, CardContent, CardHeader, CardTitle } from "@spread/ui";

const REQUIRED_ENV_VARS = [
  {
    key: "NEXT_PUBLIC_SUPABASE_URL",
    description: "Your Supabase project URL (e.g. https://<project>.supabase.co)",
  },
  {
    key: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    description: "Supabase publishable / anon key for authenticated sessions",
  },
  {
    key: "SUPABASE_SERVICE_ROLE_KEY",
    description: "Server-only service role key (used by owner provisioning CLI)",
  },
  {
    key: "REVALIDATION_SECRET",
    description: "Shared secret used to refresh storefront cache on catalog updates",
  },
  {
    key: "NEXT_PUBLIC_STORE_URL",
    description: "Live Famous Fashion Hub Storefront URL (production: https://famousfashionhub.in)",
  },
];

export function SetupScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg-secondary px-4 py-12">
      <div className="w-full max-w-2xl space-y-6">
        <div className="flex flex-col items-center text-center">
          <BrandLogo size="lg" subtitle="Owner" />
          <h1 className="mt-6 text-2xl font-semibold tracking-[-0.02em] text-ink-primary">
            Connect Supabase to activate your owner dashboard
          </h1>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-ink-secondary">
            Famous Fashion Hub Owner Dashboard requires a configured Supabase PostgreSQL project. Add your
            environment variables locally, run the SQL migrations, and provision your owner account.
          </p>
        </div>

        <Card>
          <CardHeader className="border-b border-border-subtle">
            <div className="flex items-center gap-2.5">
              <KeyRound className="h-4 w-4 text-accent" aria-hidden="true" />
              <CardTitle>Required Environment Variables</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="divide-y divide-border-subtle py-0">
            {REQUIRED_ENV_VARS.map((item) => (
              <div
                key={item.key}
                className="flex flex-col gap-1 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <code className="rounded-sm border border-border-subtle bg-bg-secondary px-2 py-0.5 font-mono text-xs font-medium text-ink-primary">
                  {item.key}
                </code>
                <span className="text-xs text-ink-secondary sm:text-right">{item.description}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2">
          <Card padding="md">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
              <Database className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>1. Apply Database Migrations</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
              Push the schema, RLS policies, storage buckets, and ACID RPCs from{" "}
              <code className="font-mono text-ink-primary">supabase/migrations/</code> to your
              Supabase project.
            </p>
          </Card>

          <Card padding="md">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
              <Terminal className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>2. Provision Owner Account</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
              Owner accounts cannot be self-registered. Run{" "}
              <code className="rounded-sm bg-bg-secondary px-1.5 py-0.5 font-mono text-ink-primary">
                npm run provision:owner
              </code>{" "}
              from the repository root, then restart the dev server.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
