"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import type { FaqItem } from "@spread/shared";
import { cn } from "@spread/ui";

export function FaqAccordion({ items }: { items: FaqItem[] }) {
  const [openIndex, setOpenIndex] = React.useState<number | null>(0);

  return (
    <div className="divide-y divide-[#E7E9EE] rounded-lg border border-border-subtle bg-bg-primary">
      {items.map((item, idx) => {
        const isOpen = openIndex === idx;
        return (
          <div key={`${item.question}-${idx}`}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenIndex(isOpen ? null : idx)}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-bg-secondary"
            >
              <span className="text-sm font-semibold text-ink-primary">
                {item.question}
              </span>
              <ChevronDown
                className={cn(
                  "h-4 w-4 shrink-0 text-ink-secondary transition-transform duration-150",
                  isOpen && "rotate-180"
                )}
                aria-hidden="true"
              />
            </button>
            {isOpen ? (
              <div className="px-5 pb-5 text-sm leading-relaxed text-ink-secondary whitespace-pre-line">
                {item.answer}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
