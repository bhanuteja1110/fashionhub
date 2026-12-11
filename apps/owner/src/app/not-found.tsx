import Link from "next/link";
import { ArrowLeft, FileQuestion } from "lucide-react";
import { BrandLogo, EmptyState } from "@spread/ui";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg-secondary px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <BrandLogo size="md" subtitle="Owner" />
        </div>
        <EmptyState
          icon={<FileQuestion className="h-5 w-5" />}
          title="Page not found"
          description="The requested owner dashboard page or record does not exist or has been removed."
          action={
            <Link
              href="/dashboard"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-white shadow-subtle transition-colors hover:bg-accent-hover"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Dashboard
            </Link>
          }
        />
      </div>
    </div>
  );
}
