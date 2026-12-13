import { Skeleton } from "@spread/ui";

export default function OrderConfirmationLoading() {
  return (
    <div className="spread-container py-10 sm:py-14">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-col items-center space-y-3 text-center">
          <Skeleton className="h-14 w-14 rounded-full" />
          <Skeleton className="h-7 w-64" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-56 w-full rounded-2xl" />
        <Skeleton className="h-44 w-full rounded-2xl" />
      </div>
    </div>
  );
}
