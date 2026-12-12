"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, RotateCw, Sparkles } from "lucide-react";
import { cn } from "@spread/ui";
import { dispatchCrackerBurst } from "./cracker-fireworks";

export interface StyleWheelOption {
  label: string;
  href: string;
  subtitle?: string;
}

export interface StyleDiscoveryWheelProps {
  options: StyleWheelOption[];
}

const FALLBACK_OPTIONS: StyleWheelOption[] = [
  { label: "New Drops", href: "/shop?sort=newest", subtitle: "Fresh seasonal releases" },
  { label: "Bestsellers", href: "/shop?bestseller=true", subtitle: "Most-loved customer picks" },
  { label: "Featured", href: "/shop?featured=true", subtitle: "Handpicked signature edits" },
  { label: "Value Picks", href: "/shop?sort=price_asc", subtitle: "Smart everyday pricing" },
  { label: "Top Rated", href: "/shop?sort=popularity", subtitle: "Trending styles right now" },
  { label: "All Styles", href: "/shop", subtitle: "Explore the full catalogue" },
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function buildWedgePath(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? "0" : "1";
  return `M ${cx} ${cy} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
}

export function StyleDiscoveryWheel({ options }: StyleDiscoveryWheelProps) {
  const wheelRef = React.useRef<HTMLDivElement | null>(null);
  const spinTimeoutRef = React.useRef<number | null>(null);

  // Build 6 or 8 balanced wedges using real live categories + real fallback routes
  const wedges = React.useMemo<StyleWheelOption[]>(() => {
    const merged: StyleWheelOption[] = [];
    const seen = new Set<string>();

    for (const item of [...options, ...FALLBACK_OPTIONS]) {
      const key = item.href.toLowerCase();
      if (!seen.has(key) && item.label.trim()) {
        seen.add(key);
        merged.push({
          ...item,
          label: item.label.trim().slice(0, 14),
        });
      }
      if (merged.length >= 6) break;
    }

    while (merged.length < 6) {
      merged.push(FALLBACK_OPTIONS[merged.length % FALLBACK_OPTIONS.length]!);
    }

    return merged;
  }, [options]);

  const [rotation, setRotation] = React.useState(0);
  const [spinning, setSpinning] = React.useState(false);
  const [selected, setSelected] = React.useState<StyleWheelOption | null>(null);

  React.useEffect(() => {
    return () => {
      if (spinTimeoutRef.current !== null) {
        window.clearTimeout(spinTimeoutRef.current);
      }
    };
  }, []);

  const sliceAngle = 360 / wedges.length;

  const handleSpin = () => {
    if (spinning) return;

    const pickedIndex = Math.floor(Math.random() * wedges.length);
    const pickedOption = wedges[pickedIndex]!;
    // Center of picked slice in wheel coordinates
    const sliceCenter = pickedIndex * sliceAngle + sliceAngle / 2;
    // Rotate so sliceCenter aligns with top pointer (0 deg)
    const desiredMod = (360 - sliceCenter) % 360;
    const currentMod = ((rotation % 360) + 360) % 360;
    const delta = (desiredMod - currentMod + 360) % 360;
    const extraSpins = (4 + Math.floor(Math.random() * 2)) * 360;
    const nextRotation = rotation + extraSpins + delta;

    setSpinning(true);
    setRotation(nextRotation);

    spinTimeoutRef.current = window.setTimeout(() => {
      setSpinning(false);
      setSelected(pickedOption);

      // Celebrate the picked style with an instant festive blue-and-gold cracker pop!
      const rect = wheelRef.current?.getBoundingClientRect();
      if (rect) {
        dispatchCrackerBurst({
          x: rect.left + rect.width / 2,
          y: Math.max(80, rect.top + rect.height * 0.35),
          instant: true,
        });
      } else {
        dispatchCrackerBurst({ count: 1 });
      }
    }, 3100);
  };

  return (
    <div className="flex flex-col items-center gap-5">
      <div ref={wheelRef} className="relative flex items-center justify-center">
        {/* Top royal-blue pointer triangle */}
        <div
          aria-hidden="true"
          className="absolute -top-2.5 left-1/2 z-20 -translate-x-1/2 drop-shadow-sm"
        >
          <svg width="24" height="20" viewBox="0 0 24 20" fill="none">
            <path
              d="M12 19L2 2H22L12 19Z"
              fill="#1D4ED8"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        {/* Precision SVG Wheel */}
        <div className="relative h-[220px] w-[220px] rounded-full border-[3px] border-accent bg-white p-1 shadow-[0_12px_30px_-10px_rgba(29,78,216,0.28)] sm:h-[238px] sm:w-[238px]">
          <svg
            viewBox="0 0 240 240"
            className="h-full w-full rounded-full"
            style={{
              transform: `rotate(${rotation}deg)`,
              transition: spinning
                ? "transform 3.1s cubic-bezier(0.14, 0.88, 0.22, 1)"
                : "none",
            }}
            aria-hidden="true"
          >
            {wedges.map((option, idx) => {
              const startAngle = idx * sliceAngle;
              const endAngle = startAngle + sliceAngle;
              const midAngle = startAngle + sliceAngle / 2;
              const isBlue = idx % 2 === 0;
              const labelPos = polarToCartesian(120, 120, 74, midAngle);

              return (
                <g key={`${option.href}-${idx}`}>
                  <path
                    d={buildWedgePath(120, 120, 118, startAngle, endAngle)}
                    fill={isBlue ? "#EFF5FF" : "#FFFFFF"}
                    stroke="#C7D9FA"
                    strokeWidth="1.2"
                  />
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    fill={isBlue ? "#1D4ED8" : "#0B1736"}
                    fontSize="10.5"
                    fontWeight="700"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    transform={`rotate(${midAngle}, ${labelPos.x}, ${labelPos.y})`}
                    style={{
                      fontFamily: "var(--font-mono), monospace",
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                    }}
                  >
                    {option.label.length > 11
                      ? `${option.label.slice(0, 10)}…`
                      : option.label}
                  </text>
                </g>
              );
            })}
            <circle cx="120" cy="120" r="117" fill="none" stroke="#1D4ED8" strokeWidth="1.5" strokeOpacity="0.25" />
          </svg>

          {/* Interactive Center Hub Button */}
          <button
            type="button"
            onClick={handleSpin}
            disabled={spinning}
            aria-label="Spin style wheel for a curated collection pick"
            className={cn(
              "absolute left-1/2 top-1/2 z-10 inline-flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border-2 border-white bg-accent text-white shadow-elevated transition-all duration-150 hover:scale-105 hover:bg-accent-hover active:scale-95 disabled:cursor-wait",
              spinning && "scale-95"
            )}
          >
            <RotateCw
              className={cn("h-4 w-4", spinning && "animate-spin")}
              aria-hidden="true"
            />
            <span className="mt-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.12em]">
              Spin
            </span>
          </button>
        </div>
      </div>

      {/* Live Result Pill / Action */}
      <div className="min-h-[44px] text-center">
        {selected && !spinning ? (
          <div className="spread-animate-fade-up inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-accent/25 bg-white px-4 py-1.5 shadow-subtle">
            <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span className="text-xs font-medium text-ink-secondary">
              Picked for you:
            </span>
            <Link
              href={selected.href}
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent underline-offset-4 hover:underline"
            >
              {selected.label}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleSpin}
            disabled={spinning}
            className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-white px-4 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-accent shadow-subtle transition-colors hover:border-accent hover:bg-accent-soft disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {spinning ? "Selecting your edit..." : "Spin for a style pick"}
          </button>
        )}
      </div>
    </div>
  );
}
