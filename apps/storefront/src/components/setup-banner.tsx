import { Alert } from "@spread/ui";

export function SetupBanner() {
  return (
    <div className="border-b border-border-subtle bg-bg-secondary">
      <div className="spread-container py-2.5">
        <Alert
          variant="info"
          title="Storefront temporarily in setup mode"
          description="Our catalog, accounts, and checkout services are being prepared. Please check back shortly."
          className="py-2.5"
        />
      </div>
    </div>
  );
}
