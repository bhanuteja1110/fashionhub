import * as React from "react";
import { cn } from "../utils/cn";

export type SkeletonProps = React.HTMLAttributes<HTMLDivElement>;

export function Skeleton({ className, ...props }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "animate-pulse rounded-md bg-bg-tertiary motion-reduce:animate-none",
        className
      )}
      {...props}
    />
  );
}

export interface ProductCardSkeletonProps {
  className?: string;
}

export function ProductCardSkeleton({ className }: ProductCardSkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border border-border-subtle bg-bg-primary p-1.5 sm:p-2",
        className
      )}
    >
      <Skeleton className="aspect-[3/4] w-full rounded-lg" />
      <div className="mt-2.5 flex flex-col gap-1.5 px-1 pb-1">
        <Skeleton className="h-2.5 w-1/3 rounded-sm" />
        <Skeleton className="h-4 w-5/6 rounded-sm" />
        <Skeleton className="h-4 w-2/3 rounded-sm" />
        <div className="mt-1 flex items-center justify-between pt-1">
          <Skeleton className="h-4 w-16 rounded-sm" />
          <Skeleton className="h-3.5 w-12 rounded-sm" />
        </div>
        <Skeleton className="mt-1.5 h-8 w-full rounded-lg" />
      </div>
    </div>
  );
}

export interface TableSkeletonProps {
  rows?: number;
  columns?: number;
  showHeader?: boolean;
  className?: string;
}

const columnWidthPattern = ["w-2/3", "w-1/2", "w-3/4", "w-2/5", "w-1/3"];

export function TableSkeleton({
  rows = 5,
  columns = 5,
  showHeader = true,
  className,
}: TableSkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "overflow-hidden rounded-lg border border-border-subtle bg-bg-primary shadow-subtle",
        className
      )}
    >
      {showHeader ? (
        <div
          className="grid gap-4 border-b border-border-subtle bg-bg-secondary/80 px-4 py-3"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: columns }).map((_, colIndex) => (
            <Skeleton key={colIndex} className="h-3 w-20 rounded-sm" />
          ))}
        </div>
      ) : null}

      <div className="divide-y divide-border-subtle">
        {Array.from({ length: rows }).map((_, rowIndex) => (
          <div
            key={rowIndex}
            className="grid items-center gap-4 px-4 py-3.5"
            style={{
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            }}
          >
            {Array.from({ length: columns }).map((_, colIndex) => {
              const widthClass =
                columnWidthPattern[
                  (rowIndex + colIndex) % columnWidthPattern.length
                ] ?? "w-1/2";
              return (
                <Skeleton
                  key={colIndex}
                  className={cn("h-4 rounded-sm", widthClass)}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

export interface StatCardSkeletonProps {
  className?: string;
}

export function StatCardSkeleton({ className }: StatCardSkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "rounded-lg border border-border-subtle bg-bg-primary p-5 shadow-subtle",
        className
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-3.5 w-24 rounded-sm" />
        <Skeleton className="h-8 w-8 rounded-md" />
      </div>
      <Skeleton className="mt-4 h-7 w-32 rounded-sm" />
      <Skeleton className="mt-2.5 h-3.5 w-28 rounded-sm" />
    </div>
  );
}

export interface PageHeaderSkeletonProps {
  showAction?: boolean;
  className?: string;
}

export function PageHeaderSkeleton({
  showAction = true,
  className,
}: PageHeaderSkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between",
        className
      )}
    >
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-48 rounded-md" />
        <Skeleton className="h-4 w-72 max-w-full rounded-sm" />
      </div>
      {showAction ? <Skeleton className="h-10 w-36 rounded-md" /> : null}
    </div>
  );
}
