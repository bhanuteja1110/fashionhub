"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import {
  profileUpdateSchema,
  type Profile,
  type ProfileUpdateInput,
} from "@spread/shared";
import { Alert, Button, FormField, Input, useToast } from "@spread/ui";

export function ProfileForm({
  profile,
  phone,
  email,
  isPhoneAuth = false,
}: {
  profile: Profile | null;
  phone: string;
  email: string;
  isPhoneAuth?: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const form = useForm<ProfileUpdateInput>({
    resolver: zodResolver(profileUpdateSchema),
    defaultValues: {
      full_name: profile?.full_name ?? "",
      email: email || "",
      phone: profile?.phone ?? "",
      avatar_url: profile?.avatar_url ?? "",
    },
  });

  const onSubmit = async (values: ProfileUpdateInput) => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = (await res.json()) as { profile?: Profile; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Unable to save profile.");
        return;
      }
      toast({ variant: "success", title: "Profile updated" });
      router.refresh();
    } catch {
      setError("Network error updating profile.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={form.handleSubmit(onSubmit)}
      className="max-w-xl space-y-5 rounded-lg border border-border-subtle bg-bg-primary p-6"
      noValidate
    >
      {error ? <Alert variant="error" description={error} /> : null}

      {isPhoneAuth ? (
        <FormField
          label="Mobile Number"
          hint="Verified via your mobile OTP sign-in credentials."
        >
          <Input value={phone} disabled readOnly />
        </FormField>
      ) : (
        <FormField
          label="Email Address"
          hint="Managed via your account login credentials."
        >
          <Input value={email} disabled readOnly />
        </FormField>
      )}

      <FormField
        label="Full Name"
        required
        error={form.formState.errors.full_name?.message}
      >
        <Input {...form.register("full_name")} placeholder="Your full name" />
      </FormField>

      {isPhoneAuth ? (
        <FormField
          label="Email Address"
          hint="Optional — used for order confirmation emails and payment receipts."
          error={form.formState.errors.email?.message}
        >
          <Input
            type="email"
            autoComplete="email"
            {...form.register("email")}
            placeholder="you@example.com"
          />
        </FormField>
      ) : (
        <FormField
          label="Phone Number"
          error={form.formState.errors.phone?.message}
        >
          <Input
            type="tel"
            autoComplete="tel"
            {...form.register("phone")}
            placeholder="+91 98765 43210"
          />
        </FormField>
      )}

      <FormField
        label="Avatar Image URL"
        hint="Optional public image URL for your profile photo."
        error={form.formState.errors.avatar_url?.message}
      >
        <Input {...form.register("avatar_url")} placeholder="https://..." />
      </FormField>

      <div className="pt-2">
        <Button type="submit" loading={submitting}>
          Save Changes
        </Button>
      </div>
    </form>
  );
}
