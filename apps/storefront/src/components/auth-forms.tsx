"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, RefreshCw, Smartphone } from "lucide-react";
import { useForm } from "react-hook-form";
import {
  COUNTRY_CALLING_CODES,
  DEFAULT_COUNTRY_DIAL_CODE,
  createSupabaseBrowserClient,
  formatPhoneForDisplay,
  isGoogleOAuthEnabled,
  isSupabaseConfigured,
  normalizePhoneToE164,
  phoneOtpRequestSchema,
  phoneOtpVerifySchema,
  phoneSignupOtpRequestSchema,
  type PhoneOtpRequestInput,
  type PhoneOtpVerifyInput,
  type PhoneSignupOtpRequestInput,
} from "@spread/shared";
import { Alert, Button, FormField, Input, Select, useToast } from "@spread/ui";
import { sanitizeRelativeNextPath } from "@/lib/safe-url";
import { useCartWishlist } from "./cart-wishlist-provider";

const OTP_RESEND_COOLDOWN_SECONDS = 60;

const COUNTRY_SELECT_OPTIONS = COUNTRY_CALLING_CODES.map((c) => ({
  value: c.dialCode,
  label: c.shortLabel,
}));

function getSafeNext(raw: string | null): string {
  return sanitizeRelativeNextPath(raw, "/account");
}

function getCountryPlaceholder(dialCode: string): string {
  return (
    COUNTRY_CALLING_CODES.find((c) => c.dialCode === dialCode)?.placeholder ??
    "98765 43210"
  );
}

function formatSendOtpError(message: string | undefined, fallback: string): string {
  if (!message) return fallback;
  return message;
}

function formatVerifyOtpError(message: string | undefined, fallback: string): string {
  if (!message) return fallback;
  const lower = message.toLowerCase();
  if (
    lower.includes("token has expired") ||
    lower.includes("otp_expired") ||
    lower.includes("invalid otp") ||
    lower.includes("invalid token") ||
    lower.includes("token is invalid") ||
    lower.includes("expired or is invalid")
  ) {
    return "That verification code is invalid or has expired. Please check the code or request a new one.";
  }
  return message;
}

function useResendCooldown(initialSeconds = 0) {
  const [secondsLeft, setSecondsLeft] = React.useState(initialSeconds);

  React.useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [secondsLeft]);

  const start = React.useCallback((seconds = OTP_RESEND_COOLDOWN_SECONDS) => {
    setSecondsLeft(seconds);
  }, []);

  return { secondsLeft, start };
}

