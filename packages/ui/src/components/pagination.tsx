"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import { cn } from "../utils/cn";

export interface PaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  totalItems?: number;
  pageSize?: number;
  siblingCount?: number;
  showSummary?: boolean;
  itemLabel?: string;
  disabled?: boolean;
  className?: string;
}

type PaginationToken = number | "ellipsis-left" | "ellipsis-right";

function buildPageRange(
  currentPage: number,
  totalPages: number,
  siblingCount: number
): PaginationToken[] {
  const totalSlots = siblingCount * 2 + 5;
  if (totalPages <= totalSlots) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }

  const leftSibling = Math.max(currentPage - siblingCount, 1);
  const rightSibling = Math.min(currentPage + siblingCount, totalPages);

  const showLeftEllipsis = leftSibling > 2;
  const showRightEllipsis = rightSibling < totalPages - 1;

  if (!showLeftEllipsis && showRightEllipsis) {
    const leftCount = 3 + siblingCount * 2;
    const leftRange = Array.from({ length: leftCount }, (_, idx) => idx + 1);
    return [...leftRange, "ellipsis-right", totalPages];
  }

  if (showLeftEllipsis && !showRightEllipsis) {
    const rightCount = 3 + siblingCount * 2;
    const start = totalPages - rightCount + 1;
    const rightRange = Array.from(
      { length: rightCount },
      (_, idx) => start + idx
    );
    return [1, "ellipsis-left", ...rightRange];
  }

  const middleRange = Array.from(
    { length: rightSibling - leftSibling + 1 },
    (_, idx) => leftSibling + idx
  );
  return [1, "ellipsis-left", ...middleRange, "ellipsis-right", totalPages];
}

export function Pagination({
  page,
  totalPages,
  onPageChange,
  totalItems,
  pageSize,
  siblingCount = 1,
  showSummary = true,
  itemLabel = "results",
  disabled = false,
  className,
}: PaginationProps) {
  const safeTotalPages = Math.max(1, totalPages);
  const currentPage = Math.min(Math.max(1, page), safeTotalPages);

  if (safeTotalPages <= 1 && (!showSummary || totalItems === undefined)) {
    return null;
  }

  const tokens = buildPageRange(currentPage, safeTotalPages, siblingCount);

  let summaryText: string | null = null;
  if (showSummary) {
    if (totalItems !== undefined && pageSize !== undefined && pageSize > 0) {
      const start = totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1;
      const end = Math.min(currentPage * pageSize, totalItems);
      summaryText = `Showing ${start}–${end} of ${totalItems} ${itemLabel}`;
    } else if (totalItems !== undefined) {
      summaryText = `${totalItems} ${itemLabel} · Page ${currentPage} of ${safeTotalPages}`;
    } else {
      summaryText = `Page ${currentPage} of ${safeTotalPages}`;
    }
  }

  return (
    <nav
      aria-label="Pagination"
      className={cn(
        "flex flex-col items-center justify-between gap-3 sm:flex-row",
        className
      )}
    >
      {summaryText ? (
        <p className="text-[13px] tabular-nums text-ink-secondary">
          {summaryText}
        </p>
      ) : null}

      {safeTotalPages > 1 ? (
        <div className="flex flex-wrap items-center justify-center gap-1">
          <button
            type="button"
            disabled={disabled || currentPage <= 1}
            onClick={() => onPageChange(currentPage - 1)}
            aria-label="Previous page"
            className={cn(
              "inline-flex h-9 items-center gap-1 rounded-md border border-border-subtle bg-bg-primary px-2.5 text-[13px] font-medium text-ink-primary shadow-subtle transition-colors",
              "hover:border-border-strong hover:bg-bg-secondary",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1",
              "disabled:pointer-events-none disabled:opacity-45"
            )}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Prev</span>
          </button>

          <div className="flex items-center gap-1">
            {tokens.map((token) => {
              if (token === "ellipsis-left" || token === "ellipsis-right") {
                return (
                  <span
                    key={token}
                    aria-hidden="true"
                    className="inline-flex h-9 w-8 items-center justify-center text-ink-muted"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </span>
                );
              }

              const isCurrent = token === currentPage;
              return (
                <button
                  key={token}
                  type="button"
                  disabled={disabled}
                  aria-current={isCurrent ? "page" : undefined}
                  aria-label={`Page ${token}`}
                  onClick={() => {
                    if (!isCurrent) {
                      onPageChange(token);
                    }
                  }}
                  className={cn(
                    "inline-flex h-9 min-w-[36px] items-center justify-center rounded-md px-2 text-[13px] font-medium tabular-nums transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1",
                    "disabled:pointer-events-none disabled:opacity-50",
                    isCurrent
                      ? "border border-accent bg-accent text-white shadow-subtle"
                      : "border border-transparent text-ink-primary hover:bg-bg-secondary"
                  )}
                >
                  {token}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={disabled || currentPage >= safeTotalPages}
            onClick={() => onPageChange(currentPage + 1)}
            aria-label="Next page"
            className={cn(
              "inline-flex h-9 items-center gap-1 rounded-md border border-border-subtle bg-bg-primary px-2.5 text-[13px] font-medium text-ink-primary shadow-subtle transition-colors",
              "hover:border-border-strong hover:bg-bg-secondary",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1",
              "disabled:pointer-events-none disabled:opacity-45"
            )}
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </nav>
  );
}
