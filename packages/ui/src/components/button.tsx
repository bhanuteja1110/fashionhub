import * as React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../utils/cn";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger";

export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "border border-transparent bg-accent text-white shadow-subtle hover:bg-accent-hover active:bg-[#1E40AF] focus-visible:ring-accent",
  secondary:
    "border border-transparent bg-bg-secondary text-ink-primary hover:bg-[#ECEEF2] active:bg-[#E2E5EB] focus-visible:ring-accent",
  outline:
    "border border-border-subtle bg-bg-primary text-ink-primary shadow-subtle hover:border-[#D5D9E2] hover:bg-bg-secondary active:bg-[#ECEEF2] focus-visible:ring-accent",
  ghost:
    "border border-transparent bg-transparent text-ink-primary hover:bg-bg-secondary active:bg-[#ECEEF2] focus-visible:ring-accent",
  danger:
    "border border-transparent bg-[#DC2626] text-white shadow-subtle hover:bg-[#B91C1C] active:bg-[#991B1B] focus-visible:ring-[#DC2626]",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "h-8 rounded-sm px-3 text-[13px] gap-1.5",
  md: "h-10 rounded-md px-4 text-sm gap-2",
  lg: "h-11 rounded-md px-5 text-[15px] gap-2",
  icon: "h-9 w-9 rounded-md p-0",
};

export function buttonVariants(options?: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
}): string {
  const variant = options?.variant ?? "primary";
  const size = options?.size ?? "md";

  return cn(
    "inline-flex shrink-0 items-center justify-center whitespace-nowrap font-medium transition-colors duration-150 select-none",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary",
    "disabled:pointer-events-none disabled:opacity-50",
    variantClasses[variant],
    sizeClasses[size],
    options?.fullWidth && "w-full",
    options?.className
  );
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      className,
      variant = "primary",
      size = "md",
      loading = false,
      fullWidth = false,
      leftIcon,
      rightIcon,
      disabled,
      type = "button",
      children,
      ...props
    },
    ref
  ) {
    const isDisabled = Boolean(disabled || loading);
    const spinnerSize = size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4";

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={buttonVariants({ variant, size, fullWidth, className })}
        {...props}
      >
        {loading ? (
          <Loader2
            className={cn("shrink-0 animate-spin", spinnerSize)}
            aria-hidden="true"
          />
        ) : leftIcon ? (
          <span className="inline-flex shrink-0 items-center" aria-hidden="true">
            {leftIcon}
          </span>
        ) : null}

        {size === "icon" && loading ? null : children}

        {!loading && rightIcon ? (
          <span className="inline-flex shrink-0 items-center" aria-hidden="true">
            {rightIcon}
          </span>
        ) : null}
      </button>
    );
  }
);
