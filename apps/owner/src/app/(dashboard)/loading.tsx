import { PageHeaderSkeleton, StatCardSkeleton, TableSkeleton } from "@spread/ui";

export default function DashboardLoading() {
  return (
    <div className="space-y-6">
      <PageHeaderSkeleton showAction />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
      <TableSkeleton rows={6} columns={6} />
    </div>
  );
}
