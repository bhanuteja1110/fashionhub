import * as React from "react";

export interface EditorialMarqueeProps {
  items: string[];
}

export function EditorialMarquee({ items }: EditorialMarqueeProps) {
  const cleanItems = items.map((i) => i.trim()).filter(Boolean);
  if (cleanItems.length === 0) return null;

  // Repeat items enough times to ensure a seamless full-bleed continuous band
  const trackItems = [...cleanItems, ...cleanItems, ...cleanItems];

  return (
    <section
      aria-label="Store highlights"
      className="ffh-marquee-wrap relative w-full overflow-hidden border-y border-[#1E40AF] bg-accent py-3 text-white shadow-subtle"
    >
      <div className="ffh-marquee-track items-center">
        {[0, 1].map((dupIndex) => (
          <div
            key={dupIndex}
            aria-hidden={dupIndex === 1 ? "true" : undefined}
            className="flex shrink-0 items-center"
          >
            {trackItems.map((label, idx) => (
              <span
                key={`${dupIndex}-${idx}`}
                className="inline-flex shrink-0 items-center"
              >
                <span className="font-editorial text-lg font-bold uppercase tracking-[0.14em] text-white sm:text-xl">
                  {label}
                </span>
                <span
                  aria-hidden="true"
                  className="mx-6 inline-block text-xs text-[#93C5FD] sm:mx-8"
                >
                  ✦
                </span>
              </span>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
