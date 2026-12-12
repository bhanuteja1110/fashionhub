"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { Lock, Mail, ShieldAlert, Terminal } from "lucide-react";
import { useForm } from "react-hook-form";
import {
  createSupabaseBrowserClient,
  loginSchema,
  sanitizeRedirectPath,
  type LoginInput,
} from "@spread/shared";
import { Alert, BrandLogo, Button, Card, CardContent, FormField, Input } from "@spread/ui";

export function LoginForm({ storeUrl }: { storeUrl: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/dashboard";
  const authErrorParam = searchParams.get("error");

  const [serverError, setServerError] = React.useState<string | null>(
    authErrorParam === "auth_callback_failed"
      ? "Your sign-in or password recovery link is invalid or has expired. Please try again or request a new recovery link."
      : null
  );
  const [submitting, setSubmitting] = React.useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  async function onSubmit(values: LoginInput) {
    setServerError(null);
    setSubmitting(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });

      if (signInError) {
        setServerError(signInError.message || "Invalid email or password.");
        setSubmitting(false);
        return;
      }

      // Strictly verify role from server PostgreSQL `profiles` table
      const sessionRes = await fetch("/api/auth/session", { cache: "no-store" });
      const sessionData = (await sessionRes.json()) as {
        authorized?: boolean;
        role?: string | null;
      };

      if (!sessionRes.ok || !sessionData.authorized) {
        // Immediately sign out unauthorized customer accounts
        await supabase.auth.signOut();
        await fetch("/api/auth/logout", { method: "POST" });
        setServerError(
          "Access denied. This account does not have owner or staff authorization for the Famous Fashion Hub Owner Dashboard."
        );
        setSubmitting(false);
        return;
      }

      const sanitizedNext = sanitizeRedirectPath(nextPath, "/dashboard");
      const safeNext = sanitizedNext === "/login" ? "/dashboard" : sanitizedNext;
      router.replace(safeNext);
      router.refresh();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Unable to sign in right now.");
      setSubmitting(false);
    }
  }

  return (
    <div className="ffh-owner-canvas flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-[420px] space-y-6">
        <div className="flex flex-col items-center text-center">
          <BrandLogo size="lg" subtitle="Owner" />
          <h1 className="mt-5 font-display text-[22px] font-semibold tracking-[-0.025em] text-ink-primary">
            Sign in to Owner Portal
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Manage products, inventory, orders, and store configuration.
          </p>
        </div>

        <Card elevation="raised">
          <CardContent className="space-y-5 p-6">
            {serverError ? (
              <Alert variant="error" title="Sign in failed" description={serverError} />
            ) : null}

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

              <FormField label="Password" error={errors.password?.message} required>
                <Input
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  leftIcon={<Lock className="h-4 w-4" />}
                  {...register("password")}
                />
              </FormField>

              <div className="flex items-center justify-end">
                <Link
                  href="/forgot-password"
                  className="text-xs font-medium text-accent hover:text-accent-hover"
                >
                  Forgot password?
                </Link>
              </div>

              <Button type="submit" fullWidth loading={submitting}>
                Sign In to Dashboard
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="rounded-lg border border-border-subtle bg-bg-primary p-4 text-xs leading-relaxed text-ink-secondary shadow-subtle">
          <div className="flex items-start gap-2.5">
            <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <div>
              <p className="font-semibold text-ink-primary">Private Owner Access Only</p>
              <p className="mt-1">
                Public registration is disabled for security. Owner accounts are provisioned
                exclusively through the server CLI:{" "}
                <code className="rounded-sm bg-bg-secondary px-1.5 py-0.5 font-mono text-[11.5px] text-ink-primary">
                  npm run provision:owner
                </code>
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-2 text-xs text-ink-secondary">
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Looking to shop?</span>
          <a
            href={storeUrl}
            className="font-medium text-ink-primary underline-offset-4 hover:underline"
          >
            Go to Famous Fashion Hub Storefront
          </a>
        </div>
      </div>
    </div>
  );
}
