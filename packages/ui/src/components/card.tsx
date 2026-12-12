import * as React from "react";
import { cn } from "../utils/cn";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  padding?: "none" | "sm" | "md" | "lg";
  elevation?: "flat" | "subtle" | "raised" | "floating";
}

const paddingClasses: Record<NonNullable<CardProps["padding"]>, string> = {
  none: "",
  sm: "p-4",
  md: "p-6",
  lg: "p-8",
};

const elevationClasses: Record<NonNullable<CardProps["elevation"]>, string> = {
  flat: "shadow-none",
  subtle: "shadow-card ring-1 ring-inset ring-white/80",
  raised: "shadow-elevated ring-1 ring-inset ring-white/90",
  floating: "shadow-modal ring-1 ring-inset ring-white/95",
};

export const Card = React.forwardRef<HTMLDivElement, CardProps>(function Card(
  { className, interactive = false, padding = "none", elevation = "subtle", ...props },
  ref
) {
  return (
    <div
      ref={ref}
      className={cn(
        "rounded-xl border border-border-subtle bg-bg-primary text-ink-primary",
        elevationClasses[elevation],
        interactive &&
          "transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-accent/35 hover:shadow-elevated",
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
        className={cn("flex flex-col gap-1 px-6 pb-4 pt-6", className)}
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
          "font-display text-base font-semibold leading-snug tracking-[-0.02em] text-ink-primary",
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
        className={cn("px-6 py-4 first:pt-6 last:pb-6", className)}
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
            "rounded-b-lg border-t border-border-subtle bg-bg-secondary/80 py-4",
          className
        )}
        {...props}
      />
    );
  }
);
