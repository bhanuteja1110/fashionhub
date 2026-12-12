"use client";

import * as React from "react";
import { Pause, Play, Sparkles } from "lucide-react";
import { cn } from "@spread/ui";

const CRACKER_BURST_EVENT = "ffh:cracker-burst";
const STORAGE_KEY = "ffh_crackers_enabled_v1";

export interface CrackerBurstDetail {
  /** Viewport X coordinate (0..innerWidth). Omit for randomized scenic launch. */
  x?: number;
  /** Target apex Y coordinate (0..innerHeight). Omit for upper-sky apex. */
  y?: number;
  /** Launch immediately as an instant radial burst instead of a rising rocket. */
  instant?: boolean;
  /** Optional burst/rocket count (1..3). */
  count?: number;
}

/**
 * Trigger a festive cracker rocket or instant burst anywhere on pages hosting <CrackerFireworksOverlay />.
 */
export function dispatchCrackerBurst(detail: CrackerBurstDetail = {}) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<CrackerBurstDetail>(CRACKER_BURST_EVENT, { detail }));
}

interface TrailPoint {
  x: number;
  y: number;
}

interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  palette: readonly string[];
  trail: TrailPoint[];
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  alpha: number;
  decay: number;
  gravity: number;
  drag: number;
  trail: TrailPoint[];
  twinkle: boolean;
  star: boolean;
}

interface ShockRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
}

/**
 * High-contrast festive colorways engineered specifically for pure white & ice-blue backgrounds.
 * Blends vibrant royal blue, sapphire, cerulean, deep indigo, and celebratory festive amber/orange cracker sparks.
 */
const LIGHT_THEME_PALETTES: readonly (readonly string[])[] = [
  ["#1D4ED8", "#2563EB", "#D97706", "#F59E0B", "#EA580C"],
  ["#1E3A8A", "#1D4ED8", "#0284C7", "#F59E0B", "#D97706"],
  ["#EA580C", "#D97706", "#F59E0B", "#1D4ED8", "#2563EB"],
  ["#0369A1", "#1D4ED8", "#3B82F6", "#D97706", "#EA580C"],
];

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pickScenicLaunchX(width: number): number {
  const roll = Math.random();
  if (roll < 0.42) {
    return randomBetween(width * 0.08, width * 0.30);
  }
  if (roll < 0.84) {
    return randomBetween(width * 0.70, width * 0.92);
  }
  return randomBetween(width * 0.35, width * 0.65);
}

export interface CrackerFireworksOverlayProps {
  storeName?: string;
}

