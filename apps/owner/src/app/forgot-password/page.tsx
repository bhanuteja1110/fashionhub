"use client";

import * as React from "react";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Mail } from "lucide-react";
import { useForm } from "react-hook-form";
import {
  createSupabaseBrowserClient,
  forgotPasswordSchema,
  getOwnerUrl,
  isSupabaseConfigured,
  type ForgotPasswordInput,
} from "@spread/shared";
import { Alert, BrandLogo, Button, Card, CardContent, FormField, Input } from "@spread/ui";

export default function ForgotPasswordPage() {
  const [sent, setSent] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit(values: ForgotPasswordInput) {
    setServerError(null);
    setSubmitting(true);

    if (!isSupabaseConfigured()) {
      setServerError("Supabase environment is not configured.");
      setSubmitting(false);
      return;
    }

    try {
      const supabase = createSupabaseBrowserClient();
      const baseOrigin =
        typeof window !== "undefined" && window.location.origin
          ? window.location.origin
          : getOwnerUrl();
      const redirectTo = `${baseOrigin}/auth/callback?next=/reset-password`;
      const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
        redirectTo,
      });

      if (error) {
        setServerError(error.message || "Unable to send password reset email.");
      } else {
        setSent(true);
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Failed to send reset link.");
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
            Reset owner password
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Enter your owner email address and we will send a secure password recovery link.
          </p>
        </div>

        <Card>
          <CardContent className="space-y-4 p-6">
            {sent ? (
              <Alert
                variant="success"
                title="Recovery link sent"
                description="If an account matches this email address, check your inbox for the reset link. Links expire after a short period for your security."
              />
            ) : null}

            {serverError ? (
              <Alert variant="error" title="Request failed" description={serverError} />
            ) : null}

            {!sent ? (
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
                <FormField label="Email Address" error={errors.email?.message} required>
                  <Input
                    type="email"
                    autoComplete="email"
                    placeholder="owner@famousfashionhub.com"
                    leftIcon={<Mail className="h-4 w-4" />}
                    {...register("email")}
                  />
                </FormField>

                <Button type="submit" fullWidth loading={submitting}>
                  Send Recovery Link
                </Button>
              </form>
            ) : null}

            <div className="pt-1 text-center">
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary transition-colors hover:text-ink-primary"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Sign In
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
