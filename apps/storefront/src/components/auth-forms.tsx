"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Eye, EyeOff, Mail } from "lucide-react";
import { useForm } from "react-hook-form";
import {
  createSupabaseBrowserClient,
  forgotPasswordSchema,
  isGoogleOAuthEnabled,
  isSupabaseConfigured,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
  type ForgotPasswordInput,
  type LoginInput,
  type ResetPasswordInput,
  type SignupInput,
} from "@spread/shared";
import { Alert, Button, FormField, Input, useToast } from "@spread/ui";
import { sanitizeRelativeNextPath } from "@/lib/safe-url";
import { useCartWishlist } from "./cart-wishlist-provider";

function getSafeNext(raw: string | null): string {
  return sanitizeRelativeNextPath(raw, "/account");
}

function formatAuthError(message: string | undefined, fallback: string): string {
  if (!message) return fallback;
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "Incorrect email or password.";
  }
  if (lower.includes("email not confirmed")) {
    return "Please verify your email before signing in.";
  }
  if (lower.includes("user already registered")) {
    return "An account with this email already exists.";
  }
  return message;
}

function PasswordInput({
  error,
  disabled,
  placeholder,
  autoComplete,
  id,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & {
  error?: boolean;
}) {
  const [visible, setVisible] = React.useState(false);

  return (
    <Input
      id={id}
      type={visible ? "text" : "password"}
      autoComplete={autoComplete}
      placeholder={placeholder}
      disabled={disabled}
      error={error}
      rightIcon={
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          disabled={disabled}
          aria-label={visible ? "Hide password" : "Show password"}
          className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-ink-muted transition-colors hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {visible ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      }
      {...rest}
    />
  );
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
      <div className="relative my-4">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-border-subtle" />
        </div>
        <div className="relative flex justify-center text-[11px] uppercase tracking-[0.08em]">
          <span className="bg-white px-3 text-ink-muted">or</span>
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
      ? "Link expired or invalid. Please sign in again."
      : null
  );
  const [submitting, setSubmitting] = React.useState(false);
  const passwordId = React.useId();

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const onSubmit = async (values: LoginInput) => {
    if (!configured) {
      setServerError("Authentication is not configured yet.");
      return;
    }

    setServerError(null);
    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });

      if (error || !data.session) {
        setServerError(formatAuthError(error?.message, "Unable to sign in."));
        return;
      }

      await mergeGuestCart();
      toast({ variant: "success", title: "Signed in" });
      router.push(nextPath);
      router.refresh();
    } catch {
      setServerError("Unable to sign in right now.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {!configured ? (
        <Alert
          variant="info"
          title="Sign-in temporarily unavailable"
          description="Account sign-in is temporarily unavailable. Please try again shortly."
        />
      ) : null}

      {serverError ? <Alert variant="error" description={serverError} /> : null}

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField label="Email" error={form.formState.errors.email?.message}>
          <Input
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            disabled={!configured || submitting}
            {...form.register("email")}
          />
        </FormField>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor={passwordId}
              className="text-[13px] font-medium leading-none text-ink-primary"
            >
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-accent transition-colors hover:text-accent-hover"
            >
              Forgot?
            </Link>
          </div>
          <PasswordInput
            id={passwordId}
            autoComplete="current-password"
            placeholder="Enter password"
            disabled={!configured || submitting}
            error={Boolean(form.formState.errors.password)}
            {...form.register("password")}
          />
          {form.formState.errors.password?.message ? (
            <p role="alert" className="text-[12.5px] leading-snug text-status-error">
              {form.formState.errors.password.message}
            </p>
          ) : null}
        </div>

        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={submitting}
          disabled={!configured}
        >
          Sign in
        </Button>
      </form>

      <GoogleOAuthButton nextPath={nextPath} />

      <p className="pt-1 text-center text-sm text-ink-secondary">
        New here?{" "}
        <Link
          href={
            nextPath !== "/account"
              ? `/register?next=${encodeURIComponent(nextPath)}`
              : "/register"
          }
          className="font-semibold text-accent hover:text-accent-hover"
        >
          Create account
        </Link>
      </p>
    </div>
  );
}

