"use client";

import * as React from "react";
import { ArrowLeft, ArrowRight, Check, MapPin, Plus } from "lucide-react";
import {
  DEFAULT_CHECKOUT_STATE,
  INDIAN_STATES_AND_UTS,
  isIndiaCountry,
  type Address,
} from "@spread/shared";
import { Badge, Button, Checkbox, cn, FormField, Input, Select } from "@spread/ui";
import type {
  CheckoutContactValues,
  CheckoutDeliveryValues,
} from "./checkout-types";

export interface StepDeliveryProps {
  contact: CheckoutContactValues;
  addresses: Address[];
  selectedAddressId: string;
  useNewAddressForm: boolean;
  values: CheckoutDeliveryValues;
  errors: Partial<Record<keyof CheckoutDeliveryValues | "selection", string>>;
  isGuest: boolean;
  saveToAccount: boolean;
  rememberOnDevice: boolean;
  submitting: boolean;
  onSelectSavedAddress: (addressId: string) => void;
  onToggleNewAddressForm: (useNew: boolean) => void;
  onChangeField: (field: keyof CheckoutDeliveryValues, value: string) => void;
  onToggleSaveToAccount: (checked: boolean) => void;
  onToggleRememberOnDevice: (checked: boolean) => void;
  onBack: () => void;
  onEditContact: () => void;
  onContinue: () => void;
}

