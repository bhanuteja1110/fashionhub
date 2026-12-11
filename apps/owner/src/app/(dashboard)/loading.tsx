import { PageHeaderSkeleton, StatCardSkeleton, TableSkeleton } from "@spread/ui";

export default function DashboardLoading() {
  return (
    <div className="space-y-6">
      <PageHeaderSkeleton showAction />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
      <TableSkeleton rows={6} columns={6} />
    </div>
  );
}