export function CrackerFireworksOverlay({
  storeName = "FAMOUS FASHION HUB",
}: CrackerFireworksOverlayProps) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const sealRef = React.useRef<HTMLButtonElement | null>(null);
  const [crackersOn, setCrackersOn] = React.useState(true);
  const enabledRef = React.useRef<boolean>(true);
  const controlsRef = React.useRef<{
    triggerManualSalvo: (detail?: CrackerBurstDetail) => void;
    setAmbientEnabled: (next: boolean) => void;
  } | null>(null);

  const ringText = React.useMemo(() => {
    const clean = storeName.trim().toUpperCase().slice(0, 22);
    return `${clean} • CURATED EDITION • `;
  }, [storeName]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let initialEnabled = true;
    try {
      const saved = window.sessionStorage.getItem(STORAGE_KEY);
      if (saved === "false") initialEnabled = false;
    } catch {
      // Ignore storage restrictions
    }
    enabledRef.current = initialEnabled;
    setCrackersOn(initialEnabled);

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const rockets: Rocket[] = [];
    const sparks: Spark[] = [];
    const rings: ShockRing[] = [];

    let width = window.innerWidth;
    let height = window.innerHeight;
    let rafId: number | null = null;
    let nextLaunchTimeout: number | null = null;
    let isDisposed = false;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    const explodeAt = (x: number, y: number, palette: readonly string[]) => {
      const isCompact = width < 640;
      const outerCount = isCompact ? 24 : 34;
      const innerCount = isCompact ? 10 : 14;

      if (sparks.length > 320) {
        sparks.splice(0, sparks.length - 220);
      }

      // Crisp concentric shockwave rings
      rings.push({
        x,
        y,
        radius: 4,
        maxRadius: isCompact ? 56 : 82,
        color: palette[0] ?? "#1D4ED8",
        alpha: 0.55,
      });
      rings.push({
        x,
        y,
        radius: 2,
        maxRadius: isCompact ? 34 : 50,
        color: "#F59E0B",
        alpha: 0.5,
      });

      // Outer wide cracker burst with bold tapered comet streaks
      for (let i = 0; i < outerCount; i++) {
        const baseAngle = (Math.PI * 2 * i) / outerCount;
        const angle = baseAngle + randomBetween(-0.08, 0.08);
        const speed = randomBetween(isCompact ? 3.0 : 4.2, isCompact ? 6.2 : 8.4);
        const color = palette[i % palette.length] ?? "#1D4ED8";

        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color,
          size: randomBetween(isCompact ? 2.4 : 2.8, isCompact ? 3.4 : 4.2),
          alpha: 1,
          decay: randomBetween(0.011, 0.017),
          gravity: 0.055,
          drag: 0.962,
          trail: [{ x, y }],
          twinkle: i % 3 === 0,
          star: i % 4 === 0,
        });
      }

      // Inner bright core sparkle ring
      for (let i = 0; i < innerCount; i++) {
        const angle = (Math.PI * 2 * i) / innerCount + randomBetween(-0.14, 0.14);
        const speed = randomBetween(1.4, isCompact ? 2.8 : 3.8);
        const color = i % 2 === 0 ? "#EA580C" : "#1D4ED8";

        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color,
          size: randomBetween(2.0, 3.0),
          alpha: 1,
          decay: randomBetween(0.016, 0.024),
          gravity: 0.04,
          drag: 0.955,
          trail: [{ x, y }],
          twinkle: true,
          star: i % 2 === 0,
        });
      }
    };

    const launchRocket = (customX?: number, customTargetY?: number) => {
      if (rockets.length >= 5) return;
      const palette =
        LIGHT_THEME_PALETTES[Math.floor(Math.random() * LIGHT_THEME_PALETTES.length)] ??
        LIGHT_THEME_PALETTES[0]!;
      const startX =
        typeof customX === "number"
          ? Math.max(48, Math.min(width - 48, customX))
          : pickScenicLaunchX(width);
      const targetY =
        typeof customTargetY === "number"
          ? Math.max(75, Math.min(height * 0.58, customTargetY))
          : randomBetween(height * 0.14, height * 0.40);

      const startY = height - 6;
      const travelDistance = Math.max(200, startY - targetY);
      const speed = Math.min(15.5, Math.max(10.5, travelDistance / 36));

      rockets.push({
        x: startX,
        y: startY,
        vx: randomBetween(-0.6, 0.6),
        vy: -speed,
        targetY,
        palette,
        trail: [{ x: startX, y: startY }],
      });
    };

    const drawStarGlint = (x: number, y: number, r: number, color: string, alpha: number) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x - r * 2.2, y);
      ctx.lineTo(x + r * 2.2, y);
      ctx.moveTo(x, y - r * 2.2);
      ctx.lineTo(x, y + r * 2.2);
      ctx.stroke();
      ctx.restore();
    };

    const startLoop = () => {
      if (rafId !== null || isDisposed) return;

      const tick = () => {
        if (isDisposed) return;
        ctx.clearRect(0, 0, width, height);

        // Update & draw ascending cracker rockets
        for (let i = rockets.length - 1; i >= 0; i--) {
          const r = rockets[i]!;
          r.x += r.vx;
          r.y += r.vy;
          r.vy *= 0.985;

          r.trail.push({ x: r.x, y: r.y });
          if (r.trail.length > 16) {
            r.trail.shift();
          }

          // Crackling tail embers
          if (Math.random() < 0.65 && sparks.length < 300) {
            sparks.push({
              x: r.x + randomBetween(-2, 2),
              y: r.y + 6,
              vx: randomBetween(-0.8, 0.8),
              vy: randomBetween(0.6, 1.8),
              color: Math.random() < 0.55 ? "#F59E0B" : "#1D4ED8",
              size: randomBetween(1.4, 2.2),
              alpha: 0.85,
              decay: 0.045,
              gravity: 0.035,
              drag: 0.94,
              trail: [{ x: r.x, y: r.y + 6 }],
              twinkle: false,
              star: false,
            });
          }

          // Tapered vivid rocket tail
          for (let t = 1; t < r.trail.length; t++) {
            const p0 = r.trail[t - 1]!;
            const p1 = r.trail[t]!;
            const ratio = t / r.trail.length;
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.lineCap = "round";
            ctx.lineWidth = Math.max(1.4, ratio * 5.0);
            ctx.strokeStyle =
              ratio > 0.68
                ? `rgba(234, 88, 12, ${ratio * 0.95})`
                : ratio > 0.35
                  ? `rgba(245, 158, 11, ${ratio * 0.88})`
                  : `rgba(29, 78, 216, ${ratio * 0.78})`;
            ctx.stroke();
          }

          // Vivid glowing rocket nose
          ctx.save();
          ctx.beginPath();
          ctx.arc(r.x, r.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = "#1D4ED8";
          ctx.shadowColor = "rgba(245, 158, 11, 0.95)";
          ctx.shadowBlur = 14;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(r.x, r.y, 2.2, 0, Math.PI * 2);
          ctx.fillStyle = "#FFFFFF";
          ctx.fill();
          ctx.restore();

          if (r.y <= r.targetY || r.vy >= -2.4) {
            explodeAt(r.x, r.y, r.palette);
            rockets.splice(i, 1);
          }
        }

        // Update & draw shockwave rings
        for (let i = rings.length - 1; i >= 0; i--) {
          const ring = rings[i]!;
          ring.radius += (ring.maxRadius - ring.radius) * 0.16;
          ring.alpha -= 0.022;

          if (ring.alpha <= 0.01) {
            rings.splice(i, 1);
            continue;
          }

          ctx.save();
          ctx.globalAlpha = ring.alpha;
          ctx.beginPath();
          ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
          ctx.strokeStyle = ring.color;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        }

        // Update & draw radial cracker sparks
        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i]!;
          s.vx *= s.drag;
          s.vy = s.vy * s.drag + s.gravity;
          s.x += s.vx;
          s.y += s.vy;
          s.alpha -= s.decay;

          if (s.alpha <= 0.02) {
            sparks.splice(i, 1);
            continue;
          }

          s.trail.push({ x: s.x, y: s.y });
          if (s.trail.length > 9) {
            s.trail.shift();
          }

          const twinkleFactor =
            s.twinkle && s.alpha < 0.45
              ? Math.sin(performance.now() * 0.045 + i) > 0
                ? 1
                : 0.45
              : 1;
          const drawAlpha = Math.max(0, Math.min(1, s.alpha * twinkleFactor));

          // Crisp tapered comet streak
          if (s.trail.length >= 2) {
            ctx.save();
            ctx.lineCap = "round";
            for (let t = 1; t < s.trail.length; t++) {
              const p0 = s.trail[t - 1]!;
              const p1 = s.trail[t]!;
              const ratio = t / s.trail.length;
              ctx.globalAlpha = drawAlpha * ratio * 0.92;
              ctx.strokeStyle = s.color;
              ctx.lineWidth = Math.max(1.2, s.size * ratio * 0.95);
              ctx.beginPath();
              ctx.moveTo(p0.x, p0.y);
              ctx.lineTo(p1.x, p1.y);
              ctx.stroke();
            }
            ctx.restore();
          }

          // Bright spark bead
          ctx.save();
          ctx.globalAlpha = drawAlpha;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size * 0.78, 0, Math.PI * 2);
          ctx.fillStyle = s.color;
          ctx.fill();
          ctx.restore();

          if (s.star && s.alpha > 0.35) {
            drawStarGlint(s.x, s.y, s.size, s.color, drawAlpha * 0.9);
          }
        }

        if (rockets.length > 0 || sparks.length > 0 || rings.length > 0) {
          rafId = window.requestAnimationFrame(tick);
        } else {
          rafId = null;
        }
      };

      rafId = window.requestAnimationFrame(tick);
    };

    const scheduleAmbientLaunch = (delayMs?: number) => {
      if (nextLaunchTimeout !== null) {
        window.clearTimeout(nextLaunchTimeout);
        nextLaunchTimeout = null;
      }
      if (!enabledRef.current || isDisposed) return;

      const minDelay = reducedMotion ? 3200 : 1650;
      const maxDelay = reducedMotion ? 4800 : 2550;
      const wait = delayMs ?? randomBetween(minDelay, maxDelay);
      nextLaunchTimeout = window.setTimeout(() => {
        if (isDisposed || !enabledRef.current) return;
        if (!document.hidden) {
          launchRocket();
          startLoop();
        }
        scheduleAmbientLaunch();
      }, wait);
    };

    const triggerManualSalvo = (detail: CrackerBurstDetail = {}) => {
      const count = Math.min(3, Math.max(1, detail.count ?? 1));
      for (let i = 0; i < count; i++) {
        const offsetX =
          typeof detail.x === "number"
            ? detail.x + (i === 0 ? 0 : randomBetween(-90, 90))
            : undefined;
        const offsetY =
          typeof detail.y === "number"
            ? detail.y + (i === 0 ? 0 : randomBetween(-45, 45))
            : undefined;

        if (detail.instant && typeof offsetX === "number" && typeof offsetY === "number") {
          const palette =
            LIGHT_THEME_PALETTES[Math.floor(Math.random() * LIGHT_THEME_PALETTES.length)] ??
            LIGHT_THEME_PALETTES[0]!;
          explodeAt(offsetX, offsetY, palette);
        } else {
          launchRocket(offsetX, offsetY);
        }
      }
      startLoop();
    };

    const setAmbientEnabled = (next: boolean) => {
      enabledRef.current = next;
      setCrackersOn(next);
      try {
        window.sessionStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // Ignore
      }

      if (next) {
        launchRocket(width * 0.80, height * 0.24);
        startLoop();
        scheduleAmbientLaunch(1900);
      } else if (nextLaunchTimeout !== null) {
        window.clearTimeout(nextLaunchTimeout);
        nextLaunchTimeout = null;
      }
    };

    controlsRef.current = { triggerManualSalvo, setAmbientEnabled };

    // Immediate festive opening salvo on homepage load
    const introTimers: number[] = [];
    if (enabledRef.current) {
      introTimers.push(
        window.setTimeout(() => {
          if (isDisposed || !enabledRef.current || document.hidden) return;
          launchRocket(width * 0.83, height * 0.22);
          startLoop();
        }, 160)
      );
      introTimers.push(
        window.setTimeout(() => {
          if (isDisposed || !enabledRef.current || document.hidden) return;
          launchRocket(width * 0.16, height * 0.26);
          startLoop();
        }, 720)
      );
      scheduleAmbientLaunch(2100);
    }

    const handleBurstEvent = (event: Event) => {
      const detail = (event as CustomEvent<CrackerBurstDetail>).detail ?? {};
      triggerManualSalvo(detail);
    };

    const handleVisibility = () => {
      if (!document.hidden && enabledRef.current) {
        scheduleAmbientLaunch(1200);
      }
    };

    window.addEventListener("resize", resize);
    window.addEventListener(CRACKER_BURST_EVENT, handleBurstEvent);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      isDisposed = true;
      controlsRef.current = null;
      for (const t of introTimers) window.clearTimeout(t);
      if (nextLaunchTimeout !== null) window.clearTimeout(nextLaunchTimeout);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener(CRACKER_BURST_EVENT, handleBurstEvent);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  const handleCelebrate = () => {
    const w = typeof window !== "undefined" ? window.innerWidth : 1200;
    const h = typeof window !== "undefined" ? window.innerHeight : 800;
    // Instant scenic cracker burst in upper-right + rising celebratory rocket on left
    controlsRef.current?.triggerManualSalvo({
      x: w * 0.78,
      y: h * 0.24,
      instant: true,
      count: 1,
    });
    controlsRef.current?.triggerManualSalvo({
      x: w * 0.22,
      y: h * 0.28,
      instant: false,
      count: 1,
    });
  };

  const handleToggleAmbient = () => {
    controlsRef.current?.setAmbientEnabled(!crackersOn);
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        id="ffh-cracker-fireworks"
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[55] h-full w-full overflow-hidden opacity-95"
      />

      {/* Rotating Editorial Brand Medallion + Synchronized Sparks Toggle */}
      <div className="fixed bottom-4 right-4 z-40 hidden flex-col items-center gap-1.5 md:flex">
        <button
          ref={sealRef}
          type="button"
          onClick={handleCelebrate}
          title="Launch festive crackers"
          aria-label="Launch festive cracker burst"
          className="group relative flex h-[70px] w-[70px] items-center justify-center rounded-full border border-accent/25 bg-white/95 shadow-elevated backdrop-blur-md transition-transform duration-200 hover:scale-105 hover:border-accent active:scale-95"
        >
          <svg
            viewBox="0 0 100 100"
            className="ffh-spin-slow absolute inset-0 h-full w-full p-1"
            aria-hidden="true"
          >
            <defs>
              <path
                id="ffh-seal-circle-path"
                d="M 50,50 m -36,0 a 36,36 0 1,1 72,0 a 36,36 0 1,1 -72,0"
              />
            </defs>
            <text
              fill="#1D4ED8"
              fontSize="7.4"
              fontWeight="700"
              letterSpacing="1.6"
              style={{ fontFamily: "var(--font-mono), monospace" }}
            >
              <textPath href="#ffh-seal-circle-path" startOffset="0%">
                {ringText}
              </textPath>
            </text>
          </svg>

          <span
            className="relative inline-flex h-9 w-9 items-center justify-center rounded-full bg-accent text-white shadow-subtle transition-transform duration-300 group-hover:rotate-12 group-hover:bg-accent-hover"
            aria-hidden="true"
          >
            <Sparkles className="h-4 w-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={handleToggleAmbient}
          aria-pressed={crackersOn}
          aria-label={crackersOn ? "Pause ambient fireworks" : "Play ambient fireworks"}
          className={cn(
            "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] shadow-subtle backdrop-blur-md transition-colors",
            crackersOn
              ? "border-accent/25 bg-white/95 text-accent hover:border-accent hover:bg-accent-soft"
              : "border-border-subtle bg-white/90 text-ink-muted hover:border-border-strong hover:text-ink-primary"
          )}
        >
          {crackersOn ? (
            <>
              <Pause className="h-2.5 w-2.5" aria-hidden="true" />
              <span>Sparks</span>
            </>
          ) : (
            <>
              <Play className="h-2.5 w-2.5" aria-hidden="true" />
              <span>Sparks</span>
            </>
          )}
        </button>
      </div>
    </>
  );
}
