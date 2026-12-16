import * as React from "react";
import { cn } from "../utils/cn";

export type BrandLogoSize = "sm" | "md" | "lg";

export interface BrandLogoProps extends React.HTMLAttributes<HTMLSpanElement> {
  size?: BrandLogoSize;
  subtitle?: string;
  compact?: boolean;
  inverted?: boolean;
}

const sizeMap: Record<
  BrandLogoSize,
  {
    mark: string;
    wordmark: string;
    subtitle: string;
    gap: string;
  }
> = {
  sm: {
    mark: "h-6 w-6",
    wordmark: "text-[12px] tracking-[0.06em]",
    subtitle: "text-[9.5px] px-1.5 py-0.5 tracking-[0.11em]",
    gap: "gap-2",
  },
  md: {
    mark: "h-6 w-6 sm:h-7 sm:w-7",
    wordmark: "text-[11px] sm:text-[14.5px] tracking-[0.04em] sm:tracking-[0.07em]",
    subtitle: "text-[10px] px-1.5 py-0.5 tracking-[0.11em]",
    gap: "gap-1.5 sm:gap-2.5",
  },
  lg: {
    mark: "h-9 w-9",
    wordmark: "text-[16px] sm:text-[18px] tracking-[0.08em]",
    subtitle: "text-[10.5px] px-2 py-0.5 tracking-[0.12em]",
    gap: "gap-2.5 sm:gap-3",
  },
};

export function BrandLogo({
  size = "md",
  subtitle,
  compact = false,
  inverted = false,
  className,
  ...props
}: BrandLogoProps) {
  const styles = sizeMap[size];
  const accessibleLabel = subtitle
    ? `Famous Fashion Hub ${subtitle}`
    : "Famous Fashion Hub";

  return (
    <span
      className={cn(
        "inline-flex select-none items-center",
        inverted ? "text-white" : "text-ink-primary",
        styles.gap,
        className
      )}
      aria-label={compact ? accessibleLabel : undefined}
      {...props}
    >
      <svg
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={cn("shrink-0", styles.mark)}
        aria-hidden="true"
      >
        <rect
          x="1"
          y="1"
          width="26"
          height="26"
          rx="7"
          fill={inverted ? "#FFFFFF" : "var(--brand-mark-bg, #0F1115)"}
        />
        {/* Architectural F + H monogram mark for Famous Fashion Hub */}
        <path
          d="M7.5 7.25H17.5V10H10.5V12.8H16.25V15.45H10.5V20.75H7.5V7.25Z"
          fill={inverted ? "var(--accent, #1D4ED8)" : "#FFFFFF"}
        />
        <rect
          x="18.5"
          y="12.8"
          width="2.6"
          height="7.95"
          rx="1.1"
          fill={inverted ? "#0F265C" : "var(--brand-mark-accent, var(--accent, #1D4ED8))"}
        />
        <circle
          cx="19.8"
          cy="8.75"
          r="1.55"
          fill={inverted ? "#3B82F6" : "var(--brand-mark-accent, var(--accent, #1D4ED8))"}
        />
      </svg>

      {!compact && (
        <span
          className={cn(
            "inline-flex min-w-0",
            subtitle && size === "sm"
              ? "flex-col items-start gap-0.5"
              : "items-center gap-2"
          )}
        >
          <span
            className={cn(
              "truncate whitespace-nowrap font-display font-semibold uppercase leading-none",
              inverted ? "text-white" : "text-ink-primary",
              styles.wordmark
            )}
          >
            Famous Fashion Hub
          </span>
          {subtitle ? (
            <span
              className={cn(
                "inline-flex shrink-0 items-center rounded-sm border font-semibold uppercase leading-none",
                inverted
                  ? "border-white/25 bg-white/10 text-white/90"
                  : "border-border-subtle bg-bg-secondary text-ink-secondary",
                styles.subtitle
              )}
            >
              {subtitle}
            </span>
          ) : null}
        </span>
      )}
    </span>
  );
}
