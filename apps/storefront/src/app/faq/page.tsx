import type { Metadata } from "next";
import Link from "next/link";
import { HelpCircle } from "lucide-react";
import { buttonVariants, EmptyState } from "@spread/ui";
import { FaqAccordion } from "@/components/faq-accordion";
import { getStoreSettings } from "@/lib/storefront-data";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "FAQ",
  description: "Answers to common questions about ordering, shipping, payments, and returns at SPREAD.",
};

export default async function FaqPage() {
  const settings = await getStoreSettings();
  const items = settings.faq_items ?? [];

  return (
    <div className="spread-container max-w-3xl py-12 lg:py-16">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-accent">
        Help Center
      </p>
      <h1 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-ink-primary sm:text-4xl">
        Frequently Asked Questions
      </h1>
      <p className="mt-2.5 text-sm text-ink-secondary sm:text-base">
        Everything you need to know about shopping with {settings.store_name || "SPREAD"}.
      </p>

      <div className="mt-8">
        {items.length > 0 ? (
          <FaqAccordion items={items} />
        ) : (
          <EmptyState
            icon={<HelpCircle className="h-6 w-6" />}
            title="FAQs coming soon"
            description="Store owners can add frequently asked questions anytime from Store Settings."
            action={
              <Link href="/contact" className={buttonVariants({ variant: "outline" })}>
                Contact Support
              </Link>
            }
          />
        )}
      </div>

      <div className="mt-10 rounded-lg border border-border-subtle bg-bg-secondary p-6 text-sm text-ink-secondary">
        Still have questions?{" "}
        <Link href="/contact" className="font-medium text-accent hover:underline">
          Contact our support team
        </Link>
        .
      </div>
    </div>
  );
}
