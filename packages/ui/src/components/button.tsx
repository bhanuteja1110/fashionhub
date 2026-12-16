import * as React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../utils/cn";

export type ButtonVariant =
  | "primary"
  | "accent"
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
    "border border-[var(--btn-primary-border,var(--btn-primary-bg,#1D4ED8))] bg-[var(--btn-primary-bg,#1D4ED8)] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_6px_-1px_rgba(11,23,54,0.16)] hover:-translate-y-[1px] hover:border-[var(--btn-primary-hover,#173CB3)] hover:bg-[var(--btn-primary-hover,#173CB3)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_8px_20px_-4px_rgb(var(--accent-rgb,29_78_216)/0.42)] active:translate-y-0 active:brightness-95 focus-visible:ring-accent",
  accent:
    "border border-transparent bg-accent text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_6px_-1px_rgb(var(--accent-rgb,29_78_216)/0.28)] hover:-translate-y-[1px] hover:bg-accent-hover hover:shadow-[0_8px_20px_-4px_rgb(var(--accent-rgb,29_78_216)/0.45)] active:translate-y-0 active:brightness-95 focus-visible:ring-accent",
  secondary:
    "border border-border-subtle/60 bg-bg-secondary text-ink-primary shadow-subtle hover:border-border-strong hover:bg-bg-tertiary active:brightness-95 focus-visible:ring-accent",
  outline:
    "border border-border-subtle bg-bg-primary text-ink-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_1px_3px_rgba(11,23,54,0.06)] hover:-translate-y-[1px] hover:border-accent/40 hover:bg-bg-secondary hover:shadow-card active:translate-y-0 active:bg-bg-tertiary focus-visible:ring-accent",
  ghost:
    "border border-transparent bg-transparent text-ink-primary hover:bg-bg-secondary active:bg-bg-tertiary focus-visible:ring-accent",
  danger:
    "border border-transparent bg-status-error text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_2px_6px_-1px_rgba(220,38,38,0.28)] hover:-translate-y-[1px] hover:bg-[#B91C1C] hover:shadow-[0_8px_18px_-4px_rgba(220,38,38,0.4)] active:translate-y-0 active:bg-[#991B1B] focus-visible:ring-status-error",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "min-h-8 rounded-sm px-3 py-1.5 text-[13px] gap-1.5",
  md: "min-h-10 rounded-md px-4 py-2 text-sm gap-2",
  lg: "min-h-11 rounded-md px-5 py-2.5 text-[15px] gap-2",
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
    "inline-flex shrink-0 items-center justify-center whitespace-nowrap font-medium tracking-[-0.005em] transition-all duration-150 ease-out select-none active:scale-[0.985] motion-reduce:active:scale-100",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary",
    "disabled:pointer-events-none disabled:opacity-50",
    variantClasses[variant],
    sizeClasses[size],
    options?.fullWidth && "w-full whitespace-normal text-center leading-snug",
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
