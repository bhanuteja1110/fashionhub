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
    mark: "h-8 w-[39px]",
    wordmark: "text-[12px] tracking-[0.06em]",
    subtitle: "text-[9.5px] px-1.5 py-0.5 tracking-[0.11em]",
    gap: "gap-2",
  },
  md: {
    mark: "h-8 w-[39px] sm:h-11 sm:w-[54px]",
    wordmark: "text-[10px] sm:text-[14.5px] tracking-[0.015em] sm:tracking-[0.07em]",
    subtitle: "text-[10px] px-1.5 py-0.5 tracking-[0.11em]",
    gap: "gap-1.5 sm:gap-2.5",
  },
  lg: {
    mark: "h-12 w-[59px]",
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
        "inline-flex min-w-0 max-w-full select-none items-center",
        inverted ? "text-white" : "text-ink-primary",
        styles.gap,
        className
      )}
      aria-label={compact ? accessibleLabel : undefined}
      {...props}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/brand-logo.jpg"
        alt={compact ? accessibleLabel : ""}
        width={1024}
        height={837}
        className={cn(
          "shrink-0 rounded-md bg-[#262626] object-contain p-0.5",
          inverted
            ? "ring-1 ring-white/25"
            : "border border-border-subtle/80 shadow-subtle",
          styles.mark
        )}
        aria-hidden={compact ? undefined : true}
      />

      {!compact && (
        <span
          className={cn(
            "inline-flex min-w-0 overflow-hidden",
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
