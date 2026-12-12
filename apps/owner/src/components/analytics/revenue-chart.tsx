"use client";

import * as React from "react";
import { BarChart3, LineChart as LineChartIcon, TrendingUp } from "lucide-react";
import { addMoney, formatCurrency, isOrderRevenueEligible } from "@spread/shared";
import { Card, CardContent, CardHeader, CardTitle, cn, EmptyState } from "@spread/ui";
import type { RevenueOrderPoint } from "@/lib/owner-data";

export type ChartGranularity = "daily" | "weekly" | "monthly" | "yearly";
export type DateRangePreset = "7d" | "30d" | "90d" | "12m" | "all";
export type ChartStyle = "bar" | "line";

interface RevenueBucket {
  key: string;
  label: string;
  fullLabel: string;
  revenue: number;
  orderCount: number;
}

interface ChartSeriesResult {
  buckets: RevenueBucket[];
  periodRevenue: number;
  periodOrders: number;
  windowCapped: boolean;
}

const MAX_TIMELINE_SLOTS = 120;
const MIN_X_LABEL_GAP_PX = 66;

const GRANULARITY_OPTIONS: { value: ChartGranularity; label: string; unitPlural: string }[] = [
  { value: "daily", label: "Daily", unitPlural: "days" },
  { value: "weekly", label: "Weekly", unitPlural: "weeks" },
  { value: "monthly", label: "Monthly", unitPlural: "months" },
  { value: "yearly", label: "Yearly", unitPlural: "years" },
];

const RANGE_OPTIONS: { value: DateRangePreset; label: string }[] = [
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "90d", label: "90D" },
  { value: "12m", label: "12M" },
  { value: "all", label: "All" },
];

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
};

