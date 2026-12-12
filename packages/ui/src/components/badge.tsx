import * as React from "react";
import { cn } from "../utils/cn";

export type BadgeVariant =
  | "default"
  | "secondary"
  | "accent"
  | "success"
  | "warning"
  | "error"
  | "outline";

export type BadgeSize = "sm" | "md";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
  dot?: boolean;
}

const variantClasses: Record<BadgeVariant, string> = {
  default: "border-transparent bg-[var(--badge-default-bg,#111318)] text-white",
  secondary: "border-border-subtle bg-bg-secondary text-ink-primary",
  accent: "border-accent/20 bg-accent-soft text-accent",
  success: "border-status-success/20 bg-[#F0FDF4] text-status-success",
  warning: "border-status-warning/25 bg-[#FFFBEB] text-status-warning",
  error: "border-status-error/20 bg-[#FEF2F2] text-[#B91C1C]",
  outline: "border-border-subtle bg-bg-primary text-ink-secondary",
};

const dotClasses: Record<BadgeVariant, string> = {
  default: "bg-white",
  secondary: "bg-ink-muted",
  accent: "bg-accent",
  success: "bg-status-success",
  warning: "bg-status-warning",
  error: "bg-status-error",
  outline: "bg-ink-muted",
};

const sizeClasses: Record<BadgeSize, string> = {
  sm: "px-2 py-0.5 text-[11px] gap-1.5",
  md: "px-2.5 py-0.5 text-[12px] gap-1.5",
};

export function Badge({
  className,
  variant = "default",
  size = "md",
  dot = false,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border font-medium leading-5 tracking-[-0.005em]",
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
      {...props}
    >
      {dot ? (
        <span
          className={cn("h-1.5 w-1.5 shrink-0 rounded-full", dotClasses[variant])}
          aria-hidden="true"
        />
      ) : null}
      {children}
    </span>
  );
}
