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

const GRANULARITY_OPTIONS: { value: ChartGranularity; label: string }[] = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];

const RANGE_OPTIONS: { value: DateRangePreset; label: string }[] = [
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "90d", label: "90D" },
  { value: "12m", label: "12M" },
  { value: "all", label: "All" },
];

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
    const short = new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit" }).format(date);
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

function buildBuckets(
  orders: RevenueOrderPoint[],
  granularity: ChartGranularity,
  range: DateRangePreset
): RevenueBucket[] {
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
    return [];
  }

  // Group revenue into buckets
  const bucketMap = new Map<string, RevenueBucket>();

  let earliest = rangeStart ? new Date(rangeStart) : new Date(eligible[0]!.created_at);
  for (const order of eligible) {
    const d = new Date(order.created_at);
    if (!rangeStart && d < earliest) {
      earliest = d;
    }

    const bucketDate =
      granularity === "daily"
        ? startOfDay(d)
        : granularity === "weekly"
          ? startOfWeek(d)
          : granularity === "monthly"
            ? startOfMonth(d)
            : startOfYear(d);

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

  // Fill continuous timeline slots between start and now (capped at reasonable slot count)
  const cursor =
    granularity === "daily"
      ? startOfDay(earliest)
      : granularity === "weekly"
        ? startOfWeek(earliest)
        : granularity === "monthly"
          ? startOfMonth(earliest)
          : startOfYear(earliest);

  const end =
    granularity === "daily"
      ? startOfDay(now)
      : granularity === "weekly"
        ? startOfWeek(now)
        : granularity === "monthly"
          ? startOfMonth(now)
          : startOfYear(now);

  const slots: RevenueBucket[] = [];
  const safetyLimit = 120;
  let count = 0;

  while (cursor <= end && count < safetyLimit) {
    const key = formatBucketKey(cursor, granularity);
    const existing = bucketMap.get(key);
    if (existing) {
      slots.push(existing);
    } else {
      const { label, fullLabel } = formatBucketLabels(cursor, granularity);
      slots.push({ key, label, fullLabel, revenue: 0, orderCount: 0 });
    }

    if (granularity === "daily") cursor.setDate(cursor.getDate() + 1);
    else if (granularity === "weekly") cursor.setDate(cursor.getDate() + 7);
    else if (granularity === "monthly") cursor.setMonth(cursor.getMonth() + 1);
    else cursor.setFullYear(cursor.getFullYear() + 1);
    count += 1;
  }

  // Ensure any bucket beyond safetyLimit is not dropped
  if (slots.length === 0) {
    return Array.from(bucketMap.values()).sort((a, b) => (a.key < b.key ? -1 : 1));
  }

  return slots;
}

