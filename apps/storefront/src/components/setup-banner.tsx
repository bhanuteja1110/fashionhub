import { Alert } from "@spread/ui";

export function SetupBanner() {
  return (
    <div className="border-b border-border-subtle bg-bg-secondary">
      <div className="spread-container py-2.5">
        <Alert
          variant="info"
          title="Storefront backend setup required"
          description="Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in your environment to connect live Famous Fashion Hub catalogue, cart, accounts, and checkout."
          className="py-2.5"
        />
      </div>
    </div>
  );
}
