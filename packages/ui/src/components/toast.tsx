"use client";

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from "lucide-react";
import { cn } from "../utils/cn";

export type ToastVariant = "default" | "info" | "success" | "warning" | "error";

export type ToastPosition = "bottom-right" | "top-right" | "bottom-center";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  title: string;
  description?: string;
  variant?: ToastVariant;
  duration?: number;
  action?: ToastAction;
}

export interface ToastItem extends ToastOptions {
  id: string;
  variant: ToastVariant;
}

export interface ToastContextValue {
  toast: (options: ToastOptions) => string;
  dismiss: (id: string) => void;
  dismissAll: () => void;
  toasts: ToastItem[];
}

const ToastContext = React.createContext<ToastContextValue | null>(null);

export interface ToastProviderProps {
  children: React.ReactNode;
  maxToasts?: number;
  defaultDuration?: number;
  position?: ToastPosition;
}

const positionClasses: Record<ToastPosition, string> = {
  "bottom-right": "bottom-4 left-4 right-4 items-end sm:left-auto sm:bottom-6 sm:right-6",
  "top-right": "top-4 left-4 right-4 items-end sm:left-auto sm:top-6 sm:right-6",
  "bottom-center": "bottom-4 left-1/2 -translate-x-1/2 items-center sm:bottom-6",
};

const variantIconStyles: Record<ToastVariant, string> = {
  default: "text-ink-primary",
  info: "text-accent",
  success: "text-status-success",
  warning: "text-status-warning",
  error: "text-status-error",
};

function ToastIcon({ variant }: { variant: ToastVariant }) {
  switch (variant) {
    case "success":
      return <CheckCircle2 className="h-[18px] w-[18px]" aria-hidden="true" />;
    case "warning":
      return <AlertTriangle className="h-[18px] w-[18px]" aria-hidden="true" />;
    case "error":
      return <AlertCircle className="h-[18px] w-[18px]" aria-hidden="true" />;
    case "info":
      return <Info className="h-[18px] w-[18px]" aria-hidden="true" />;
    case "default":
    default:
      return null;
  }
}

let toastCounter = 0;

export function ToastProvider({
  children,
  maxToasts = 5,
  defaultDuration = 4500,
  position = "bottom-right",
}: ToastProviderProps) {
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const timersRef = React.useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  const clearTimer = React.useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing !== undefined) {
      clearTimeout(existing);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = React.useCallback(
    (id: string) => {
      clearTimer(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    },
    [clearTimer]
  );

  const dismissAll = React.useCallback(() => {
    timersRef.current.forEach((timer) => clearTimeout(timer));
    timersRef.current.clear();
    setToasts([]);
  }, []);

  const toast = React.useCallback(
    (options: ToastOptions): string => {
      toastCounter += 1;
      const id = `spread-toast-${Date.now()}-${toastCounter}`;
      const duration =
        options.duration !== undefined ? options.duration : defaultDuration;

      const nextItem: ToastItem = {
        ...options,
        id,
        variant: options.variant ?? "default",
      };

      setToasts((prev) => {
        const next = [...prev, nextItem];
        if (next.length > maxToasts) {
          const evicted = next.slice(0, next.length - maxToasts);
          evicted.forEach((item) => clearTimer(item.id));
          return next.slice(next.length - maxToasts);
        }
        return next;
      });

      if (duration > 0) {
        const timer = setTimeout(() => {
          dismiss(id);
        }, duration);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [clearTimer, defaultDuration, dismiss, maxToasts]
  );

  React.useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const contextValue = React.useMemo<ToastContextValue>(
    () => ({ toast, dismiss, dismissAll, toasts }),
    [toast, dismiss, dismissAll, toasts]
  );

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <div
        role="region"
        aria-label="Notifications"
        aria-live="polite"
        aria-atomic="false"
        className={cn(
          "pointer-events-none fixed z-[60] flex max-w-full flex-col gap-2.5 sm:w-full sm:max-w-[380px]",
          positionClasses[position]
        )}
      >
        {toasts.map((item) => {
          const icon = <ToastIcon variant={item.variant} />;
          const isAlert = item.variant === "error" || item.variant === "warning";

          return (
            <div
              key={item.id}
              role={isAlert ? "alert" : "status"}
              className={cn(
                "spread-animate-toast pointer-events-auto flex w-full items-start gap-3 rounded-lg border border-border-subtle bg-bg-primary p-4 text-ink-primary shadow-elevated",
                item.variant === "error" && "border-status-error/30"
              )}
            >
              {item.variant !== "default" ? (
                <span
                  className={cn(
                    "mt-0.5 shrink-0",
                    variantIconStyles[item.variant]
                  )}
                >
                  {icon}
                </span>
              ) : null}

              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold leading-snug text-ink-primary">
                  {item.title}
                </p>
                {item.description ? (
                  <p className="mt-0.5 text-[13px] leading-relaxed text-ink-secondary">
                    {item.description}
                  </p>
                ) : null}
                {item.action ? (
                  <button
                    type="button"
                    onClick={() => {
                      item.action?.onClick();
                      dismiss(item.id);
                    }}
                    className="mt-2 inline-flex text-[13px] font-medium text-accent hover:text-accent-hover focus-visible:outline-none focus-visible:underline"
                  >
                    {item.action.label}
                  </button>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
                className="-mr-1 -mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-ink-secondary transition-colors hover:bg-bg-secondary hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = React.useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a <ToastProvider>.");
  }
  return ctx;
}
