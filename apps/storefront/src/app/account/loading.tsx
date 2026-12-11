import { PageHeaderSkeleton, Skeleton, StatCardSkeleton } from "@spread/ui";

export default function AccountLoading() {
  return (
    <div className="space-y-8">
      <div className="border-b border-border-subtle pb-5">
        <PageHeaderSkeleton showAction={false} />
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, idx) => (
          <StatCardSkeleton key={idx} />
        ))}
      </div>

      {/* Recent Orders Skeleton */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-5 w-32 rounded-sm" />
          <Skeleton className="h-4 w-16 rounded-sm" />
        </div>

        <div className="divide-y divide-[#E7E9EE] rounded-lg border border-border-subtle bg-bg-primary">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-2">
                <Skeleton className="h-4 w-32 rounded-sm" />
                <Skeleton className="h-3.5 w-24 rounded-sm" />
              </div>
              <div className="flex items-center gap-2.5">
                <Skeleton className="h-6 w-20 rounded-full" />
                <Skeleton className="h-6 w-16 rounded-full" />
                <Skeleton className="h-4 w-16 rounded-sm" />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
