import * as React from "react";
import { cn } from "../utils/cn";

export interface TableProps
  extends React.TableHTMLAttributes<HTMLTableElement> {
  wrapperClassName?: string;
}

export const Table = React.forwardRef<HTMLTableElement, TableProps>(
  function Table({ className, wrapperClassName, ...props }, ref) {
    return (
      <div
        className={cn(
          "spread-scrollbar w-full overflow-x-auto rounded-xl border border-border-subtle bg-bg-primary shadow-card ring-1 ring-inset ring-white/80",
          wrapperClassName
        )}
      >
        <table
          ref={ref}
          className={cn(
            "w-full caption-bottom border-collapse text-left text-sm",
            className
          )}
          {...props}
        />
      </div>
    );
  }
);

export type TableHeaderProps = React.HTMLAttributes<HTMLTableSectionElement>;

export const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  TableHeaderProps
>(function TableHeader({ className, ...props }, ref) {
  return (
    <thead
      ref={ref}
      className={cn(
        "border-b border-border-subtle bg-bg-secondary/90",
        className
      )}
      {...props}
    />
  );
});

export type TableBodyProps = React.HTMLAttributes<HTMLTableSectionElement>;

export const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  TableBodyProps
>(function TableBody({ className, ...props }, ref) {
  return (
    <tbody
      ref={ref}
      className={cn("divide-y divide-border-subtle bg-bg-primary", className)}
      {...props}
    />
  );
});

export interface TableRowProps
  extends React.HTMLAttributes<HTMLTableRowElement> {
  selected?: boolean;
}

export const TableRow = React.forwardRef<HTMLTableRowElement, TableRowProps>(
  function TableRow({ className, selected = false, ...props }, ref) {
    return (
      <tr
        ref={ref}
        data-selected={selected ? "true" : undefined}
        className={cn(
          "transition-colors duration-100 hover:bg-bg-secondary/70 data-[selected=true]:bg-accent-soft/75",
          className
        )}
        {...props}
      />
    );
  }
);

export interface TableHeadProps
  extends React.ThHTMLAttributes<HTMLTableCellElement> {
  align?: "left" | "center" | "right";
}

const alignClasses: Record<"left" | "center" | "right", string> = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
};

export const TableHead = React.forwardRef<HTMLTableCellElement, TableHeadProps>(
  function TableHead({ className, align = "left", ...props }, ref) {
    return (
      <th
        ref={ref}
        className={cn(
          "h-10 whitespace-nowrap px-4 align-middle text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary",
          alignClasses[align],
          className
        )}
        {...props}
      />
    );
  }
);

export interface TableCellProps
  extends React.TdHTMLAttributes<HTMLTableCellElement> {
  align?: "left" | "center" | "right";
  numeric?: boolean;
}

export const TableCell = React.forwardRef<HTMLTableCellElement, TableCellProps>(
  function TableCell(
    { className, align, numeric = false, ...props },
    ref
  ) {
    const resolvedAlign = align ?? (numeric ? "right" : "left");

    return (
      <td
        ref={ref}
        className={cn(
          "px-4 py-3.5 align-middle text-sm text-ink-primary",
          alignClasses[resolvedAlign],
          numeric && "tabular-nums",
          className
        )}
        {...props}
      />
    );
  }
);
