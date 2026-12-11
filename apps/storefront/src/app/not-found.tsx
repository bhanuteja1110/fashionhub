import Link from "next/link";
import { SearchX } from "lucide-react";
import { buttonVariants, EmptyState } from "@spread/ui";

export default function NotFound() {
  return (
    <div className="spread-container py-20">
      <EmptyState
        icon={<SearchX className="h-6 w-6" />}
        title="Page not found"
        description="The page or product you are looking for may have moved or is no longer available."
        action={
          <Link href="/shop" className={buttonVariants({ variant: "primary" })}>
            Browse Catalogue
          </Link>
        }
        secondaryAction={
          <Link href="/" className={buttonVariants({ variant: "outline" })}>
            Back to Home
          </Link>
        }
      />
    </div>
  );
}
