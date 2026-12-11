"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Loader2, Lock } from "lucide-react";
import { useForm } from "react-hook-form";
import {
  createSupabaseBrowserClient,
  isSupabaseConfigured,
  resetPasswordSchema,
  type ResetPasswordInput,
} from "@spread/shared";
import { Alert, BrandLogo, Button, Card, CardContent, FormField, Input } from "@spread/ui";

type RecoveryState = "checking" | "ready" | "invalid";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [recoveryState, setRecoveryState] = React.useState<RecoveryState>("checking");
  const [recoveryNotice, setRecoveryNotice] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      password: "",
      confirm_password: "",
    },
  });

  React.useEffect(() => {
    let active = true;

    if (!isSupabaseConfigured()) {
      setRecoveryState("invalid");
      setRecoveryNotice("Supabase environment is not configured.");
      return;
    }

    const supabase = createSupabaseBrowserClient();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if ((event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") && session) {
        setRecoveryState("ready");
        setRecoveryNotice(null);
      }
    });

    async function verifyRecoverySession() {
      try {
        const params = new URLSearchParams(window.location.search);
        const code = params.get("code");

        if (code) {
          const { data: exchanged, error: exchangeError } =
            await supabase.auth.exchangeCodeForSession(code);

          if (!active) return;

          if (exchangeError || !exchanged.session) {
            setRecoveryState("invalid");
            setRecoveryNotice(
              "This password recovery link is invalid or has expired. Please request a fresh recovery email."
            );
            return;
          }

          // Clean the one-time PKCE code from the browser address bar
          const cleanUrl = `${window.location.pathname}`;
          window.history.replaceState({}, "", cleanUrl);
          setRecoveryState("ready");
          return;
        }

        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (!active) return;

        if (sessionError || !session) {
          setRecoveryState("invalid");
          setRecoveryNotice(
            "No active password recovery session was found. Your reset link may have expired or already been used."
          );
          return;
        }

        setRecoveryState("ready");
      } catch {
        if (!active) return;
        setRecoveryState("invalid");
        setRecoveryNotice(
          "Unable to verify your recovery session. Please request a new password reset link."
        );
      }
    }

    void verifyRecoverySession();

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function onSubmit(values: ResetPasswordInput) {
    setServerError(null);
    setSubmitting(true);

    if (!isSupabaseConfigured()) {
      setServerError("Supabase environment is not configured.");
      setSubmitting(false);
      return;
    }

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.updateUser({
        password: values.password,
      });

      if (error) {
        setServerError(
          error.message || "Unable to update password. Your recovery link may have expired."
        );
        setSubmitting(false);
        return;
      }

      setSuccess(true);
      window.setTimeout(() => {
        router.replace("/login");
      }, 1500);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Password update failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg-secondary px-4 py-12">
      <div className="spread-animate-fade-up w-full max-w-[420px] space-y-6">
        <div className="flex flex-col items-center text-center">
          <BrandLogo size="lg" subtitle="Owner" />
          <h1 className="mt-5 font-display text-[22px] font-semibold tracking-[-0.025em] text-ink-primary">
            Set a new password
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Choose a strong password of at least 8 characters for your owner account.
          </p>
        </div>

        <Card>
          <CardContent className="space-y-4 p-6">
            {recoveryState === "checking" ? (
              <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
                <Loader2 className="h-5 w-5 animate-spin text-accent" aria-hidden="true" />
                <p className="text-sm font-medium text-ink-primary">
                  Verifying recovery link...
                </p>
                <p className="text-xs text-ink-secondary">
                  Checking your secure password reset session.
                </p>
              </div>
            ) : recoveryState === "invalid" ? (
              <div className="space-y-4">
                <Alert
                  variant="warning"
                  title="Recovery link expired or missing"
                  description={
                    recoveryNotice ||
                    "This password reset link is invalid or has expired. Request a new link to continue."
                  }
                />
                <Link
                  href="/forgot-password"
                  className="inline-flex h-10 w-full items-center justify-center rounded-md bg-[#111318] px-4 text-sm font-medium text-white shadow-subtle transition-colors hover:bg-[#232730]"
                >
                  Request a New Reset Link
                </Link>
              </div>
            ) : (
              <>
                {success ? (
                  <Alert
                    variant="success"
                    title="Password updated"
                    description="Redirecting you to the owner sign-in page..."
                  />
                ) : null}

                {serverError ? (
                  <Alert variant="error" title="Update failed" description={serverError} />
                ) : null}

                {!success ? (
                  <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
                    <FormField label="New Password" error={errors.password?.message} required>
                      <Input
                        type="password"
                        autoComplete="new-password"
                        placeholder="At least 8 characters"
                        leftIcon={<Lock className="h-4 w-4" />}
                        {...register("password")}
                      />
                    </FormField>

                    <FormField
                      label="Confirm New Password"
                      error={errors.confirm_password?.message}
                      required
                    >
                      <Input
                        type="password"
                        autoComplete="new-password"
                        placeholder="Repeat new password"
                        leftIcon={<Lock className="h-4 w-4" />}
                        {...register("confirm_password")}
                      />
                    </FormField>

                    <Button type="submit" fullWidth loading={submitting}>
                      Update Password
                    </Button>
                  </form>
                ) : null}
              </>
            )}

            <div className="pt-1 text-center">
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary transition-colors hover:text-ink-primary"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Return to Sign In
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
