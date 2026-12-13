import { PageHeaderSkeleton, ProductCardSkeleton, Skeleton } from "@spread/ui";

export default function ShopLoading() {
  return (
    <div className="spread-container py-10 lg:py-12">
      <div className="mb-8 border-b border-border-subtle pb-6">
        <PageHeaderSkeleton showAction={false} />
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="hidden space-y-4 lg:col-span-3 lg:block">
          <Skeleton className="h-[440px] w-full rounded-lg" />
        </div>
        <div className="lg:col-span-9">
          <div className="mb-5 flex items-center justify-between border-b border-border-subtle pb-4">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-8 w-44" />
          </div>
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <ProductCardSkeleton key={idx} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
