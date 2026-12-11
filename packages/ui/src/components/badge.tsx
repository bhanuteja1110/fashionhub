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
  default: "border-transparent bg-[#111318] text-white",
  secondary: "border-border-subtle bg-bg-secondary text-ink-primary",
  accent: "border-[#DBEAFE] bg-accent-soft text-accent",
  success: "border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]",
  warning: "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]",
  error: "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]",
  outline: "border-border-subtle bg-transparent text-ink-secondary",
};

const dotClasses: Record<BadgeVariant, string> = {
  default: "bg-white",
  secondary: "bg-[#747985]",
  accent: "bg-[#2563EB]",
  success: "bg-[#16A34A]",
  warning: "bg-[#D97706]",
  error: "bg-[#DC2626]",
  outline: "bg-[#747985]",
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
        "inline-flex items-center whitespace-nowrap rounded-full border font-medium leading-5",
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
