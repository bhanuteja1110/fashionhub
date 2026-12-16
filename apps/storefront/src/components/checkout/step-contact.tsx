"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Mail, Phone, User } from "lucide-react";
import { Button, FormField, Input } from "@spread/ui";
import type { CheckoutContactValues } from "./checkout-types";

export interface StepContactProps {
  values: CheckoutContactValues;
  errors: Partial<Record<keyof CheckoutContactValues, string>>;
  isGuest: boolean;
  isBuyNow: boolean;
  itemCount: number;
  submitting: boolean;
  onChange: (field: keyof CheckoutContactValues, value: string) => void;
  onContinue: () => void;
}

export function StepContact({
  values,
  errors,
  isGuest,
  isBuyNow,
  itemCount,
  submitting,
  onChange,
  onContinue,
}: StepContactProps) {
  const [loginHref, setLoginHref] = React.useState("/login?next=%2Fcheckout");

  React.useEffect(() => {
    if (!isBuyNow || typeof window === "undefined") return;
    setLoginHref(
      `/login?next=${encodeURIComponent(
        `${window.location.pathname}${window.location.search}`
      )}`
    );
  }, [isBuyNow]);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onContinue();
  };

  return (
    <section
      aria-labelledby="checkout-step-contact-heading"
      className="rounded-xl border border-border-subtle bg-bg-primary p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle pb-4">
        <div>
          <h2
            id="checkout-step-contact-heading"
            className="font-display text-xl font-semibold tracking-[-0.02em] text-ink-primary sm:text-[22px]"
          >
            Contact Details
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Used for order confirmation and delivery updates.
          </p>
        </div>

        {isGuest ? (
          <p className="text-xs text-ink-secondary">
            Have an account?{" "}
            <Link href={loginHref} className="font-semibold text-accent hover:underline">
              Sign in
            </Link>
          </p>
        ) : null}
      </div>

      <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-4">
        <FormField
          label="Full Name"
          htmlFor="checkout-full-name"
          required
          error={errors.full_name}
        >
          <Input
            id="checkout-full-name"
            name="full_name"
            type="text"
            autoComplete="name"
            placeholder="e.g., Asha Rao"
            value={values.full_name}
            error={Boolean(errors.full_name)}
            disabled={submitting}
            leftIcon={<User className="h-4 w-4 text-ink-muted" aria-hidden="true" />}
            className="h-12 text-base sm:h-11 sm:text-[15px]"
            onChange={(e) => onChange("full_name", e.target.value)}
          />
        </FormField>

        <FormField
          label="Mobile Number"
          htmlFor="checkout-phone"
          required
          hint="10-digit Indian mobile number (+91) for courier updates"
          error={errors.phone}
        >
          <Input
            id="checkout-phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={16}
            placeholder="98765 43210"
            value={values.phone}
            error={Boolean(errors.phone)}
            disabled={submitting}
            leftIcon={<Phone className="h-4 w-4 text-ink-muted" aria-hidden="true" />}
            className="h-12 text-base sm:h-11 sm:text-[15px]"
            onChange={(e) => onChange("phone", e.target.value)}
          />
        </FormField>

        <FormField
          label="Email Address"
          htmlFor="checkout-email"
          required
          hint="Your digital receipt and tracking link will be sent here"
          error={errors.email}
        >
          <Input
            id="checkout-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={values.email}
            error={Boolean(errors.email)}
            disabled={submitting}
            leftIcon={<Mail className="h-4 w-4 text-ink-muted" aria-hidden="true" />}
            className="h-12 text-base sm:h-11 sm:text-[15px]"
            onChange={(e) => onChange("email", e.target.value)}
          />
        </FormField>

        <div className="flex flex-col gap-3 border-t border-border-subtle pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-ink-muted">
            {itemCount} {itemCount === 1 ? "item" : "items"} in your order
          </p>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={submitting}
            rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
            className="min-h-[48px] w-full sm:w-auto sm:min-w-[200px]"
          >
            Continue to Delivery
          </Button>
        </div>
      </form>
    </section>
  );
}
