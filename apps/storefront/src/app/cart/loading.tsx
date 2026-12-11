import { PageHeaderSkeleton, Skeleton } from "@spread/ui";

export default function CartLoading() {
  return (
    <div className="spread-container py-10 lg:py-12">
      <div className="mb-8 border-b border-border-subtle pb-5">
        <PageHeaderSkeleton showAction={false} />
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Cart Items Column */}
        <div className="space-y-4 lg:col-span-8">
          <div className="rounded-lg border border-border-subtle bg-bg-secondary p-4">
            <Skeleton className="h-4 w-2/3 rounded-sm" />
            <Skeleton className="mt-2.5 h-1.5 w-full rounded-full" />
          </div>

          <div className="divide-y divide-[#E7E9EE] rounded-lg border border-border-subtle bg-bg-primary">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="flex gap-4 p-4 sm:p-5">
                <Skeleton className="h-24 w-20 shrink-0 rounded-md" />
                <div className="flex flex-1 flex-col justify-between gap-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-2">
                      <Skeleton className="h-4 w-44 rounded-sm" />
                      <Skeleton className="h-3.5 w-28 rounded-sm" />
                    </div>
                    <Skeleton className="h-4 w-16 rounded-sm" />
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <Skeleton className="h-8 w-28 rounded-md" />
                    <Skeleton className="h-4 w-16 rounded-sm" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Order Summary Column */}
        <div className="lg:col-span-4">
          <div className="rounded-lg border border-border-subtle bg-bg-primary p-6">
            <Skeleton className="h-5 w-32 rounded-sm" />
            <div className="mt-5 space-y-3 border-b border-border-subtle pb-5">
              <div className="flex justify-between">
                <Skeleton className="h-4 w-20 rounded-sm" />
                <Skeleton className="h-4 w-16 rounded-sm" />
              </div>
              <div className="flex justify-between">
                <Skeleton className="h-4 w-24 rounded-sm" />
                <Skeleton className="h-4 w-14 rounded-sm" />
              </div>
              <div className="flex justify-between">
                <Skeleton className="h-4 w-16 rounded-sm" />
                <Skeleton className="h-4 w-12 rounded-sm" />
              </div>
            </div>
            <div className="mt-4 flex justify-between">
              <Skeleton className="h-5 w-16 rounded-sm" />
              <Skeleton className="h-5 w-24 rounded-sm" />
            </div>
            <Skeleton className="mt-6 h-11 w-full rounded-md" />
          </div>
        </div>
      </div>
    </div>
  );
}