export function StepDelivery({
  contact,
  addresses,
  selectedAddressId,
  useNewAddressForm,
  values,
  errors,
  isGuest,
  saveToAccount,
  rememberOnDevice,
  submitting,
  onSelectSavedAddress,
  onToggleNewAddressForm,
  onChangeField,
  onToggleSaveToAccount,
  onToggleRememberOnDevice,
  onBack,
  onEditContact,
  onContinue,
}: StepDeliveryProps) {
  const showSavedSelector = !isGuest && addresses.length > 0;
  const showForm = isGuest || !showSavedSelector || useNewAddressForm;
  const useIndianStateSelect = isIndiaCountry(values.country);

  const stateOptions = React.useMemo(() => {
    const base = INDIAN_STATES_AND_UTS.map((stateName) => ({
      label: stateName,
      value: stateName,
    }));
    const trimmed = (values.state ?? "").trim();
    if (trimmed && !INDIAN_STATES_AND_UTS.includes(trimmed)) {
      return [{ label: trimmed, value: trimmed }, ...base];
    }
    return base;
  }, [values.state]);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onContinue();
  };

  return (
    <section
      aria-labelledby="checkout-step-delivery-heading"
      className="rounded-xl border border-border-subtle bg-bg-primary p-5 sm:p-7"
    >
      <div className="border-b border-border-subtle pb-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="checkout-step-delivery-heading"
              className="font-display text-xl font-semibold tracking-[-0.02em] text-ink-primary sm:text-[22px]"
            >
              Delivery Address
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              Where should we deliver your order?
            </p>
          </div>
          <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
        </div>

        {/* Preserved Step 1 contact summary without re-asking contact fields */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-bg-secondary px-3.5 py-2.5 text-xs">
          <p className="text-ink-secondary">
            Updates to:{" "}
            <span className="font-semibold text-ink-primary">{contact.full_name}</span>
            {" · "}
            <span className="font-medium text-ink-primary">{contact.phone}</span>
          </p>
          <button
            type="button"
            disabled={submitting}
            onClick={onEditContact}
            className="font-semibold text-accent hover:underline"
          >
            Edit contact
          </button>
        </div>
      </div>

      <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-5">
        {showSavedSelector ? (
          <div className="space-y-2.5" role="radiogroup" aria-label="Saved delivery addresses">
            {addresses.map((addr) => {
              const selected = !useNewAddressForm && selectedAddressId === addr.id;
              return (
                <button
                  key={addr.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={submitting}
                  onClick={() => onSelectSavedAddress(addr.id)}
                  className={cn(
                    "w-full rounded-xl border p-4 text-left transition-all",
                    selected
                      ? "border-accent bg-accent-soft/50 ring-1 ring-accent"
                      : "border-border-subtle bg-bg-primary hover:border-border-strong"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink-primary">
                          {addr.address_line_1}
                        </span>
                        {addr.is_default ? (
                          <Badge variant="default" size="sm">
                            Default
                          </Badge>
                        ) : null}
                      </div>
                      {addr.address_line_2 ? (
                        <p className="text-xs text-ink-secondary">{addr.address_line_2}</p>
                      ) : null}
                      <p className="text-xs text-ink-secondary">
                        {addr.city}, {addr.state} &ndash;{" "}
                        <span className="font-medium text-ink-primary">
                          {addr.postal_code}
                        </span>
                      </p>
                      <p className="text-xs text-ink-muted">{addr.country || "India"}</p>
                    </div>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                        selected
                          ? "border-accent bg-accent text-white"
                          : "border-border-strong bg-bg-primary"
                      )}
                    >
                      {selected ? <Check className="h-3 w-3 stroke-[2.5]" /> : null}
                    </span>
                  </div>
                </button>
              );
            })}

            <button
              type="button"
              role="radio"
              aria-checked={useNewAddressForm}
              disabled={submitting}
              onClick={() => onToggleNewAddressForm(true)}
              className={cn(
                "flex w-full items-center justify-between gap-3 rounded-xl border p-4 text-left transition-all",
                useNewAddressForm
                  ? "border-accent bg-accent-soft/50 ring-1 ring-accent"
                  : "border-border-subtle bg-bg-primary hover:border-border-strong"
              )}
            >
              <span className="inline-flex items-center gap-2 text-sm font-medium text-ink-primary">
                <Plus className="h-4 w-4 text-accent" aria-hidden="true" />
                Enter a different delivery address
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                  useNewAddressForm
                    ? "border-accent bg-accent text-white"
                    : "border-border-strong bg-bg-primary"
                )}
              >
                {useNewAddressForm ? <Check className="h-3 w-3 stroke-[2.5]" /> : null}
              </span>
            </button>

            {errors.selection ? (
              <p role="alert" className="text-xs font-medium text-status-error">
                {errors.selection}
              </p>
            ) : null}
          </div>
        ) : null}

        {showForm ? (
          <div className="space-y-4">
            <FormField
              label="House / Flat / Building Number"
              htmlFor="checkout-house-number"
              required
              error={errors.house_number}
            >
              <Input
                id="checkout-house-number"
                name="house_number"
                type="text"
                autoComplete="address-line1"
                placeholder="e.g., Flat 4B, Lotus Enclave"
                value={values.house_number}
                error={Boolean(errors.house_number)}
                disabled={submitting}
                className="h-12 text-base sm:h-11 sm:text-[15px]"
                onChange={(e) => onChangeField("house_number", e.target.value)}
              />
            </FormField>

            <FormField
              label="Street / Area"
              htmlFor="checkout-street-area"
              required
              error={errors.street_area}
            >
              <Input
                id="checkout-street-area"
                name="street_area"
                type="text"
                autoComplete="address-line2"
                placeholder="e.g., 100 Feet Road, Indiranagar"
                value={values.street_area}
                error={Boolean(errors.street_area)}
                disabled={submitting}
                className="h-12 text-base sm:h-11 sm:text-[15px]"
                onChange={(e) => onChangeField("street_area", e.target.value)}
              />
            </FormField>

            <FormField
              label="Landmark"
              htmlFor="checkout-landmark"
              hint="Optional"
              error={errors.landmark}
            >
              <Input
                id="checkout-landmark"
                name="landmark"
                type="text"
                placeholder="Near Metro Station or well-known spot"
                value={values.landmark}
                error={Boolean(errors.landmark)}
                disabled={submitting}
                className="h-12 text-base sm:h-11 sm:text-[15px]"
                onChange={(e) => onChangeField("landmark", e.target.value)}
              />
            </FormField>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                label="City"
                htmlFor="checkout-city"
                required
                error={errors.city}
              >
                <Input
                  id="checkout-city"
                  name="city"
                  type="text"
                  autoComplete="address-level2"
                  placeholder="Bengaluru"
                  value={values.city}
                  error={Boolean(errors.city)}
                  disabled={submitting}
                  className="h-12 text-base sm:h-11 sm:text-[15px]"
                  onChange={(e) => onChangeField("city", e.target.value)}
                />
              </FormField>

              <FormField
                label="State"
                htmlFor="checkout-state"
                required
                error={errors.state}
              >
                {useIndianStateSelect ? (
                  <Select
                    id="checkout-state"
                    name="state"
                    autoComplete="address-level1"
                    selectSize="lg"
                    placeholder="Select state"
                    value={values.state || DEFAULT_CHECKOUT_STATE}
                    error={Boolean(errors.state)}
                    disabled={submitting}
                    options={stateOptions}
                    className="h-12 text-base sm:h-11 sm:text-[15px]"
                    onChange={(e) => onChangeField("state", e.target.value)}
                  />
                ) : (
                  <Input
                    id="checkout-state"
                    name="state"
                    type="text"
                    autoComplete="address-level1"
                    placeholder="Enter state / province"
                    value={values.state}
                    error={Boolean(errors.state)}
                    disabled={submitting}
                    className="h-12 text-base sm:h-11 sm:text-[15px]"
                    onChange={(e) => onChangeField("state", e.target.value)}
                  />
                )}
              </FormField>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                label="PIN Code"
                htmlFor="checkout-pin-code"
                required
                hint="6-digit Indian PIN code"
                error={errors.postal_code}
              >
                <Input
                  id="checkout-pin-code"
                  name="postal_code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  maxLength={10}
                  placeholder="560038"
                  value={values.postal_code}
                  error={Boolean(errors.postal_code)}
                  disabled={submitting}
                  className="h-12 text-base sm:h-11 sm:text-[15px]"
                  onChange={(e) => onChangeField("postal_code", e.target.value)}
                />
              </FormField>

              <FormField
                label="Country"
                htmlFor="checkout-country"
                required
                error={errors.country}
              >
                <Input
                  id="checkout-country"
                  name="country"
                  type="text"
                  autoComplete="country-name"
                  placeholder="India"
                  value={values.country}
                  error={Boolean(errors.country)}
                  disabled={submitting}
                  className="h-12 text-base sm:h-11 sm:text-[15px]"
                  onChange={(e) => {
                    const nextCountry = e.target.value;
                    onChangeField("country", nextCountry);
                    if (isIndiaCountry(nextCountry) && !values.state.trim()) {
                      onChangeField("state", DEFAULT_CHECKOUT_STATE);
                    }
                  }}
                />
              </FormField>
            </div>

            <div className="pt-1">
              {isGuest ? (
                <Checkbox
                  label="Save my details on this device for faster checkout next time"
                  checked={rememberOnDevice}
                  disabled={submitting}
                  onChange={(e) => onToggleRememberOnDevice(e.target.checked)}
                />
              ) : (
                <Checkbox
                  label="Save this address to my account for future orders"
                  checked={saveToAccount}
                  disabled={submitting}
                  onChange={(e) => onToggleSaveToAccount(e.target.checked)}
                />
              )}
            </div>
          </div>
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
            disabled={submitting}
            rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
            className="min-h-[48px] w-full sm:w-auto sm:min-w-[200px]"
          >
            Continue to Payment
          </Button>
        </div>
      </form>
    </section>
  );
}
