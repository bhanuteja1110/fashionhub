import { PageHeaderSkeleton, Skeleton } from "@spread/ui";

export default function CheckoutLoading() {
  return (
    <div className="spread-container py-10 lg:py-12">
      <div className="mb-8 border-b border-border-subtle pb-5">
        <PageHeaderSkeleton showAction={false} />
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Customer Info, Address, Payment */}
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-lg border border-border-subtle bg-bg-primary p-6">
            <Skeleton className="h-5 w-40 rounded-sm" />
            <div className="mt-4 space-y-2">
              <Skeleton className="h-4 w-36 rounded-sm" />
              <Skeleton className="h-3.5 w-52 rounded-sm" />
            </div>
          </div>

          <div className="rounded-lg border border-border-subtle bg-bg-primary p-6">
            <div className="flex items-center justify-between">
              <Skeleton className="h-5 w-36 rounded-sm" />
              <Skeleton className="h-8 w-32 rounded-md" />
            </div>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {Array.from({ length: 2 }).map((_, idx) => (
                <div
                  key={idx}
                  className="space-y-2 rounded-lg border border-border-subtle p-4"
                >
                  <Skeleton className="h-4 w-28 rounded-sm" />
                  <Skeleton className="h-3.5 w-24 rounded-sm" />
                  <Skeleton className="h-3.5 w-full rounded-sm" />
                  <Skeleton className="h-3.5 w-4/5 rounded-sm" />
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-border-subtle bg-bg-primary p-6">
            <Skeleton className="h-5 w-36 rounded-sm" />
            <div className="mt-4 space-y-3">
              <Skeleton className="h-16 w-full rounded-lg" />
              <Skeleton className="h-16 w-full rounded-lg" />
            </div>
          </div>
        </div>

        {/* Right: Order Summary */}
        <div className="lg:col-span-5">
          <div className="rounded-lg border border-border-subtle bg-bg-primary p-6">
            <Skeleton className="h-5 w-32 rounded-sm" />
            <div className="mt-5 space-y-4 border-b border-border-subtle pb-5">
              {Array.from({ length: 2 }).map((_, idx) => (
                <div key={idx} className="flex items-center gap-3">
                  <Skeleton className="h-14 w-12 shrink-0 rounded-md" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-3/4 rounded-sm" />
                    <Skeleton className="h-3 w-1/2 rounded-sm" />
                  </div>
                  <Skeleton className="h-4 w-16 rounded-sm" />
                </div>
              ))}
            </div>

            <div className="mt-5 flex gap-2 border-b border-border-subtle pb-5">
              <Skeleton className="h-9 flex-1 rounded-md" />
              <Skeleton className="h-9 w-20 rounded-md" />
            </div>

            <div className="mt-5 space-y-3">
              <div className="flex justify-between">
                <Skeleton className="h-4 w-20 rounded-sm" />
                <Skeleton className="h-4 w-16 rounded-sm" />
              </div>
              <div className="flex justify-between">
                <Skeleton className="h-4 w-20 rounded-sm" />
                <Skeleton className="h-4 w-16 rounded-sm" />
              </div>
              <div className="flex justify-between pt-2">
                <Skeleton className="h-5 w-16 rounded-sm" />
                <Skeleton className="h-5 w-24 rounded-sm" />
              </div>
            </div>

            <Skeleton className="mt-6 h-11 w-full rounded-md" />
          </div>
        </div>
      </div>
    </div>
  );
}
