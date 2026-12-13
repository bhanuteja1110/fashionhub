import { ProductCardSkeleton, Skeleton } from "@spread/ui";

export default function CategoryLoading() {
  return (
    <div>
      {/* Category Header / Banner Skeleton */}
      <section className="border-b border-border-subtle bg-bg-secondary">
        <div className="spread-container py-8 lg:py-12">
          <div className="mb-4 flex items-center gap-2">
            <Skeleton className="h-3.5 w-12 rounded-sm" />
            <Skeleton className="h-3.5 w-3 rounded-sm" />
            <Skeleton className="h-3.5 w-12 rounded-sm" />
            <Skeleton className="h-3.5 w-3 rounded-sm" />
            <Skeleton className="h-3.5 w-24 rounded-sm" />
          </div>

          <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-7">
              <Skeleton className="h-9 w-56 rounded-md sm:h-10" />
              <Skeleton className="h-4 w-full max-w-xl rounded-sm" />
              <Skeleton className="h-4 w-3/4 max-w-md rounded-sm" />
            </div>

            <div className="lg:col-span-5">
              <Skeleton className="aspect-[16/7] w-full rounded-lg" />
            </div>
          </div>
        </div>
      </section>

      {/* Catalog Grid Skeleton */}
      <div className="spread-container py-10 lg:py-12">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="hidden space-y-4 lg:col-span-3 lg:block">
            <Skeleton className="h-[420px] w-full rounded-lg" />
          </div>
          <div className="lg:col-span-9">
            <div className="mb-5 flex items-center justify-between border-b border-border-subtle pb-4">
              <Skeleton className="h-5 w-28 rounded-sm" />
              <Skeleton className="h-8 w-44 rounded-md" />
            </div>
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, idx) => (
                <ProductCardSkeleton key={idx} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
