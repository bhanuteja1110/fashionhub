import { ProductCardSkeleton, Skeleton } from "@spread/ui";

export default function HomeLoading() {
  return (
    <div className="bg-bg-primary">
      {/* Editorial Hero Banner Skeleton */}
      <section className="border-b border-border-subtle bg-bg-secondary">
        <div className="spread-container py-12 lg:py-20">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="space-y-6 lg:col-span-6">
              <Skeleton className="h-3.5 w-20 rounded-sm" />
              <div className="space-y-3">
                <Skeleton className="h-10 w-5/6 rounded-md sm:h-12" />
                <Skeleton className="h-10 w-3/4 rounded-md sm:h-12" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-4 w-full max-w-lg rounded-sm" />
                <Skeleton className="h-4 w-4/5 max-w-md rounded-sm" />
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Skeleton className="h-11 w-40 rounded-md" />
                <Skeleton className="h-11 w-36 rounded-md" />
              </div>
            </div>

            <div className="lg:col-span-6">
              <Skeleton className="aspect-[4/3] w-full rounded-xl" />
            </div>
          </div>
        </div>
      </section>

      {/* Featured Categories Skeleton */}
      <section className="py-12 lg:py-16">
        <div className="spread-container">
          <div className="mb-7 flex items-end justify-between gap-4">
            <div className="space-y-2">
              <Skeleton className="h-7 w-44 rounded-md" />
              <Skeleton className="h-4 w-60 rounded-sm" />
            </div>
            <Skeleton className="h-4 w-16 rounded-sm" />
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="overflow-hidden rounded-lg border border-border-subtle bg-bg-primary"
              >
                <Skeleton className="aspect-[4/3] w-full rounded-none" />
                <div className="space-y-2 px-4 py-3.5">
                  <Skeleton className="h-4 w-2/3 rounded-sm" />
                  <Skeleton className="h-3 w-1/3 rounded-sm" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* New Arrivals Grid Skeleton */}
      <section className="border-t border-border-subtle py-12 lg:py-16">
        <div className="spread-container">
          <div className="mb-7 flex items-end justify-between gap-4">
            <div className="space-y-2">
              <Skeleton className="h-7 w-36 rounded-md" />
              <Skeleton className="h-4 w-56 rounded-sm" />
            </div>
            <Skeleton className="h-4 w-20 rounded-sm" />
          </div>

          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <ProductCardSkeleton key={idx} />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
