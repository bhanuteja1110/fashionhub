import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "../utils/cn";

export type FieldSize = "sm" | "md" | "lg";

const fieldSizeClasses: Record<FieldSize, string> = {
  sm: "h-8 px-2.5 text-[13px] rounded-sm",
  md: "h-10 px-3 text-sm rounded-md",
  lg: "h-11 px-3.5 text-[15px] rounded-md",
};

const baseControlClasses =
  "w-full border border-border-subtle bg-bg-primary text-ink-primary placeholder:text-ink-muted shadow-[inset_0_1px_2px_rgba(11,23,54,0.03),0_1px_2px_rgba(11,23,54,0.03)] transition-all duration-150 hover:border-border-strong focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15 focus:shadow-[0_2px_10px_-2px_rgb(var(--accent-rgb,29_78_216)/0.18)] disabled:cursor-not-allowed disabled:bg-bg-secondary disabled:text-ink-secondary disabled:shadow-none";

const errorControlClasses =
  "border-status-error hover:border-status-error focus:border-status-error focus:ring-status-error/15";

export interface LabelProps
  extends React.LabelHTMLAttributes<HTMLLabelElement> {
  required?: boolean;
}

export const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  function Label({ className, required, children, ...props }, ref) {
    return (
      <label
        ref={ref}
        className={cn(
          "inline-flex items-center gap-1 text-[13px] font-medium leading-none tracking-[-0.005em] text-ink-primary peer-disabled:cursor-not-allowed peer-disabled:opacity-60",
          className
        )}
        {...props}
      >
        <span>{children}</span>
        {required ? (
          <span className="text-status-error" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
    );
  }
);

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: boolean;
  inputSize?: FieldSize;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  function Input(
    {
      className,
      error = false,
      inputSize = "md",
      leftIcon,
      rightIcon,
      type = "text",
      "aria-invalid": ariaInvalid,
      ...props
    },
    ref
  ) {
    const isInvalid = Boolean(
      error || ariaInvalid === true || ariaInvalid === "true"
    );
    const inputElement = (
      <input
        ref={ref}
        type={type}
        aria-invalid={isInvalid || undefined}
        className={cn(
          baseControlClasses,
          fieldSizeClasses[inputSize],
          isInvalid && errorControlClasses,
          leftIcon ? "pl-9" : undefined,
          rightIcon ? "pr-9" : undefined,
          className
        )}
        {...props}
      />
    );

    if (!leftIcon && !rightIcon) {
      return inputElement;
    }

    return (
      <div className="relative flex w-full items-center">
        {leftIcon ? (
          <span
            className="pointer-events-none absolute left-3 inline-flex items-center text-ink-muted"
            aria-hidden="true"
          >
            {leftIcon}
          </span>
        ) : null}
        {inputElement}
        {rightIcon ? (
          <span className="absolute right-3 inline-flex items-center text-ink-muted">
            {rightIcon}
          </span>
        ) : null}
      </div>
    );
  }
);

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  function Textarea(
    { className, error = false, rows = 4, "aria-invalid": ariaInvalid, ...props },
    ref
  ) {
    const isInvalid = Boolean(
      error || ariaInvalid === true || ariaInvalid === "true"
    );

    return (
      <textarea
        ref={ref}
        rows={rows}
        aria-invalid={isInvalid || undefined}
        className={cn(
          baseControlClasses,
          "min-h-[96px] rounded-md px-3 py-2.5 text-sm leading-relaxed",
          isInvalid && errorControlClasses,
          className
        )}
        {...props}
      />
    );
  }
);

export interface SelectOption {
  label: string;
  value: string;
  disabled?: boolean;
}

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  error?: boolean;
  selectSize?: FieldSize;
  options?: SelectOption[];
  placeholder?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  function Select(
    {
      className,
      error = false,
      selectSize = "md",
      options,
      placeholder,
      children,
      "aria-invalid": ariaInvalid,
      ...props
    },
    ref
  ) {
    const isInvalid = Boolean(
      error || ariaInvalid === true || ariaInvalid === "true"
    );

    return (
      <div className="relative w-full">
        <select
          ref={ref}
          aria-invalid={isInvalid || undefined}
          className={cn(
            baseControlClasses,
            fieldSizeClasses[selectSize],
            "spread-select cursor-pointer appearance-none bg-none [background-image:none] pr-9",
            isInvalid && errorControlClasses,
            className
          )}
          {...props}
        >
          {placeholder !== undefined ? (
            <option value="" disabled={props.required}>
              {placeholder}
            </option>
          ) : null}
          {options
            ? options.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  disabled={opt.disabled}
                >
                  {opt.label}
                </option>
              ))
            : children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
          aria-hidden="true"
        />
      </div>
    );
  }
);

export interface FormFieldProps {
  label?: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

export function FormField({
  label,
  htmlFor,
  hint,
  error,
  required = false,
  className,
  children,
}: FormFieldProps) {
  const generatedId = React.useId();
  const fieldId = htmlFor ?? generatedId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;

  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  let enhancedChild = children;
  if (React.isValidElement<Record<string, unknown>>(children)) {
    const childType = children.type;
    const isCustomControl =
      childType === Input || childType === Textarea || childType === Select;
    const isNativeControl =
      childType === "input" ||
      childType === "textarea" ||
      childType === "select";

    if (isCustomControl || isNativeControl) {
      const existingDescribedBy =
        typeof children.props["aria-describedby"] === "string"
          ? children.props["aria-describedby"]
          : undefined;
      const mergedDescribedBy =
        [existingDescribedBy, describedBy].filter(Boolean).join(" ") ||
        undefined;

      const injectedProps: Record<string, unknown> = {
        id: children.props.id ?? fieldId,
        "aria-describedby": mergedDescribedBy,
        "aria-invalid":
          children.props["aria-invalid"] ?? (error ? true : undefined),
      };

      if (isCustomControl && children.props.error === undefined && error) {
        injectedProps.error = true;
      }

      enhancedChild = React.cloneElement(children, injectedProps);
    }
  }

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label ? (
        <Label htmlFor={fieldId} required={required}>
          {label}
        </Label>
      ) : null}

      {enhancedChild}

      {error ? (
        <p
          id={errorId}
          role="alert"
          className="text-[12.5px] leading-snug text-status-error"
        >
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-[12.5px] leading-snug text-ink-secondary">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