function GoogleOAuthButton({ nextPath }: { nextPath: string }) {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  if (!isGoogleOAuthEnabled() || !isSupabaseConfigured()) return null;

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(
        nextPath
      )}`;
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      });
      if (oauthError) {
        setError(oauthError.message);
        setLoading(false);
      }
    } catch {
      setError("Unable to start Google sign-in.");
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="relative my-5">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-border-subtle" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-bg-primary px-3 text-ink-secondary">or</span>
        </div>
      </div>

      {error ? <Alert variant="error" description={error} /> : null}

      <Button
        variant="outline"
        size="lg"
        fullWidth
        loading={loading}
        onClick={handleGoogleSignIn}
      >
        Continue with Google
      </Button>
    </div>
  );
}

interface PhoneNumberFieldProps {
  countryCode: string;
  onCountryCodeChange: (value: string) => void;
  phoneInputProps: React.InputHTMLAttributes<HTMLInputElement> & {
    ref?: React.Ref<HTMLInputElement>;
  };
  error?: string;
  hint?: string;
  disabled?: boolean;
}

function PhoneNumberField({
  countryCode,
  onCountryCodeChange,
  phoneInputProps,
  error,
  hint,
  disabled = false,
}: PhoneNumberFieldProps) {
  const inputId = React.useId();
  const isCustomInternational = countryCode === "";

  return (
    <FormField
      label="Mobile Number"
      htmlFor={inputId}
      required
      error={error}
      hint={
        hint ??
        (isCustomInternational
          ? "Enter your full number with country code (e.g. +60123456789)."
          : "We will send a 6-digit verification code via SMS.")
      }
    >
      <div className="flex items-stretch gap-2">
        <div className="w-[116px] shrink-0">
          <Select
            aria-label="Country code"
            value={countryCode}
            onChange={(e) => onCountryCodeChange(e.target.value)}
            options={COUNTRY_SELECT_OPTIONS}
            disabled={disabled}
            error={Boolean(error)}
          />
        </div>
        <div className="min-w-0 flex-1">
          <Input
            id={inputId}
            type="tel"
            inputMode="tel"
            autoComplete={isCustomInternational ? "tel" : "tel-national"}
            placeholder={getCountryPlaceholder(countryCode)}
            disabled={disabled}
            error={Boolean(error)}
            {...phoneInputProps}
          />
        </div>
      </div>
    </FormField>
  );
}

interface OtpVerifyStepProps {
  phoneE164: string;
  submitLabel: string;
  changeLabel?: string;
  configured: boolean;
  serverError: string | null;
  verifying: boolean;
  resending: boolean;
  resendCooldownSeconds: number;
  onVerify: (token: string) => Promise<void>;
  onResend: () => Promise<void>;
  onChangePhone: () => void;
}

function OtpVerifyStep({
  phoneE164,
  submitLabel,
  changeLabel = "Change number",
  configured,
  serverError,
  verifying,
  resending,
  resendCooldownSeconds,
  onVerify,
  onResend,
  onChangePhone,
}: OtpVerifyStepProps) {
  const otpForm = useForm<PhoneOtpVerifyInput>({
    resolver: zodResolver(phoneOtpVerifySchema),
    defaultValues: { token: "" },
  });

  const handleOtpSubmit = async (values: PhoneOtpVerifyInput) => {
    await onVerify(values.token);
  };

  const tokenField = otpForm.register("token");

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-bg-secondary px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Smartphone className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.05em] text-ink-secondary">
              SMS sent to
            </p>
            <p className="truncate text-sm font-semibold text-ink-primary">
              {formatPhoneForDisplay(phoneE164)}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onChangePhone}
          disabled={verifying || resending}
          className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover disabled:opacity-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {changeLabel}
        </button>
      </div>

      {serverError ? <Alert variant="error" description={serverError} /> : null}

      <form
        onSubmit={otpForm.handleSubmit(handleOtpSubmit)}
        className="space-y-4"
        noValidate
      >
        <FormField
          label="6-Digit Verification Code"
          required
          hint="Enter the one-time code sent to your mobile number."
          error={otpForm.formState.errors.token?.message}
        >
          <Input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            autoFocus
            placeholder="000000"
            className="text-center font-mono text-lg font-semibold tracking-[0.35em]"
            {...tokenField}
            onChange={(event) => {
              const digitsOnly = event.target.value.replace(/\D/g, "").slice(0, 6);
              event.target.value = digitsOnly;
              void tokenField.onChange(event);
            }}
          />
        </FormField>

        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={verifying}
          disabled={!configured || resending}
        >
          {submitLabel}
        </Button>
      </form>

      <div className="flex items-center justify-between pt-1 text-xs text-ink-secondary">
        <span>Didn&apos;t receive the code?</span>
        <button
          type="button"
          onClick={() => void onResend()}
          disabled={!configured || resending || verifying || resendCooldownSeconds > 0}
          className="inline-flex items-center gap-1.5 font-medium text-accent hover:text-accent-hover disabled:cursor-not-allowed disabled:text-ink-muted"
        >
          <RefreshCw
            className={resending ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
            aria-hidden="true"
          />
          {resending
            ? "Sending..."
            : resendCooldownSeconds > 0
              ? `Resend in ${resendCooldownSeconds}s`
              : "Resend OTP"}
        </button>
      </div>
    </div>
  );
}

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const { mergeGuestCart } = useCartWishlist();
  const configured = isSupabaseConfigured();
  const nextPath = getSafeNext(searchParams.get("next"));
  const callbackError = searchParams.get("error");

  const [serverError, setServerError] = React.useState<string | null>(
    callbackError === "auth_callback_failed"
      ? "Your sign-in session could not be verified. Please request a fresh OTP."
      : null
  );
  const [pendingPhone, setPendingPhone] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const cooldown = useResendCooldown(0);

  const form = useForm<PhoneOtpRequestInput>({
    resolver: zodResolver(phoneOtpRequestSchema),
    defaultValues: {
      country_code: DEFAULT_COUNTRY_DIAL_CODE,
      phone: "",
    },
  });

  const countryCode = form.watch("country_code");

  const sendOtpToPhone = async (e164Phone: string, isResend = false) => {
    if (!configured) {
      setServerError("Supabase authentication is not configured yet.");
      return false;
    }

    setServerError(null);
    if (isResend) {
      setResending(true);
    } else {
      setSubmitting(true);
    }

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithOtp({
        phone: e164Phone,
        options: {
          channel: "sms",
          shouldCreateUser: true,
        },
      });

      if (error) {
        setServerError(
          formatSendOtpError(error.message, "Unable to send verification code.")
        );
        return false;
      }

      setPendingPhone(e164Phone);
      cooldown.start(OTP_RESEND_COOLDOWN_SECONDS);
      toast({
        variant: "info",
        title: isResend ? "New OTP sent" : "Verification code sent",
        description: `Check your SMS inbox on ${formatPhoneForDisplay(e164Phone)}.`,
      });
      return true;
    } catch {
      setServerError("Unable to send verification code right now. Please try again.");
      return false;
    } finally {
      if (isResend) {
        setResending(false);
      } else {
        setSubmitting(false);
      }
    }
  };

  const onRequestOtp = async (values: PhoneOtpRequestInput) => {
    const e164 = normalizePhoneToE164(values.phone, values.country_code);
    await sendOtpToPhone(e164, false);
  };

  const handleVerifyOtp = async (token: string) => {
    if (!pendingPhone || !configured) return;
    setServerError(null);
    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.auth.verifyOtp({
        phone: pendingPhone,
        token,
        type: "sms",
      });

      if (error || !data.session) {
        setServerError(
          formatVerifyOtpError(
            error?.message,
            "Verification failed. Please check the 6-digit code and try again."
          )
        );
        return;
      }

      // Merge any guest cart items into the DB cart BEFORE redirecting (prevents empty SSR /checkout)
      await mergeGuestCart();

      toast({ variant: "success", title: "Signed in successfully" });
      router.push(nextPath);
      router.refresh();
    } catch {
      setServerError("Unable to verify code right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (pendingPhone) {
    return (
      <OtpVerifyStep
        phoneE164={pendingPhone}
        submitLabel="Verify & Sign In"
        configured={configured}
        serverError={serverError}
        verifying={submitting}
        resending={resending}
        resendCooldownSeconds={cooldown.secondsLeft}
        onVerify={handleVerifyOtp}
        onResend={async () => {
          await sendOtpToPhone(pendingPhone, true);
        }}
        onChangePhone={() => {
          setServerError(null);
          setPendingPhone(null);
        }}
      />
    );
  }

  return (
    <div className="space-y-5">
      {!configured ? (
        <Alert
          variant="info"
          title="Authentication setup pending"
          description="Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to enable mobile sign-in."
        />
      ) : null}

      {serverError ? <Alert variant="error" description={serverError} /> : null}

      <form onSubmit={form.handleSubmit(onRequestOtp)} className="space-y-4" noValidate>
        <PhoneNumberField
          countryCode={countryCode}
          onCountryCodeChange={(val) =>
            form.setValue("country_code", val, { shouldValidate: false })
          }
          phoneInputProps={form.register("phone")}
          error={form.formState.errors.phone?.message}
          disabled={!configured || submitting}
        />

        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={submitting}
          disabled={!configured}
        >
          Send OTP
        </Button>
      </form>

      <GoogleOAuthButton nextPath={nextPath} />

      <p className="pt-2 text-center text-sm text-ink-secondary">
        New to Famous Fashion Hub?{" "}
        <Link
          href={
            nextPath !== "/account"
              ? `/register?next=${encodeURIComponent(nextPath)}`
              : "/register"
          }
          className="font-medium text-accent hover:text-accent-hover"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}

interface PendingRegistration {
  phoneE164: string;
  fullName: string;
  email: string | null;
}

export function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const { mergeGuestCart } = useCartWishlist();
  const configured = isSupabaseConfigured();
  const nextPath = getSafeNext(searchParams.get("next"));

  const [serverError, setServerError] = React.useState<string | null>(null);
  const [pendingReg, setPendingReg] = React.useState<PendingRegistration | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const cooldown = useResendCooldown(0);

  const form = useForm<PhoneSignupOtpRequestInput>({
    resolver: zodResolver(phoneSignupOtpRequestSchema),
    defaultValues: {
      full_name: "",
      country_code: DEFAULT_COUNTRY_DIAL_CODE,
      phone: "",
      email: "",
    },
  });

  const countryCode = form.watch("country_code");

  const sendRegistrationOtp = async (
    payload: PendingRegistration,
    isResend = false
  ) => {
    if (!configured) {
      setServerError("Supabase authentication is not configured yet.");
      return false;
    }

    setServerError(null);
    if (isResend) {
      setResending(true);
    } else {
      setSubmitting(true);
    }

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithOtp({
        phone: payload.phoneE164,
        options: {
          channel: "sms",
          shouldCreateUser: true,
          data: {
            full_name: payload.fullName,
            ...(payload.email ? { contact_email: payload.email } : {}),
          },
        },
      });

      if (error) {
        setServerError(
          formatSendOtpError(error.message, "Unable to send verification code.")
        );
        return false;
      }

      setPendingReg(payload);
      cooldown.start(OTP_RESEND_COOLDOWN_SECONDS);
      toast({
        variant: "info",
        title: isResend ? "New OTP sent" : "Verification code sent",
        description: `Enter the 6-digit code sent to ${formatPhoneForDisplay(payload.phoneE164)}.`,
      });
      return true;
    } catch {
      setServerError("Unable to send verification code right now. Please try again.");
      return false;
    } finally {
      if (isResend) {
        setResending(false);
      } else {
        setSubmitting(false);
      }
    }
  };

  const onSubmit = async (values: PhoneSignupOtpRequestInput) => {
    const e164 = normalizePhoneToE164(values.phone, values.country_code);
    await sendRegistrationOtp(
      {
        phoneE164: e164,
        fullName: values.full_name.trim(),
        email: values.email ?? null,
      },
      false
    );
  };

  const handleVerifyRegistrationOtp = async (token: string) => {
    if (!pendingReg || !configured) return;
    setServerError(null);
    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.auth.verifyOtp({
        phone: pendingReg.phoneE164,
        token,
        type: "sms",
      });

      if (error || !data.session) {
        setServerError(
          formatVerifyOtpError(
            error?.message,
            "Verification failed. Please check the 6-digit code and try again."
          )
        );
        return;
      }

      // Persist full_name and optional contact email on the customer's profile
      // via the validated server API (covers both new signups and pre-existing OTP shells).
      if (data.user) {
        await fetch("/api/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            full_name: pendingReg.fullName,
            ...(pendingReg.email ? { email: pendingReg.email } : {}),
          }),
        }).catch(() => {
          // Non-fatal: trigger already saved signup metadata; user can also update profile later
        });
      }

      await mergeGuestCart();
      toast({ variant: "success", title: "Account created" });
      router.push(nextPath);
      router.refresh();
    } catch {
      setServerError("Unable to verify your mobile number right now.");
    } finally {
      setSubmitting(false);
    }
  };

  if (pendingReg) {
    return (
      <OtpVerifyStep
        phoneE164={pendingReg.phoneE164}
        submitLabel="Verify & Create Account"
        changeLabel="Edit details"
        configured={configured}
        serverError={serverError}
        verifying={submitting}
        resending={resending}
        resendCooldownSeconds={cooldown.secondsLeft}
        onVerify={handleVerifyRegistrationOtp}
        onResend={async () => {
          await sendRegistrationOtp(pendingReg, true);
        }}
        onChangePhone={() => {
          setServerError(null);
          setPendingReg(null);
        }}
      />
    );
  }

  return (
    <div className="space-y-5">
      {!configured ? (
        <Alert
          variant="info"
          title="Registration setup pending"
          description="Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to enable mobile registration."
        />
      ) : null}

      {serverError ? <Alert variant="error" description={serverError} /> : null}

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField
          label="Full Name"
          required
          error={form.formState.errors.full_name?.message}
        >
          <Input
            autoComplete="name"
            placeholder="Aarav Sharma"
            disabled={!configured || submitting}
            {...form.register("full_name")}
          />
        </FormField>

        <PhoneNumberField
          countryCode={countryCode}
          onCountryCodeChange={(val) =>
            form.setValue("country_code", val, { shouldValidate: false })
          }
          phoneInputProps={form.register("phone")}
          error={form.formState.errors.phone?.message}
          disabled={!configured || submitting}
        />

        <FormField
          label="Email Address"
          hint="Optional — for order confirmations and payment receipts."
          error={form.formState.errors.email?.message}
        >
          <Input
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            disabled={!configured || submitting}
            {...form.register("email")}
          />
        </FormField>

        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={submitting}
          disabled={!configured}
        >
          Send Verification Code
        </Button>
      </form>

      <GoogleOAuthButton nextPath={nextPath} />

      <p className="pt-2 text-center text-sm text-ink-secondary">
        Already have an account?{" "}
        <Link
          href={
            nextPath !== "/account"
              ? `/login?next=${encodeURIComponent(nextPath)}`
              : "/login"
          }
          className="font-medium text-accent hover:text-accent-hover"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
