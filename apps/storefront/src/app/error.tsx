"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Button, buttonVariants, EmptyState } from "@spread/ui";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="spread-container py-20">
      <EmptyState
        icon={<AlertTriangle className="h-6 w-6 text-[#DC2626]" />}
        title="Something went wrong"
        description="We encountered an unexpected error loading this page. Please try again."
        action={<Button onClick={reset}>Try Again</Button>}
        secondaryAction={
          <Link href="/" className={buttonVariants({ variant: "outline" })}>
            Return Home
          </Link>
        }
      />
    </div>
  );
}
