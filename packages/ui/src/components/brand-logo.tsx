import * as React from "react";
import { cn } from "../utils/cn";

export type BrandLogoSize = "sm" | "md" | "lg";

export interface BrandLogoProps extends React.HTMLAttributes<HTMLSpanElement> {
  size?: BrandLogoSize;
  subtitle?: string;
  compact?: boolean;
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
    wordmark: "text-[14px] tracking-[0.18em]",
    subtitle: "text-[10px] px-1.5 py-0.5 tracking-[0.12em]",
    gap: "gap-2",
  },
  md: {
    mark: "h-7 w-7",
    wordmark: "text-[16px] tracking-[0.2em]",
    subtitle: "text-[10.5px] px-1.5 py-0.5 tracking-[0.12em]",
    gap: "gap-2.5",
  },
  lg: {
    mark: "h-9 w-9",
    wordmark: "text-[20px] tracking-[0.22em]",
    subtitle: "text-[11px] px-2 py-0.5 tracking-[0.14em]",
    gap: "gap-3",
  },
};

export function BrandLogo({
  size = "md",
  subtitle,
  compact = false,
  className,
  ...props
}: BrandLogoProps) {
  const styles = sizeMap[size];
  const accessibleLabel = subtitle ? `SPREAD ${subtitle}` : "SPREAD";

  return (
    <span
      className={cn(
        "inline-flex select-none items-center text-ink-primary",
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
          fill="#111318"
        />
        <rect x="6.5" y="7" width="10.5" height="3" rx="1.5" fill="#FFFFFF" />
        <rect x="6.5" y="12.5" width="15" height="3" rx="1.5" fill="#FFFFFF" />
        <rect x="11" y="18" width="10.5" height="3" rx="1.5" fill="#FFFFFF" />
        <circle cx="20" cy="8.5" r="1.75" fill="#2563EB" />
      </svg>

      {!compact && (
        <span className="inline-flex items-center gap-2">
          <span
            className={cn(
              "font-semibold uppercase leading-none text-ink-primary",
              styles.wordmark
            )}
          >
            SPREAD
          </span>
          {subtitle ? (
            <span
              className={cn(
                "inline-flex items-center rounded-sm border border-border-subtle bg-bg-secondary font-semibold uppercase leading-none text-ink-secondary",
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