export function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const { mergeGuestCart } = useCartWishlist();
  const configured = isSupabaseConfigured();
  const nextPath = getSafeNext(searchParams.get("next"));

  const [serverError, setServerError] = React.useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const form = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      full_name: "",
      email: "",
      password: "",
    },
  });

  const onSubmit = async (values: SignupInput) => {
    if (!configured) {
      setServerError("Authentication is not configured yet.");
      return;
    }

    setServerError(null);
    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const emailRedirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(
        nextPath
      )}`;

      const { data, error } = await supabase.auth.signUp({
        email: values.email,
        password: values.password,
        options: {
          emailRedirectTo,
          data: {
            full_name: values.full_name.trim(),
          },
        },
      });

      if (error) {
        setServerError(formatAuthError(error.message, "Unable to create account."));
        return;
      }

      // If email confirmations are enabled in Supabase, session will be null until confirmed
      if (!data.session) {
        setConfirmationEmail(values.email);
        return;
      }

      await mergeGuestCart();
      toast({ variant: "success", title: "Account created" });
      router.push(nextPath);
      router.refresh();
    } catch {
      setServerError("Unable to create account right now.");
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmationEmail) {
    return (
      <div className="space-y-5 py-2 text-center">
        <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Mail className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-display text-lg font-semibold text-ink-primary">
            Verify your email
          </h2>
          <p className="text-sm text-ink-secondary">
            Link sent to{" "}
            <span className="font-medium text-ink-primary">{confirmationEmail}</span>
          </p>
        </div>
        <div className="pt-1">
          <Link
            href="/login"
            className="text-sm font-semibold text-accent hover:text-accent-hover"
          >
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {!configured ? (
        <Alert
          variant="info"
          title="Registration temporarily unavailable"
          description="Account registration is temporarily unavailable. Please try again shortly."
        />
      ) : null}

      {serverError ? <Alert variant="error" description={serverError} /> : null}

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField label="Full name" error={form.formState.errors.full_name?.message}>
          <Input
            autoComplete="name"
            placeholder="Your name"
            disabled={!configured || submitting}
            {...form.register("full_name")}
          />
        </FormField>

        <FormField label="Email" error={form.formState.errors.email?.message}>
          <Input
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            disabled={!configured || submitting}
            {...form.register("email")}
          />
        </FormField>

        <FormField label="Password" error={form.formState.errors.password?.message}>
          <PasswordInput
            autoComplete="new-password"
            placeholder="Min. 8 characters"
            disabled={!configured || submitting}
            error={Boolean(form.formState.errors.password)}
            {...form.register("password")}
          />
        </FormField>

        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={submitting}
          disabled={!configured}
        >
          Create account
        </Button>
      </form>

      <GoogleOAuthButton nextPath={nextPath} />

      <p className="pt-1 text-center text-sm text-ink-secondary">
        Have an account?{" "}
        <Link
          href={
            nextPath !== "/account"
              ? `/login?next=${encodeURIComponent(nextPath)}`
              : "/login"
          }
          className="font-semibold text-accent hover:text-accent-hover"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}

export function ForgotPasswordForm() {
  const configured = isSupabaseConfigured();
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const form = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = async (values: ForgotPasswordInput) => {
    if (!configured) {
      setServerError("Authentication is not configured yet.");
      return;
    }

    setServerError(null);
    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(
        "/reset-password"
      )}`;
      const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
        redirectTo,
      });

      if (error) {
        setServerError(error.message || "Unable to send reset link.");
        return;
      }

      setSentTo(values.email);
    } catch {
      setServerError("Unable to send reset link right now.");
    } finally {
      setSubmitting(false);
    }
  };

  if (sentTo) {
    return (
      <div className="space-y-5 py-2 text-center">
        <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent">
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-display text-lg font-semibold text-ink-primary">
            Check your inbox
          </h2>
          <p className="text-sm text-ink-secondary">
            Reset link sent to <span className="font-medium text-ink-primary">{sentTo}</span>
          </p>
        </div>
        <Link
          href="/login"
          className="inline-block text-sm font-semibold text-accent hover:text-accent-hover"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {serverError ? <Alert variant="error" description={serverError} /> : null}

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField label="Email" error={form.formState.errors.email?.message}>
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
          Send reset link
        </Button>
      </form>

      <p className="pt-1 text-center text-sm text-ink-secondary">
        <Link href="/login" className="font-semibold text-accent hover:text-accent-hover">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}

export function ResetPasswordForm() {
  const router = useRouter();
  const { toast } = useToast();
  const configured = isSupabaseConfigured();
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const form = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      password: "",
      confirm_password: "",
    },
  });

  const onSubmit = async (values: ResetPasswordInput) => {
    if (!configured) {
      setServerError("Authentication is not configured yet.");
      return;
    }

    setServerError(null);
    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.updateUser({
        password: values.password,
      });

      if (error) {
        setServerError(error.message || "Unable to update password.");
        return;
      }

      toast({ variant: "success", title: "Password updated" });
      router.push("/account");
      router.refresh();
    } catch {
      setServerError("Unable to update password right now.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {serverError ? <Alert variant="error" description={serverError} /> : null}

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField label="New password" error={form.formState.errors.password?.message}>
          <PasswordInput
            autoComplete="new-password"
            placeholder="Min. 8 characters"
            disabled={!configured || submitting}
            error={Boolean(form.formState.errors.password)}
            {...form.register("password")}
          />
        </FormField>

        <FormField
          label="Confirm password"
          error={form.formState.errors.confirm_password?.message}
        >
          <PasswordInput
            autoComplete="new-password"
            placeholder="Repeat password"
            disabled={!configured || submitting}
            error={Boolean(form.formState.errors.confirm_password)}
            {...form.register("confirm_password")}
          />
        </FormField>

        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={submitting}
          disabled={!configured}
        >
          Update password
        </Button>
      </form>
    </div>
  );
}