function formatCompactAxis(value: number, currency: string): string {
  const sym = currency.toUpperCase() === "INR" ? "₹" : "$";
  if (value >= 100000) return `${sym}${(value / 100000).toFixed(1)}L`;
  if (value >= 1000) return `${sym}${(value / 1000).toFixed(1)}k`;
  return `${sym}${Math.round(value)}`;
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

  const buckets = React.useMemo(
    () => buildBuckets(orders, granularity, range),
    [orders, granularity, range]
  );

  const periodRevenue = React.useMemo(
    () => addMoney(...buckets.map((b) => b.revenue)),
    [buckets]
  );

  const periodOrders = React.useMemo(
    () => buckets.reduce((sum, b) => sum + b.orderCount, 0),
    [buckets]
  );

  // SVG coordinate constants
  const width = 760;
  const height = 270;
  const padTop = 20;
  const padRight = 20;
  const padBottom = 36;
  const padLeft = 64;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const rawMax = buckets.reduce((max, b) => Math.max(max, b.revenue), 0);
  const niceMax = rawMax > 0 ? Math.ceil((rawMax * 1.15) / 100) * 100 : 100;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(niceMax * ratio));

  const xLabelStep = buckets.length > 14 ? Math.ceil(buckets.length / 8) : buckets.length > 8 ? 2 : 1;
  const hoveredBucket = hoveredIndex !== null ? buckets[hoveredIndex] ?? null : null;

  const points = buckets.map((bucket, idx) => {
    const slotW = innerW / Math.max(buckets.length, 1);
    const cx = padLeft + idx * slotW + slotW / 2;
    const cy = padTop + innerH - (bucket.revenue / niceMax) * innerH;
    const barW = Math.max(6, Math.min(36, slotW * 0.62));
    const barX = cx - barW / 2;
    const barH = Math.max(0, (bucket.revenue / niceMax) * innerH);
    return { bucket, idx, cx, cy, barX, barW, barH };
  });

  const polylinePoints = points.map((p) => `${p.cx},${p.cy}`).join(" ");

  return (
    <Card>
      <CardHeader className="flex flex-col gap-4 border-b border-border-subtle pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <CardTitle>Revenue Overview</CardTitle>
          <div className="mt-1 flex flex-wrap items-baseline gap-2.5 text-sm">
            <span className="text-xl font-semibold tabular-nums text-ink-primary">
              {formatCurrency(periodRevenue, currency)}
            </span>
            <span className="text-xs tabular-nums text-ink-secondary">
              across {periodOrders} revenue-eligible {periodOrders === 1 ? "order" : "orders"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Granularity Toggle */}
          <div
            role="group"
            aria-label="Chart granularity"
            className="inline-flex rounded-md border border-border-subtle bg-bg-secondary p-0.5"
          >
            {GRANULARITY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setGranularity(opt.value);
                  setHoveredIndex(null);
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
                onClick={() => {
                  setRange(opt.value);
                  setHoveredIndex(null);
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
          <div className="relative">
            {/* Floating Hover Tooltip */}
            {hoveredBucket && hoveredIndex !== null ? (
              <div className="pointer-events-none absolute right-2 top-0 z-10 rounded-md border border-border-subtle bg-bg-primary px-3 py-2 shadow-card">
                <p className="text-[11px] font-medium text-ink-secondary">
                  {hoveredBucket.fullLabel}
                </p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums text-ink-primary">
                  {formatCurrency(hoveredBucket.revenue, currency)}
                </p>
                <p className="text-[11px] tabular-nums text-ink-secondary">
                  {hoveredBucket.orderCount} {hoveredBucket.orderCount === 1 ? "order" : "orders"}
                </p>
              </div>
            ) : null}

            <svg
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label="Realized store revenue chart"
              className="h-[260px] w-full overflow-visible"
              onMouseLeave={() => setHoveredIndex(null)}
            >
              {/* Horizontal Gridlines & Y-Axis Labels */}
              {yTicks.map((tick) => {
                const y = padTop + innerH - (tick / niceMax) * innerH;
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      x2={width - padRight}
                      y1={y}
                      y2={y}
                      stroke="#E7E9EE"
                      strokeWidth="1"
                      strokeDasharray={tick === 0 ? undefined : "3 3"}
                    />
                    <text
                      x={padLeft - 10}
                      y={y + 4}
                      textAnchor="end"
                      fill="#747985"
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
                  stroke="#2563EB"
                  strokeWidth="2.25"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={polylinePoints}
                />
              ) : null}

              {/* Bars / Data Points + Hover Hit Zones */}
              {points.map((pt) => {
                const isHovered = hoveredIndex === pt.idx;
                const slotW = innerW / Math.max(buckets.length, 1);
                const hitX = padLeft + pt.idx * slotW;

                return (
                  <g
                    key={pt.bucket.key}
                    onMouseEnter={() => setHoveredIndex(pt.idx)}
                    className="cursor-pointer"
                  >
                    {/* Transparent interactive hit column */}
                    <rect
                      x={hitX}
                      y={padTop}
                      width={slotW}
                      height={innerH}
                      fill={isHovered ? "#EFF6FF" : "transparent"}
                      fillOpacity={isHovered ? 0.55 : 0}
                    />

                    {chartStyle === "bar" ? (
                      <rect
                        x={pt.barX}
                        y={pt.cy}
                        width={pt.barW}
                        height={Math.max(pt.bucket.revenue > 0 ? 3 : 0, pt.barH)}
                        rx="4"
                        fill={isHovered ? "#1D4ED8" : "#2563EB"}
                      />
                    ) : (
                      <circle
                        cx={pt.cx}
                        cy={pt.cy}
                        r={isHovered ? 5 : 3.5}
                        fill="#FFFFFF"
                        stroke="#2563EB"
                        strokeWidth={isHovered ? 2.5 : 2}
                      />
                    )}

                    {/* X-Axis Tick Label */}
                    {pt.idx % xLabelStep === 0 || pt.idx === points.length - 1 ? (
                      <text
                        x={pt.cx}
                        y={height - 10}
                        textAnchor="middle"
                        fill={isHovered ? "#111318" : "#747985"}
                        fontSize="11"
                        fontWeight={isHovered ? "600" : "400"}
                      >
                        {pt.bucket.label}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
