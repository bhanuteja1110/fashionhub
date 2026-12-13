"use client";

import * as React from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { Button, Input, useToast } from "@spread/ui";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function NewsletterForm() {
  const { toast } = useToast();
  const [email, setEmail] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [subscribedMessage, setSubscribedMessage] = React.useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSubscribedMessage(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || normalizedEmail.length > 254 || !EMAIL_REGEX.test(normalizedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail }),
      });
      const data = (await res.json()) as {
        subscribed?: boolean;
        message?: string;
        error?: string;
      };

      if (!res.ok) {
        setError(data.error ?? "Unable to subscribe right now.");
        return;
      }

      const msg = data.message ?? "Thank you for subscribing to Famous Fashion Hub.";
      setSubscribedMessage(msg);
      setEmail("");
      toast({
        variant: "success",
        title: "Newsletter updated",
        description: msg,
      });
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="w-full max-w-md" noValidate>
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <Input
          type="email"
          name="email"
          autoComplete="email"
          placeholder="Enter your email address"
          aria-label="Email address"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (error) setError(null);
          }}
          error={Boolean(error)}
          inputSize="lg"
          className="bg-bg-primary"
        />
        <Button
          type="submit"
          size="lg"
          loading={loading}
          rightIcon={<ArrowRight className="h-4 w-4" />}
          className="shrink-0"
        >
          Subscribe
        </Button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-[13px] text-[#DC2626]">
          {error}
        </p>
      ) : null}
      {subscribedMessage ? (
        <p
          role="status"
          className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#15803D]"
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {subscribedMessage}
        </p>
      ) : null}
    </form>
  );
}