function getCurrencySymbol(currency: string): string {
  const code = currency.trim().toUpperCase();
  if (CURRENCY_SYMBOLS[code]) return CURRENCY_SYMBOLS[code];

  try {
    const parts = new Intl.NumberFormat("en", {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).formatToParts(0);
    const symbolPart = parts.find((p) => p.type === "currency");
    if (symbolPart?.value) return symbolPart.value;
  } catch {
    // Fallback to currency code prefix
  }
  return `${code} `;
}

function formatCompactAxis(value: number, currency: string): string {
  const code = currency.trim().toUpperCase();
  const sym = getCurrencySymbol(code);
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";

  if (code === "INR") {
    if (abs >= 10_000_000) return `${sign}${sym}${(abs / 10_000_000).toFixed(1)}Cr`;
    if (abs >= 100_000) return `${sign}${sym}${(abs / 100_000).toFixed(1)}L`;
    if (abs >= 1_000) return `${sign}${sym}${(abs / 1_000).toFixed(1)}K`;
    return `${sign}${sym}${Math.round(abs)}`;
  }

  if (abs >= 1_000_000_000) return `${sign}${sym}${(abs / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${sign}${sym}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${sym}${(abs / 1_000).toFixed(1)}K`;
  return `${sign}${sym}${Math.round(abs)}`;
}

function computeNiceMax(rawMax: number): number {
  if (rawMax <= 0) return 100;
  const target = rawMax * 1.15;
  const magnitude = Math.pow(10, Math.floor(Math.log10(target)));
  const normalized = target / magnitude;

  let niceNormalized: number;
  if (normalized <= 1.2) niceNormalized = 1.2;
  else if (normalized <= 1.5) niceNormalized = 1.5;
  else if (normalized <= 2) niceNormalized = 2;
  else if (normalized <= 2.5) niceNormalized = 2.5;
  else if (normalized <= 4) niceNormalized = 4;
  else if (normalized <= 5) niceNormalized = 5;
  else if (normalized <= 8) niceNormalized = 8;
  else niceNormalized = 10;

  return Math.max(4, Math.ceil(niceNormalized * magnitude));
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function startOfWeek(date: Date): Date {
  const d = startOfDay(date);
  const day = d.getDay(); // 0 = Sun
  const diff = (day + 6) % 7; // Monday start
  d.setDate(d.getDate() - diff);
  return d;
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function startOfYear(date: Date): Date {
  return new Date(date.getFullYear(), 0, 1);
}

function alignToBucketStart(date: Date, granularity: ChartGranularity): Date {
  if (granularity === "daily") return startOfDay(date);
  if (granularity === "weekly") return startOfWeek(date);
  if (granularity === "monthly") return startOfMonth(date);
  return startOfYear(date);
}

function shiftBucketDate(date: Date, granularity: ChartGranularity, delta: number): Date {
  const d = new Date(date);
  if (granularity === "daily") d.setDate(d.getDate() + delta);
  else if (granularity === "weekly") d.setDate(d.getDate() + delta * 7);
  else if (granularity === "monthly") d.setMonth(d.getMonth() + delta);
  else d.setFullYear(d.getFullYear() + delta);
  return d;
}

function getRangeStartDate(range: DateRangePreset, now: Date): Date | null {
  const base = startOfDay(now);
  switch (range) {
    case "7d": {
      const d = new Date(base);
      d.setDate(d.getDate() - 6);
      return d;
    }
    case "30d": {
      const d = new Date(base);
      d.setDate(d.getDate() - 29);
      return d;
    }
    case "90d": {
      const d = new Date(base);
      d.setDate(d.getDate() - 89);
      return d;
    }
    case "12m": {
      return new Date(base.getFullYear(), base.getMonth() - 11, 1);
    }
    case "all":
    default:
      return null;
  }
}

function formatBucketKey(date: Date, granularity: ChartGranularity): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  if (granularity === "yearly") return `${y}`;
  if (granularity === "monthly") return `${y}-${m}`;
  return `${y}-${m}-${d}`;
}

function formatBucketLabels(
  date: Date,
  granularity: ChartGranularity
): { label: string; fullLabel: string } {
  if (granularity === "yearly") {
    const year = String(date.getFullYear());
    return { label: year, fullLabel: `Year ${year}` };
  }
  if (granularity === "monthly") {
    const short = new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit" }).format(
      date
    );
    const full = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(date);
    return { label: short, fullLabel: full };
  }
  if (granularity === "weekly") {
    const end = new Date(date);
    end.setDate(end.getDate() + 6);
    const short = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short" }).format(date);
    const endShort = new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(end);
    return { label: short, fullLabel: `Week of ${short} – ${endShort}` };
  }
  const short = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short" }).format(date);
  const full = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
  return { label: short, fullLabel: full };
}

function buildChartSeries(
  orders: RevenueOrderPoint[],
  granularity: ChartGranularity,
  range: DateRangePreset
): ChartSeriesResult {
  const now = new Date();
  const rangeStart = getRangeStartDate(range, now);

  const eligible = orders.filter((order) => {
    if (!isOrderRevenueEligible(order)) return false;
    const created = new Date(order.created_at);
    if (Number.isNaN(created.getTime())) return false;
    if (rangeStart && created < rangeStart) return false;
    return true;
  });

  if (eligible.length === 0) {
    return { buckets: [], periodRevenue: 0, periodOrders: 0, windowCapped: false };
  }

  // Always compute true period KPI totals across ALL eligible in-range orders
  const periodRevenue = addMoney(...eligible.map((o) => o.total_amount));
  const periodOrders = eligible.length;

  const bucketMap = new Map<string, RevenueBucket>();

  let earliest = rangeStart ? new Date(rangeStart) : new Date(eligible[0]!.created_at);
  for (const order of eligible) {
    const d = new Date(order.created_at);
    if (!rangeStart && d < earliest) {
      earliest = d;
    }

    const bucketDate = alignToBucketStart(d, granularity);
    const key = formatBucketKey(bucketDate, granularity);
    const existing = bucketMap.get(key);
    if (existing) {
      existing.revenue = addMoney(existing.revenue, order.total_amount);
      existing.orderCount += 1;
    } else {
      const { label, fullLabel } = formatBucketLabels(bucketDate, granularity);
      bucketMap.set(key, {
        key,
        label,
        fullLabel,
        revenue: order.total_amount,
        orderCount: 1,
      });
    }
  }

  const naturalStart = alignToBucketStart(earliest, granularity);
  const end = alignToBucketStart(now, granularity);

  // Slide backwards from `now` when the range spans > MAX_TIMELINE_SLOTS buckets
  // so recent data is NEVER dropped (e.g. Daily + 12M or All shows the most recent 120 days).
  const earliestAllowedStart = shiftBucketDate(end, granularity, -(MAX_TIMELINE_SLOTS - 1));
  const windowCapped = naturalStart < earliestAllowedStart;
  let cursor = windowCapped ? earliestAllowedStart : naturalStart;

  const slots: RevenueBucket[] = [];
  let count = 0;

  while (cursor <= end && count < MAX_TIMELINE_SLOTS) {
    const key = formatBucketKey(cursor, granularity);
    const existing = bucketMap.get(key);
    if (existing) {
      slots.push(existing);
    } else {
      const { label, fullLabel } = formatBucketLabels(cursor, granularity);
      slots.push({ key, label, fullLabel, revenue: 0, orderCount: 0 });
    }

    cursor = shiftBucketDate(cursor, granularity, 1);
    count += 1;
  }

  if (slots.length === 0) {
    const sorted = Array.from(bucketMap.values()).sort((a, b) => (a.key < b.key ? -1 : 1));
    return {
      buckets: sorted.slice(-MAX_TIMELINE_SLOTS),
      periodRevenue,
      periodOrders,
      windowCapped: sorted.length > MAX_TIMELINE_SLOTS,
    };
  }

  return {
    buckets: slots,
    periodRevenue,
    periodOrders,
    windowCapped,
  };
}

/**
 * Selects non-overlapping X-axis tick indices by enforcing a strict minimum
 * horizontal pixel separation (`MIN_X_LABEL_GAP_PX`) between adjacent rendered
 * labels, preventing collisions like `"10 De11 Dec"` near the final tick.
 */
function computeVisibleXLabelIndices(
  count: number,
  padLeft: number,
  innerW: number
): Set<number> {
  const visible = new Set<number>();
  if (count <= 0) return visible;
  if (count === 1) {
    visible.add(0);
    return visible;
  }

  const slotW = innerW / count;
  const getCx = (idx: number) => padLeft + idx * slotW + slotW / 2;

  const lastIdx = count - 1;
  const lastCx = getCx(lastIdx);

  const minPixelStep = Math.max(1, Math.ceil(MIN_X_LABEL_GAP_PX / Math.max(slotW, 1)));
  const targetStep = count > 14 ? Math.ceil(count / 8) : 1;
  const step = Math.max(minPixelStep, targetStep);

  visible.add(0);
  let lastShownCx = getCx(0);

  for (let i = step; i < lastIdx; i += step) {
    const cx = getCx(i);
    if (cx - lastShownCx >= MIN_X_LABEL_GAP_PX && lastCx - cx >= MIN_X_LABEL_GAP_PX) {
      visible.add(i);
      lastShownCx = cx;
    }
  }

  if (lastCx - lastShownCx >= MIN_X_LABEL_GAP_PX) {
    visible.add(lastIdx);
  }

  return visible;
}

export interface RevenueChartProps {
  orders: RevenueOrderPoint[];
  currency: string;
}

export function RevenueChart({ orders, currency }: RevenueChartProps) {
  const [granularity, setGranularity] = React.useState<ChartGranularity>("daily");
  const [range, setRange] = React.useState<DateRangePreset>("30d");
  const [chartStyle, setChartStyle] = React.useState<ChartStyle>("bar");
  const [hoveredIndex, setHoveredIndex] = React.useState<number | null>(null);
  const [selectedIndex, setSelectedIndex] = React.useState<number | null>(null);

  const series = React.useMemo(
    () => buildChartSeries(orders, granularity, range),
    [orders, granularity, range]
  );

  const { buckets, periodRevenue, periodOrders, windowCapped } = series;

  const activeIndex = hoveredIndex ?? selectedIndex;
  const activeBucket = activeIndex !== null ? buckets[activeIndex] ?? null : null;

  const activeGranularityMeta =
    GRANULARITY_OPTIONS.find((g) => g.value === granularity) ?? GRANULARITY_OPTIONS[0]!;

  // SVG coordinate constants
  const width = 760;
  const height = 276;
  const padTop = 20;
  const padRight = 24;
  const padBottom = 38;
  const padLeft = 68;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const rawMax = buckets.reduce((max, b) => Math.max(max, b.revenue), 0);
  const niceMax = computeNiceMax(rawMax);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(niceMax * ratio));

  const visibleXLabels = React.useMemo(
    () => computeVisibleXLabelIndices(buckets.length, padLeft, innerW),
    [buckets.length, padLeft, innerW]
  );

  const slotW = innerW / Math.max(buckets.length, 1);

  const points = buckets.map((bucket, idx) => {
    const cx = padLeft + idx * slotW + slotW / 2;
    const cy = padTop + innerH - (bucket.revenue / niceMax) * innerH;
    const barW = Math.max(5, Math.min(34, slotW * 0.6));
    const barX = cx - barW / 2;
    const barH = Math.max(0, (bucket.revenue / niceMax) * innerH);
    return { bucket, idx, cx, cy, barX, barW, barH };
  });

  const polylinePoints = points.map((p) => `${p.cx},${p.cy}`).join(" ");

  function resetInteraction() {
    setHoveredIndex(null);
    setSelectedIndex(null);
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-4 border-b border-border-subtle pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <CardTitle className="font-display">Revenue Overview</CardTitle>
          <div className="mt-1 flex flex-wrap items-baseline gap-2.5 text-sm">
            <span className="font-display text-2xl font-semibold tracking-[-0.025em] tabular-nums text-ink-primary">
              {formatCurrency(periodRevenue, currency)}
            </span>
            <span className="text-xs tabular-nums text-ink-secondary">
              across {periodOrders} revenue-eligible {periodOrders === 1 ? "order" : "orders"}
            </span>
          </div>
          {windowCapped ? (
            <p className="mt-1 text-[11.5px] text-ink-secondary">
              Chart displays the most recent {MAX_TIMELINE_SLOTS}{" "}
              {activeGranularityMeta.unitPlural}; period total includes all {periodOrders} orders in
              range.
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Granularity Toggle */}
          <div
            role="group"
            aria-label="Chart granularity"
            className="inline-flex rounded-lg border border-border-subtle bg-bg-secondary/90 p-0.5 shadow-subtle"
          >
            {GRANULARITY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={granularity === opt.value}
                onClick={() => {
                  setGranularity(opt.value);
                  resetInteraction();
                }}
                className={cn(
                  "rounded-sm px-2.5 py-1 text-xs font-medium transition-colors",
                  granularity === opt.value
                    ? "bg-bg-primary text-ink-primary shadow-subtle"
                    : "text-ink-secondary hover:text-ink-primary"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Date Range Preset */}
          <div
            role="group"
            aria-label="Date range"
            className="inline-flex rounded-md border border-border-subtle bg-bg-secondary p-0.5"
          >
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={range === opt.value}
                onClick={() => {
                  setRange(opt.value);
                  resetInteraction();
                }}
                className={cn(
                  "rounded-sm px-2 py-1 text-xs font-medium transition-colors",
                  range === opt.value
                    ? "bg-bg-primary text-ink-primary shadow-subtle"
                    : "text-ink-secondary hover:text-ink-primary"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Chart Style Switcher */}
          <div
            role="group"
            aria-label="Chart style"
            className="inline-flex rounded-md border border-border-subtle bg-bg-secondary p-0.5"
          >
            <button
              type="button"
              onClick={() => setChartStyle("bar")}
              aria-label="Bar chart"
              aria-pressed={chartStyle === "bar"}
              className={cn(
                "inline-flex h-7 w-7 items-center justify-center rounded-sm transition-colors",
                chartStyle === "bar"
                  ? "bg-bg-primary text-accent shadow-subtle"
                  : "text-ink-secondary hover:text-ink-primary"
              )}
            >
              <BarChart3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setChartStyle("line")}
              aria-label="Line chart"
              aria-pressed={chartStyle === "line"}
              className={cn(
                "inline-flex h-7 w-7 items-center justify-center rounded-sm transition-colors",
                chartStyle === "line"
                  ? "bg-bg-primary text-accent shadow-subtle"
                  : "text-ink-secondary hover:text-ink-primary"
              )}
            >
              <LineChartIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-5">
        {buckets.length === 0 ? (
          <EmptyState
            compact
            icon={<TrendingUp className="h-5 w-5" />}
            title="No revenue recorded for this period"
            description="Paid online orders and delivered Cash on Delivery orders will automatically populate this revenue chart. Cancelled orders are excluded."
            className="border-0 py-10"
          />
        ) : (
          <div className="space-y-3">
            {/* Dedicated Inspector Strip (Accessible on Touch, Mobile & Keyboard without overlapping bars) */}
            <div className="flex min-h-[40px] flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-gradient-to-r from-bg-secondary/85 via-white to-accent-soft/45 px-4 py-2 text-xs shadow-subtle">
              {activeBucket ? (
                <>
                  <span className="font-medium text-ink-secondary">{activeBucket.fullLabel}</span>
                  <div className="flex items-center gap-3 tabular-nums">
                    <span className="font-semibold text-ink-primary">
                      {formatCurrency(activeBucket.revenue, currency)}
                    </span>
                    <span className="text-ink-secondary">
                      {activeBucket.orderCount}{" "}
                      {activeBucket.orderCount === 1 ? "order" : "orders"}
                    </span>
                  </div>
                </>
              ) : (
                <span className="text-ink-secondary">
                  Hover, tap, or focus any {activeGranularityMeta.label.toLowerCase()} point to
                  inspect revenue details.
                </span>
              )}
            </div>

            {/* Responsive Horizontal Scroll Wrapper for Small Phones */}
            <div className="spread-scrollbar overflow-x-auto pb-1">
              <div className="min-w-[540px]">
                <svg
                  viewBox={`0 0 ${width} ${height}`}
                  role="img"
                  aria-label="Realized store revenue chart"
                  className="h-[268px] w-full overflow-visible select-none"
                  onMouseLeave={() => setHoveredIndex(null)}
                >
                  {/* Horizontal Gridlines & Y-Axis Labels */}
                  {yTicks.map((tick, tickIdx) => {
                    const y = padTop + innerH - (tick / niceMax) * innerH;
                    return (
                      <g key={`${tick}-${tickIdx}`}>
                        <line
                          x1={padLeft}
                          x2={width - padRight}
                          y1={y}
                          y2={y}
                          stroke="#E5E7EB"
                          strokeWidth="1"
                          strokeDasharray={tick === 0 ? undefined : "3 3"}
                        />
                        <text
                          x={padLeft - 10}
                          y={y + 4}
                          textAnchor="end"
                          fill="#525866"
                          fontSize="11"
                          className="tabular-nums"
                        >
                          {formatCompactAxis(tick, currency)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Line Chart Path */}
                  {chartStyle === "line" && points.length > 0 ? (
                    <polyline
                      fill="none"
                      stroke="#1D4ED8"
                      strokeWidth="2.25"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={polylinePoints}
                    />
                  ) : null}

                  {/* Bars / Data Points + Touch/Keyboard/Mouse Hit Zones */}
                  {points.map((pt) => {
                    const isActive = activeIndex === pt.idx;
                    const hitX = padLeft + pt.idx * slotW;
                    const showLabel = visibleXLabels.has(pt.idx);
                    const ariaSummary = `${pt.bucket.fullLabel}: ${formatCurrency(
                      pt.bucket.revenue,
                      currency
                    )}, ${pt.bucket.orderCount} ${pt.bucket.orderCount === 1 ? "order" : "orders"}`;

                    return (
                      <g
                        key={pt.bucket.key}
                        role="button"
                        tabIndex={0}
                        aria-label={ariaSummary}
                        aria-pressed={selectedIndex === pt.idx}
                        onMouseEnter={() => setHoveredIndex(pt.idx)}
                        onFocus={() => setSelectedIndex(pt.idx)}
                        onClick={() =>
                          setSelectedIndex((prev) => (prev === pt.idx ? null : pt.idx))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedIndex((prev) => (prev === pt.idx ? null : pt.idx));
                          } else if (e.key === "Escape") {
                            resetInteraction();
                          }
                        }}
                        className="cursor-pointer focus:outline-none"
                      >
                        {/* Transparent interactive hit column */}
                        <rect
                          x={hitX}
                          y={padTop}
                          width={slotW}
                          height={innerH}
                          fill={isActive ? "#EDF1FC" : "transparent"}
                          fillOpacity={isActive ? 0.65 : 0}
                        />

                        {chartStyle === "bar" ? (
                          <rect
                            x={pt.barX}
                            y={pt.cy}
                            width={pt.barW}
                            height={Math.max(pt.bucket.revenue > 0 ? 3 : 0, pt.barH)}
                            rx="4"
                            fill={isActive ? "#111318" : "#1D4ED8"}
                          />
                        ) : (
                          <circle
                            cx={pt.cx}
                            cy={pt.cy}
                            r={isActive ? 5.5 : 3.5}
                            fill="#FFFFFF"
                            stroke={isActive ? "#111318" : "#1D4ED8"}
                            strokeWidth={isActive ? 2.5 : 2}
                          />
                        )}

                        {/* Collision-Guarded X-Axis Tick Label */}
                        {showLabel ? (
                          <text
                            x={pt.cx}
                            y={height - 10}
                            textAnchor="middle"
                            fill={isActive ? "#0F1115" : "#525866"}
                            fontSize="11"
                            fontWeight={isActive ? "600" : "400"}
                          >
                            {pt.bucket.label}
                          </text>
                        ) : null}
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
