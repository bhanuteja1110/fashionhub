"use client";

import * as React from "react";
import { Check, Minus } from "lucide-react";
import { cn } from "../utils/cn";

export interface SwitchProps
  extends Omit<
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    "onChange" | "role" | "aria-checked"
  > {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  size?: "sm" | "md";
  label?: React.ReactNode;
  description?: string;
  name?: string;
}

export const Switch = React.forwardRef<HTMLButtonElement, SwitchProps>(
  function Switch(
    {
      checked,
      defaultChecked = false,
      onCheckedChange,
      disabled = false,
      size = "md",
      label,
      description,
      name,
      id,
      className,
      onClick,
      ...props
    },
    ref
  ) {
    const generatedId = React.useId();
    const switchId = id ?? generatedId;
    const isControlled = checked !== undefined;
    const [uncontrolledChecked, setUncontrolledChecked] =
      React.useState(defaultChecked);
    const isChecked = isControlled ? checked : uncontrolledChecked;

    const handleToggle = (event: React.MouseEvent<HTMLButtonElement>) => {
      if (disabled) return;
      const next = !isChecked;
      if (!isControlled) {
        setUncontrolledChecked(next);
      }
      onCheckedChange?.(next);
      onClick?.(event);
    };

    const trackSize = size === "sm" ? "h-5 w-9" : "h-6 w-11";
    const thumbSize = size === "sm" ? "h-4 w-4" : "h-5 w-5";
    const thumbTranslate =
      size === "sm"
        ? isChecked
          ? "translate-x-4"
          : "translate-x-0"
        : isChecked
          ? "translate-x-5"
          : "translate-x-0";

    const button = (
      <button
        ref={ref}
        id={switchId}
        type="button"
        role="switch"
        aria-checked={isChecked}
        disabled={disabled}
        onClick={handleToggle}
        className={cn(
          "relative inline-flex shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-150",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary",
          "disabled:cursor-not-allowed disabled:opacity-50",
          trackSize,
          isChecked ? "bg-accent" : "bg-border-strong",
          !label && !description && className
        )}
        {...props}
      >
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none inline-block rounded-full bg-white shadow-subtle transition-transform duration-150",
            thumbSize,
            thumbTranslate
          )}
        />
        {name ? (
          <input
            type="checkbox"
            name={name}
            checked={isChecked}
            onChange={() => {}}
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
          />
        ) : null}
      </button>
    );

    if (!label && !description) {
      return button;
    }

    return (
      <div
        className={cn(
          "inline-flex items-start gap-3",
          disabled && "opacity-60",
          className
        )}
      >
        {button}
        <div className="flex flex-col gap-0.5 pt-0.5">
          {label ? (
            <label
              htmlFor={switchId}
              className={cn(
                "text-sm font-medium leading-snug text-ink-primary",
                disabled ? "cursor-not-allowed" : "cursor-pointer"
              )}
            >
              {label}
            </label>
          ) : null}
          {description ? (
            <span className="text-[12.5px] leading-snug text-ink-secondary">
              {description}
            </span>
          ) : null}
        </div>
      </div>
    );
  }
);

export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  indeterminate?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  label?: React.ReactNode;
  description?: string;
  error?: boolean;
}

export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  function Checkbox(
    {
      className,
      id,
      indeterminate = false,
      onCheckedChange,
      onChange,
      label,
      description,
      error = false,
      disabled = false,
      ...props
    },
    forwardedRef
  ) {
    const generatedId = React.useId();
    const checkboxId = id ?? generatedId;
    const innerRef = React.useRef<HTMLInputElement | null>(null);

    React.useEffect(() => {
      if (innerRef.current) {
        innerRef.current.indeterminate = indeterminate;
      }
    }, [indeterminate]);

    const setRefs = React.useCallback(
      (node: HTMLInputElement | null) => {
        innerRef.current = node;
        if (typeof forwardedRef === "function") {
          forwardedRef(node);
        } else if (forwardedRef) {
          forwardedRef.current = node;
        }
      },
      [forwardedRef]
    );

    const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
      onChange?.(event);
      onCheckedChange?.(event.target.checked);
    };

    const box = (
      <span className="relative inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center">
        <input
          ref={setRefs}
          id={checkboxId}
          type="checkbox"
          disabled={disabled}
          aria-invalid={error || undefined}
          onChange={handleChange}
          className="peer sr-only"
          {...props}
        />
        <span
          aria-hidden="true"
          className={cn(
            "inline-flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border bg-bg-primary shadow-subtle transition-colors duration-150",
            "border-border-strong peer-hover:border-ink-muted",
            "peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-bg-primary",
            "peer-checked:border-accent peer-checked:bg-accent peer-checked:[&>svg]:opacity-100",
            "peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
            error && "border-status-error peer-focus-visible:ring-status-error",
            indeterminate && "border-accent bg-accent [&>svg]:opacity-100"
          )}
        >
          {indeterminate ? (
            <Minus className="h-3 w-3 text-white" strokeWidth={2.75} />
          ) : (
            <Check
              className="h-3 w-3 text-white opacity-0 transition-opacity duration-100"
              strokeWidth={2.75}
            />
          )}
        </span>
      </span>
    );

    if (!label && !description) {
      return (
        <label
          htmlFor={checkboxId}
          className={cn(
            "inline-flex items-center",
            disabled ? "cursor-not-allowed" : "cursor-pointer",
            className
          )}
        >
          {box}
        </label>
      );
    }

    return (
      <label
        htmlFor={checkboxId}
        className={cn(
          "inline-flex items-start gap-2.5 select-none",
          disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
          className
        )}
      >
        <span className="pt-0.5">{box}</span>
        <span className="flex flex-col gap-0.5">
          {label ? (
            <span className="text-sm font-medium leading-snug text-ink-primary">
              {label}
            </span>
          ) : null}
          {description ? (
            <span className="text-[12.5px] leading-snug text-ink-secondary">
              {description}
            </span>
          ) : null}
        </span>
      </label>
    );
  }
);
