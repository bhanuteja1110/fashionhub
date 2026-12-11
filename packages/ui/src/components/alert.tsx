import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from "lucide-react";
import { cn } from "../utils/cn";

export type AlertVariant = "info" | "success" | "warning" | "error";

export interface AlertProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  variant?: AlertVariant;
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  icon?: React.ReactNode | false;
  onDismiss?: () => void;
}

const variantStyles: Record<
  AlertVariant,
  { container: string; icon: string; title: string; description: string }
> = {
  info: {
    container: "border-[#BFDBFE] bg-[#EFF6FF]",
    icon: "text-[#1D4ED8]",
    title: "text-[#1E3A8A]",
    description: "text-[#1E40AF]",
  },
  success: {
    container: "border-[#BBF7D0] bg-[#F0FDF4]",
    icon: "text-status-success",
    title: "text-[#14532D]",
    description: "text-[#166534]",
  },
  warning: {
    container: "border-[#FDE68A] bg-[#FFFBEB]",
    icon: "text-status-warning",
    title: "text-[#78350F]",
    description: "text-[#92400E]",
  },
  error: {
    container: "border-[#FECACA] bg-[#FEF2F2]",
    icon: "text-status-error",
    title: "text-[#7F1D1D]",
    description: "text-[#991B1B]",
  },
};

function DefaultAlertIcon({ variant }: { variant: AlertVariant }) {
  switch (variant) {
    case "success":
      return <CheckCircle2 className="h-[18px] w-[18px]" aria-hidden="true" />;
    case "warning":
      return <AlertTriangle className="h-[18px] w-[18px]" aria-hidden="true" />;
    case "error":
      return <AlertCircle className="h-[18px] w-[18px]" aria-hidden="true" />;
    case "info":
    default:
      return <Info className="h-[18px] w-[18px]" aria-hidden="true" />;
  }
}

export function Alert({
  variant = "info",
  title,
  description,
  action,
  icon,
  onDismiss,
  className,
  children,
  ...props
}: AlertProps) {
  const styles = variantStyles[variant];
  const role = variant === "error" || variant === "warning" ? "alert" : "status";

  return (
    <div
      role={role}
      className={cn(
        "flex items-start gap-3 rounded-lg border px-4 py-3 text-sm",
        styles.container,
        className
      )}
      {...props}
    >
      {icon !== false ? (
        <span className={cn("mt-0.5 shrink-0", styles.icon)}>
          {icon ?? <DefaultAlertIcon variant={variant} />}
        </span>
      ) : null}

      <div className="min-w-0 flex-1">
        {title ? (
          <p className={cn("font-semibold leading-snug", styles.title)}>
            {title}
          </p>
        ) : null}
        {description ? (
          <p
            className={cn(
              "leading-relaxed",
              title && "mt-0.5",
              styles.description
            )}
          >
            {description}
          </p>
        ) : null}
        {children ? (
          <div
            className={cn((title || description) && "mt-1", styles.description)}
          >
            {children}
          </div>
        ) : null}
        {action ? <div className="mt-2.5">{action}</div> : null}
      </div>

      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss alert"
          className={cn(
            "-mr-1 -mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
            styles.title
          )}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
