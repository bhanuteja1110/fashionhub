"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, X } from "lucide-react";
import { cn } from "../utils/cn";
import { lockBodyScroll } from "../utils/scroll-lock";
import { Button } from "./button";

export type DialogSize = "sm" | "md" | "lg" | "xl";

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  children?: React.ReactNode;
  size?: DialogSize;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  showCloseButton?: boolean;
  className?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
}

const sizeClasses: Record<DialogSize, string> = {
  sm: "max-w-[420px]",
  md: "max-w-[540px]",
  lg: "max-w-[700px]",
  xl: "max-w-[920px]",
};

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

export function Dialog({
  open,
  onClose,
  title,
  description,
  header,
  footer,
  children,
  size = "md",
  closeOnBackdrop = true,
  closeOnEscape = true,
  showCloseButton = true,
  className,
  ariaLabelledBy,
  ariaDescribedBy,
}: DialogProps) {
  const [mounted, setMounted] = React.useState(false);
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const onCloseRef = React.useRef(onClose);
  const titleId = React.useId();
  const descriptionId = React.useId();

  React.useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (!open) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const unlockScroll = lockBodyScroll();

    const frameId = window.requestAnimationFrame(() => {
      panelRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && closeOnEscape) {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key === "Tab" && panelRef.current) {
        const focusable = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (!first || !last) {
          event.preventDefault();
          panelRef.current.focus();
          return;
        }

        if (event.shiftKey) {
          if (
            document.activeElement === first ||
            document.activeElement === panelRef.current
          ) {
            event.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.cancelAnimationFrame(frameId);
      document.removeEventListener("keydown", handleKeyDown);
      unlockScroll();
      previouslyFocused?.focus();
    };
  }, [open, closeOnEscape]);

  if (!mounted || !open) {
    return null;
  }

  const hasDefaultHeader = Boolean(title || description || showCloseButton);

  return createPortal(
    <div
      className="spread-animate-fade fixed inset-0 z-50 flex items-center justify-center bg-[#0F1115]/45 p-4 backdrop-blur-[2px] sm:p-6"
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={ariaLabelledBy ?? (title ? titleId : undefined)}
        aria-describedby={
          ariaDescribedBy ?? (description ? descriptionId : undefined)
        }
        tabIndex={-1}
        className={cn(
          "spread-animate-dialog relative flex max-h-[calc(100vh-2rem)] w-full flex-col overflow-hidden rounded-xl border border-border-subtle bg-bg-primary text-ink-primary shadow-modal outline-none sm:max-h-[calc(100vh-3rem)]",
          sizeClasses[size],
          className
        )}
      >
        {header !== undefined ? (
          <div className="border-b border-border-subtle px-6 py-4">{header}</div>
        ) : hasDefaultHeader ? (
          <div className="flex items-start justify-between gap-4 border-b border-border-subtle px-6 py-5">
            <div className="min-w-0 flex-1">
              {title ? (
                <h2
                  id={titleId}
                  className="font-display text-[17px] font-semibold leading-snug tracking-[-0.02em] text-ink-primary"
                >
                  {title}
                </h2>
              ) : null}
              {description ? (
                <p
                  id={descriptionId}
                  className="mt-1 text-sm leading-relaxed text-ink-secondary"
                >
                  {description}
                </p>
              ) : null}
            </div>
            {showCloseButton ? (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="-mr-1.5 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-bg-secondary hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : null}

        {children !== undefined && children !== null ? (
          <div className="spread-scrollbar flex-1 overflow-y-auto px-6 py-5">
            {children}
          </div>
        ) : null}

        {footer !== undefined && footer !== null ? (
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border-subtle bg-bg-secondary/80 px-6 py-4">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  );
}

export type ConfirmDialogTone = "danger" | "primary";

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: React.ReactNode;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmDialogTone;
  loading?: boolean;
  disabled?: boolean;
  children?: React.ReactNode;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "primary",
  loading = false,
  disabled = false,
  children,
}: ConfirmDialogProps) {
  const titleId = React.useId();
  const descriptionId = React.useId();

  const handleSafeClose = () => {
    if (!loading) {
      onClose();
    }
  };

  return (
    <Dialog
      open={open}
      onClose={handleSafeClose}
      size="sm"
      closeOnBackdrop={!loading}
      closeOnEscape={!loading}
      showCloseButton={!loading}
      ariaLabelledBy={titleId}
      ariaDescribedBy={description ? descriptionId : undefined}
      header={
        <div className="flex items-start gap-3.5 py-1">
          {tone === "danger" ? (
            <div
              className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-status-error/25 bg-[#FEF2F2] text-status-error"
              aria-hidden="true"
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
          ) : null}
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="font-display text-base font-semibold leading-snug tracking-[-0.02em] text-ink-primary"
            >
              {title}
            </h2>
            {description ? (
              <p
                id={descriptionId}
                className="mt-1 text-sm leading-relaxed text-ink-secondary"
              >
                {description}
              </p>
            ) : null}
          </div>
          {!loading ? (
            <button
              type="button"
              onClick={handleSafeClose}
              aria-label="Close confirmation dialog"
              className="-mr-1.5 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-bg-secondary hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      }
      footer={
        <>
          <Button
            variant="outline"
            size="md"
            onClick={handleSafeClose}
            disabled={loading}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            size="md"
            onClick={onConfirm}
            loading={loading}
            disabled={disabled || loading}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}
