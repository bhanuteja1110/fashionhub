import * as React from "react";
import { cn } from "../utils/cn";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  padding?: "none" | "sm" | "md" | "lg";
}

const paddingClasses: Record<NonNullable<CardProps["padding"]>, string> = {
  none: "",
  sm: "p-4",
  md: "p-6",
  lg: "p-8",
};

export const Card = React.forwardRef<HTMLDivElement, CardProps>(function Card(
  { className, interactive = false, padding = "none", ...props },
  ref
) {
  return (
    <div
      ref={ref}
      className={cn(
        "rounded-lg border border-border-subtle bg-bg-primary text-ink-primary shadow-subtle",
        interactive &&
          "transition-all duration-150 hover:border-[#D5D9E2] hover:shadow-card",
        paddingClasses[padding],
        className
      )}
      {...props}
    />
  );
});

export type CardHeaderProps = React.HTMLAttributes<HTMLDivElement>;

export const CardHeader = React.forwardRef<HTMLDivElement, CardHeaderProps>(
  function CardHeader({ className, ...props }, ref) {
    return (
      <div
        ref={ref}
        className={cn("flex flex-col gap-1 px-6 pt-6 pb-4", className)}
        {...props}
      />
    );
  }
);

export type CardTitleProps = React.HTMLAttributes<HTMLHeadingElement>;

export const CardTitle = React.forwardRef<HTMLHeadingElement, CardTitleProps>(
  function CardTitle({ className, ...props }, ref) {
    return (
      <h3
        ref={ref}
        className={cn(
          "text-base font-semibold leading-snug tracking-[-0.015em] text-ink-primary",
          className
        )}
        {...props}
      />
    );
  }
);

export type CardDescriptionProps = React.HTMLAttributes<HTMLParagraphElement>;

export const CardDescription = React.forwardRef<
  HTMLParagraphElement,
  CardDescriptionProps
>(function CardDescription({ className, ...props }, ref) {
  return (
    <p
      ref={ref}
      className={cn("text-sm leading-relaxed text-ink-secondary", className)}
      {...props}
    />
  );
});

export type CardContentProps = React.HTMLAttributes<HTMLDivElement>;

export const CardContent = React.forwardRef<HTMLDivElement, CardContentProps>(
  function CardContent({ className, ...props }, ref) {
    return (
      <div
        ref={ref}
        className={cn(
          "px-6 py-4 first:pt-6 last:pb-6",
          className
        )}
        {...props}
      />
    );
  }
);

export interface CardFooterProps extends React.HTMLAttributes<HTMLDivElement> {
  bordered?: boolean;
}

export const CardFooter = React.forwardRef<HTMLDivElement, CardFooterProps>(
  function CardFooter({ className, bordered = false, ...props }, ref) {
    return (
      <div
        ref={ref}
        className={cn(
          "flex items-center gap-3 px-6 pb-6 pt-2",
          bordered &&
            "rounded-b-lg border-t border-border-subtle bg-bg-secondary py-4",
          className
        )}
        {...props}
      />
    );
  }
);
