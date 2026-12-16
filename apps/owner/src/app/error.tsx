"use client";

import * as React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button, Card, CardContent } from "@spread/ui";

export default function OwnerError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("[owner:error-boundary]", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-center py-8 text-center">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-ink-primary">
            Something went wrong
          </h2>
          <p className="mt-1.5 text-sm text-ink-secondary">
            We could not load this dashboard view right now. Please try again or refresh the page.
          </p>
          <Button
            className="mt-5"
            variant="primary"
            onClick={reset}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            Try Again
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
