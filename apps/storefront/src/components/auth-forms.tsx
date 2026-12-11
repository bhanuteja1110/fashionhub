"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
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
      ? "Your sign-in or confirmation link has expired. Please try again."
      : null
  );
  const [submitting, setSubmitting] = React.useState(false);

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: LoginInput) => {
    if (!configured) {
      setServerError("Supabase authentication is not configured yet.");
      return;
    }
    setServerError(null);
    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });

      if (error) {
        setServerError(error.message);
        return;
      }

      // Merge any guest cart items into the DB cart BEFORE redirecting (prevents empty SSR /checkout)
      await mergeGuestCart();

      toast({ variant: "success", title: "Signed in successfully" });
      router.push(nextPath);
      router.refresh();
    } catch {
      setServerError("Unable to sign in right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {!configured ? (
        <Alert
          variant="info"
          title="Authentication setup pending"
          description="Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to enable customer login."
        />
      ) : null}

      {serverError ? (
        <Alert variant="error" description={serverError} />
      ) : null}

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField
          label="Email Address"
          required
          error={form.formState.errors.email?.message}
        >
          <Input
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            {...form.register("email")}
          />
        </FormField>

        <FormField
          label="Password"
          required
          error={form.formState.errors.password?.message}
        >
          <Input
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            {...form.register("password")}
          />
        </FormField>

        <div className="flex justify-end">
          <Link
            href="/forgot-password"
            className="text-xs font-medium text-accent hover:text-accent-hover"
          >
            Forgot password?
          </Link>
        </div>

        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={submitting}
          disabled={!configured}
        >
          Sign In
        </Button>
      </form>

      <GoogleOAuthButton nextPath={nextPath} />

      <p className="pt-2 text-center text-sm text-ink-secondary">
        New to SPREAD?{" "}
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
      phone: "",
      password: "",
      confirm_password: "",
    },
  });

  const onSubmit = async (values: SignupInput) => {
    if (!configured) {
      setServerError("Supabase authentication is not configured yet.");
      return;
    }

    setServerError(null);
    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.auth.signUp({
        email: values.email,
        password: values.password,
        options: {
          data: {
            full_name: values.full_name,
            phone: values.phone ?? undefined,
          },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
            nextPath
          )}`,
        },
      });

      if (error) {
        setServerError(error.message);
        return;
      }

      if (data.session) {
        await mergeGuestCart();
        toast({ variant: "success", title: "Account created" });
        router.push(nextPath);
        router.refresh();
        return;
      }

      setConfirmationEmail(values.email);
    } catch {
      setServerError("Unable to create your account right now.");
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmationEmail) {
    return (
      <div className="space-y-5">
        <Alert
          variant="success"
          title="Check your email"
          description={`We sent a verification link to ${confirmationEmail}. Open it to activate your SPREAD account.`}
        />
        <Link
          href="/login"
          className="inline-flex w-full justify-center text-sm font-medium text-accent hover:text-accent-hover"
        >
          Return to Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {!configured ? (
        <Alert
          variant="info"
          title="Registration setup pending"
          description="Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to enable account creation."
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
            {...form.register("full_name")}
          />
        </FormField>

        <FormField
          label="Email Address"
          required
          error={form.formState.errors.email?.message}
        >
          <Input
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            {...form.register("email")}
          />
        </FormField>

        <FormField
          label="Phone Number"
          hint="Optional — helps speed up delivery updates."
          error={form.formState.errors.phone?.message}
        >
          <Input
            type="tel"
            autoComplete="tel"
            placeholder="+91 98765 43210"
            {...form.register("phone")}
          />
        </FormField>

        <FormField
          label="Password"
          required
          hint="Minimum 8 characters."
          error={form.formState.errors.password?.message}
        >
          <Input
            type="password"
            autoComplete="new-password"
            placeholder="Create a password"
            {...form.register("password")}
          />
        </FormField>

        <FormField
          label="Confirm Password"
          required
          error={form.formState.errors.confirm_password?.message}
        >
          <Input
            type="password"
            autoComplete="new-password"
            placeholder="Re-enter your password"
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
          Create Account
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

export function ForgotPasswordForm() {
  const configured = isSupabaseConfigured();
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [sentEmail, setSentEmail] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const form = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = async (values: ForgotPasswordInput) => {
    if (!configured) {
      setServerError("Supabase authentication is not configured yet.");
      return;
    }

    setServerError(null);
    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      });
      if (error) {
        setServerError(error.message);
        return;
      }
      setSentEmail(values.email);
    } catch {
      setServerError("Unable to send reset link right now.");
    } finally {
      setSubmitting(false);
    }
  };

  if (sentEmail) {
    return (
      <div className="space-y-5">
        <Alert
          variant="success"
          title="Reset link sent"
          description={`If an account exists for ${sentEmail}, you will receive a password reset link shortly.`}
        />
        <Link
          href="/login"
          className="inline-flex w-full justify-center text-sm font-medium text-accent hover:text-accent-hover"
        >
          Back to Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {!configured ? (
        <Alert
          variant="info"
          title="Password reset unavailable"
          description="Configure Supabase environment variables to enable password recovery."
        />
      ) : null}

      {serverError ? <Alert variant="error" description={serverError} /> : null}

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField
          label="Email Address"
          required
          error={form.formState.errors.email?.message}
        >
          <Input
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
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
          Send Reset Link
        </Button>
      </form>

      <p className="pt-2 text-center text-sm text-ink-secondary">
        Remembered your password?{" "}
        <Link href="/login" className="font-medium text-accent hover:text-accent-hover">
          Sign in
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
    defaultValues: { password: "", confirm_password: "" },
  });

  const onSubmit = async (values: ResetPasswordInput) => {
    if (!configured) {
      setServerError("Supabase authentication is not configured yet.");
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
        setServerError(error.message);
        return;
      }

      toast({
        variant: "success",
        title: "Password updated",
        description: "Your password has been securely changed.",
      });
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
      {!configured ? (
        <Alert
          variant="info"
          title="Password reset unavailable"
          description="Configure Supabase environment variables to update passwords."
        />
      ) : null}

      {serverError ? <Alert variant="error" description={serverError} /> : null}

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField
          label="New Password"
          required
          hint="Minimum 8 characters."
          error={form.formState.errors.password?.message}
        >
          <Input
            type="password"
            autoComplete="new-password"
            placeholder="Enter new password"
            {...form.register("password")}
          />
        </FormField>

        <FormField
          label="Confirm New Password"
          required
          error={form.formState.errors.confirm_password?.message}
        >
          <Input
            type="password"
            autoComplete="new-password"
            placeholder="Re-enter new password"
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
          Update Password
        </Button>
      </form>
    </div>
  );
}
