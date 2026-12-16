"use client";

import * as React from "react";
import { ArrowLeft, ArrowRight, Check, CreditCard, Wallet } from "lucide-react";
import {
  formatCurrency,
  type CodAdvanceSplit,
  type PaymentMethod,
} from "@spread/shared";
import { Alert, Button, cn, FormField, Input, Textarea } from "@spread/ui";

export interface StepPaymentProps {
  currency: string;
  orderTotal: number;
  onlinePaymentAvailable: boolean;
  codEnabled: boolean;
  codOverLimit: boolean;
  codMax: number | null;
  codSelectable: boolean;
  codSplit: CodAdvanceSplit;
  codAdvanceInput: string;
  codAdvanceQuickPicks: { label: string; amount: number }[];
  codRequiresMissingGateway: boolean;
  noPaymentMethodsAvailable: boolean;
  paymentMethod: PaymentMethod;
  notes: string;
  errorMessage: string | null;
  submitting: boolean;
  onSelectMethod: (method: PaymentMethod) => void;
  onChangeCodAdvance: (value: string) => void;
  onChangeNotes: (value: string) => void;
  onBack: () => void;
  onContinue: () => void;
}

export function StepPayment({
  currency,
  orderTotal,
  onlinePaymentAvailable,
  codEnabled,
  codOverLimit,
  codMax,
  codSelectable,
  codSplit,
  codAdvanceInput,
  codAdvanceQuickPicks,
  codRequiresMissingGateway,
  noPaymentMethodsAvailable,
  paymentMethod,
  notes,
  errorMessage,
  submitting,
  onSelectMethod,
  onChangeCodAdvance,
  onChangeNotes,
  onBack,
  onContinue,
}: StepPaymentProps) {
  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onContinue();
  };

  return (
    <section
      aria-labelledby="checkout-step-payment-heading"
      className="rounded-xl border border-border-subtle bg-bg-primary p-5 sm:p-7"
    >
      <div className="border-b border-border-subtle pb-4">
        <h2
          id="checkout-step-payment-heading"
          className="font-display text-xl font-semibold tracking-[-0.02em] text-ink-primary sm:text-[22px]"
        >
          Payment Method
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Select how you would like to pay for your order.
        </p>
      </div>

      <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-5">
        {noPaymentMethodsAvailable ? (
          <Alert
            variant="warning"
            title="Payment temporarily unavailable"
            description="No payment options are currently eligible for this order. Please contact store support for assistance."
          />
        ) : (
          <div className="space-y-3" role="radiogroup" aria-label="Payment method">
            {onlinePaymentAvailable ? (
              <label
                className={cn(
                  "flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-4 transition-all",
                  paymentMethod === "razorpay"
                    ? "border-accent bg-accent-soft/50 ring-1 ring-accent"
                    : "border-border-subtle bg-bg-primary hover:border-border-strong"
                )}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="razorpay"
                    aria-label="Pay Online (Razorpay)"
                    checked={paymentMethod === "razorpay"}
                    disabled={submitting}
                    onChange={() => onSelectMethod("razorpay")}
                    className="sr-only"
                  />
                  <CreditCard
                    className="mt-0.5 h-5 w-5 shrink-0 text-accent"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-ink-primary">
                      Pay Online (Razorpay)
                    </p>
                    <p className="text-xs leading-relaxed text-ink-secondary">
                      UPI, Credit &amp; Debit Cards, NetBanking, and Wallets with instant order confirmation.
                    </p>
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                    paymentMethod === "razorpay"
                      ? "border-accent bg-accent text-white"
                      : "border-border-strong bg-bg-primary"
                  )}
                >
                  {paymentMethod === "razorpay" ? (
                    <Check className="h-3 w-3 stroke-[2.5]" />
                  ) : null}
                </span>
              </label>
            ) : null}

            {codEnabled ? (
              codOverLimit && codMax != null ? (
                <div className="rounded-xl border border-border-subtle bg-bg-secondary p-4 text-sm text-ink-secondary">
                  <div className="flex items-center gap-2 font-medium text-ink-primary">
                    <Wallet className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    <span>Cash on Delivery (COD) unavailable</span>
                  </div>
                  <p className="mt-1 text-xs text-ink-secondary">
                    COD is available for orders up to {formatCurrency(codMax, currency)}. Please use Online Payment for this order.
                  </p>
                </div>
              ) : (
                <div
                  className={cn(
                    "rounded-xl border transition-all",
                    paymentMethod === "cod"
                      ? "border-accent bg-accent-soft/50 ring-1 ring-accent"
                      : "border-border-subtle bg-bg-primary hover:border-border-strong"
                  )}
                >
                  <label className="flex cursor-pointer items-start justify-between gap-3 p-4">
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="paymentMethod"
                        value="cod"
                        aria-label="Cash on Delivery (COD)"
                        checked={paymentMethod === "cod"}
                        disabled={submitting || !codSelectable}
                        onChange={() => onSelectMethod("cod")}
                        className="sr-only"
                      />
                      <Wallet
                        className="mt-0.5 h-5 w-5 shrink-0 text-accent"
                        aria-hidden="true"
                      />
                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-ink-primary">
                          Cash on Delivery (COD)
                        </p>
                        <p className="text-xs leading-relaxed text-ink-secondary">
                          {codSplit.requiresOnlineAdvance
                            ? `Pay at least ${formatCurrency(codSplit.requiredMinAdvance, currency)} online via Razorpay now and pay the remaining balance upon delivery.`
                            : "Pay with cash or UPI when your order is delivered."}
                        </p>
                      </div>
                    </div>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                        paymentMethod === "cod"
                          ? "border-accent bg-accent text-white"
                          : "border-border-strong bg-bg-primary"
                      )}
                    >
                      {paymentMethod === "cod" ? (
                        <Check className="h-3 w-3 stroke-[2.5]" />
                      ) : null}
                    </span>
                  </label>

                  {paymentMethod === "cod" && codSplit.requiresOnlineAdvance ? (
                    <div className="space-y-3 border-t border-border-subtle/80 bg-bg-primary/90 px-4 py-3.5 rounded-b-xl">
                      <FormField
                        label="Advance Payment Amount (₹)"
                        htmlFor="checkout-cod-advance"
                        hint={`Minimum ${formatCurrency(codSplit.requiredMinAdvance, currency)} up to ${formatCurrency(orderTotal, currency)}`}
                        error={!codSplit.isValid ? codSplit.errorMessage : undefined}
                      >
                        <Input
                          id="checkout-cod-advance"
                          type="number"
                          inputMode="decimal"
                          min={codSplit.requiredMinAdvance}
                          max={orderTotal}
                          step="1"
                          disabled={submitting}
                          value={codAdvanceInput}
                          error={!codSplit.isValid}
                          className="h-11 text-base sm:text-sm"
                          onChange={(e) => onChangeCodAdvance(e.target.value)}
                        />
                      </FormField>

                      {codAdvanceQuickPicks.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {codAdvanceQuickPicks.map((pick) => {
                            const active =
                              Math.abs(codSplit.advanceAmount - pick.amount) < 0.01;
                            return (
                              <button
                                key={pick.label}
                                type="button"
                                disabled={submitting}
                                onClick={() => onChangeCodAdvance(String(pick.amount))}
                                className={cn(
                                  "min-h-[34px] rounded-md border px-3 py-1 text-xs font-medium transition-colors",
                                  active
                                    ? "border-accent bg-accent text-white"
                                    : "border-border-subtle bg-bg-secondary text-ink-primary hover:border-border-strong"
                                )}
                              >
                                {pick.label}
                              </button>
                            );
                          })}
                        </div>
                      ) : null}

                      {codRequiresMissingGateway ? (
                        <Alert
                          variant="warning"
                          title="Online advance temporarily unavailable"
                          description="Online payment is required for COD advance and is currently unavailable."
                        />
                      ) : null}
                    </div>
                  ) : null}
                </div>
              )
            ) : null}
          </div>
        )}

        <FormField
          label="Delivery Instructions"
          htmlFor="checkout-notes"
          hint="Optional note for delivery timing or landmark directions"
        >
          <Textarea
            id="checkout-notes"
            rows={2}
            maxLength={500}
            disabled={submitting}
            placeholder="e.g., Call before delivery, leave with security desk..."
            value={notes}
            onChange={(e) => onChangeNotes(e.target.value)}
            className="text-base sm:text-sm"
          />
        </FormField>

        {errorMessage ? (
          <Alert variant="error" title="Unable to proceed" description={errorMessage} />
        ) : null}

        <div className="flex flex-col-reverse gap-3 border-t border-border-subtle pt-5 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={submitting}
            onClick={onBack}
            leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
            className="min-h-[48px] w-full sm:w-auto"
          >
            Back
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={submitting || noPaymentMethodsAvailable}
            rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
            className="min-h-[48px] w-full sm:w-auto sm:min-w-[200px]"
          >
            Continue to Summary
          </Button>
        </div>
      </form>
    </section>
  );
}
