"use client";

import { Check } from "lucide-react";
import { cn } from "@spread/ui";
import { CHECKOUT_STEPS, type CheckoutStep } from "./checkout-types";

export interface CheckoutStepperProps {
  currentStep: CheckoutStep;
  maxReachedStep: CheckoutStep;
  disabled?: boolean;
  onSelectStep: (step: CheckoutStep) => void;
}

export function CheckoutStepper({
  currentStep,
  maxReachedStep,
  disabled = false,
  onSelectStep,
}: CheckoutStepperProps) {
  const activeStepMeta = CHECKOUT_STEPS.find((s) => s.step === currentStep);

  return (
    <nav aria-label="Checkout steps" className="w-full">
      <div className="rounded-xl border border-border-subtle bg-bg-primary px-3 py-3.5 sm:px-6 sm:py-4">
        <ol className="grid grid-cols-4 items-start gap-1 sm:gap-2">
          {CHECKOUT_STEPS.map((item, idx) => {
            const isCurrent = item.step === currentStep;
            const isCompleted = item.step < currentStep;
            const isReachable =
              !disabled && item.step < currentStep && item.step <= maxReachedStep;

            return (
              <li key={item.step} className="relative flex flex-col items-center">
                {/* Connector bar to next step */}
                {idx < CHECKOUT_STEPS.length - 1 ? (
                  <div
                    aria-hidden="true"
                    className={cn(
                      "absolute left-1/2 top-4 h-[2px] w-full -translate-y-1/2 transition-colors duration-200",
                      item.step < currentStep ? "bg-accent" : "bg-border-subtle"
                    )}
                  />
                ) : null}

                <button
                  type="button"
                  disabled={!isReachable}
                  onClick={() => {
                    if (isReachable) onSelectStep(item.step);
                  }}
                  aria-current={isCurrent ? "step" : undefined}
                  aria-label={
                    isReachable
                      ? `Go back to step ${item.step}: ${item.title}`
                      : `Step ${item.step}: ${item.title}`
                  }
                  className={cn(
                    "group relative z-10 flex flex-col items-center gap-1.5 rounded-md px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2",
                    isReachable ? "cursor-pointer" : "cursor-default"
                  )}
                >
                  <span
                    className={cn(
                      "spread-tabular flex h-8 w-8 items-center justify-center rounded-full border text-xs font-semibold transition-all duration-200 sm:h-8 sm:w-8",
                      isCompleted &&
                        "border-accent bg-accent text-white group-hover:bg-accent-hover",
                      isCurrent &&
                        "border-accent bg-accent text-white ring-4 ring-accent/15",
                      !isCompleted &&
                        !isCurrent &&
                        "border-border-subtle bg-bg-secondary text-ink-muted"
                    )}
                  >
                    {isCompleted ? (
                      <Check className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
                    ) : (
                      item.step
                    )}
                  </span>

                  <span
                    className={cn(
                      "text-center text-[11px] leading-tight transition-colors sm:text-xs",
                      isCurrent
                        ? "font-semibold text-ink-primary"
                        : isCompleted
                          ? "font-medium text-accent group-hover:underline"
                          : "font-medium text-ink-muted"
                    )}
                  >
                    {item.shortLabel}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        <div className="mt-3 flex items-center justify-between border-t border-border-subtle/70 pt-2.5 text-xs text-ink-secondary sm:hidden">
          <span>
            Step <strong className="text-ink-primary">{currentStep} of 4</strong>
          </span>
          <span className="font-medium text-ink-primary">
            {activeStepMeta?.title}
          </span>
        </div>
      </div>
    </nav>
  );
}
