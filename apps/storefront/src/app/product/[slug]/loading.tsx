import { ProductCardSkeleton, Skeleton } from "@spread/ui";

export default function ProductDetailLoading() {
  return (
    <div className="bg-bg-primary">
      <div className="spread-container py-8 lg:py-12">
        {/* Breadcrumb Skeleton */}
        <div className="mb-6 flex items-center gap-2">
          <Skeleton className="h-3.5 w-12 rounded-sm" />
          <Skeleton className="h-3.5 w-3 rounded-sm" />
          <Skeleton className="h-3.5 w-12 rounded-sm" />
          <Skeleton className="h-3.5 w-3 rounded-sm" />
          <Skeleton className="h-3.5 w-24 rounded-sm" />
          <Skeleton className="h-3.5 w-3 rounded-sm" />
          <Skeleton className="h-3.5 w-36 rounded-sm" />
        </div>

        {/* Main 2-Column Product Layout */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-12">
          {/* Left: Gallery */}
          <div className="space-y-3 lg:col-span-7">
            <Skeleton className="aspect-[4/5] w-full rounded-xl" />
            <div className="grid grid-cols-5 gap-2.5 sm:grid-cols-6">
              {Array.from({ length: 5 }).map((_, idx) => (
                <Skeleton key={idx} className="aspect-[4/5] w-full rounded-md" />
              ))}
            </div>
          </div>

          {/* Right: Info, Variants & CTA */}
          <div className="lg:col-span-5">
            <div className="space-y-6">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Skeleton className="h-3.5 w-20 rounded-sm" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                </div>
                <Skeleton className="h-8 w-5/6 rounded-md" />
                <div className="flex items-baseline gap-3 pt-1">
                  <Skeleton className="h-7 w-28 rounded-md" />
                  <Skeleton className="h-5 w-20 rounded-sm" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
                <div className="space-y-2 pt-2">
                  <Skeleton className="h-4 w-full rounded-sm" />
                  <Skeleton className="h-4 w-4/5 rounded-sm" />
                </div>
              </div>

              {/* Variant Selector Skeletons */}
              <div className="space-y-4 border-t border-border-subtle pt-5">
                <div className="space-y-2.5">
                  <Skeleton className="h-3.5 w-24 rounded-sm" />
                  <div className="flex flex-wrap gap-2">
                    {Array.from({ length: 5 }).map((_, idx) => (
                      <Skeleton key={idx} className="h-10 w-12 rounded-md" />
                    ))}
                  </div>
                </div>
                <div className="space-y-2.5">
                  <Skeleton className="h-3.5 w-28 rounded-sm" />
                  <div className="flex flex-wrap gap-2">
                    {Array.from({ length: 3 }).map((_, idx) => (
                      <Skeleton key={idx} className="h-10 w-20 rounded-md" />
                    ))}
                  </div>
                </div>
              </div>

              {/* Quantity & Action Buttons */}
              <div className="space-y-3 border-t border-border-subtle pt-5">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-11 w-32 rounded-md" />
                  <Skeleton className="h-11 flex-1 rounded-md" />
                  <Skeleton className="h-11 w-11 rounded-md" />
                </div>
                <Skeleton className="h-11 w-full rounded-md" />
              </div>

              {/* Delivery / Assurance Notes */}
              <div className="space-y-3 rounded-lg border border-border-subtle p-4">
                <Skeleton className="h-4 w-3/4 rounded-sm" />
                <Skeleton className="h-4 w-2/3 rounded-sm" />
              </div>
            </div>
          </div>
        </div>

        {/* Related Products Skeleton */}
        <section className="mt-16 border-t border-border-subtle pt-12">
          <div className="mb-6 space-y-2">
            <Skeleton className="h-7 w-44 rounded-md" />
            <Skeleton className="h-4 w-64 rounded-sm" />
          </div>
          <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <ProductCardSkeleton key={idx} />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
