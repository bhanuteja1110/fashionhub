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
  phase: number;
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

function isLowPowerDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  if (nav.connection?.saveData) return true;
  if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 4) {
    return true;
  }
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory <= 4) {
    return true;
  }
  return false;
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
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = motionQuery.matches;
    const lowPower = isLowPowerDevice();

    let initialEnabled = !reducedMotion && !lowPower && window.innerWidth >= 768;
    try {
      const saved = window.sessionStorage.getItem(STORAGE_KEY);
      if (saved === "false") initialEnabled = false;
      else if (saved === "true" && !reducedMotion) initialEnabled = true;
    } catch {
      // Ignore storage restrictions
    }
    enabledRef.current = initialEnabled;
    setCrackersOn(initialEnabled);

    const rockets: Rocket[] = [];
    const sparks: Spark[] = [];
    const rings: ShockRing[] = [];

    let width = window.innerWidth;
    let height = window.innerHeight;
    let appliedWidth = 0;
    let appliedHeight = 0;
    let appliedDpr = 0;
    let rafId: number | null = null;
    let resizeRafId: number | null = null;
    let nextLaunchTimeout: number | null = null;
    let lastFrameTime = 0;
    let isDisposed = false;

    const getMaxDpr = (viewportWidth: number) => {
      if (lowPower || viewportWidth < 768) return 1.25;
      return 1.75;
    };

    const getMaxSparks = (viewportWidth: number) => {
      if (lowPower || viewportWidth < 640) return 140;
      return 240;
    };

    const applyCanvasSize = (force = false) => {
      const nextWidth = window.innerWidth;
      const nextHeight = window.innerHeight;
      const nextDpr = Math.min(window.devicePixelRatio || 1, getMaxDpr(nextWidth));

      // On mobile browsers, scrolling up/down toggles the address bar and fires
      // `resize` with identical width and a small height delta (~50-110px).
      // Ignoring minor height-only deltas prevents wiping active crackers and
      // reallocating the GPU canvas backing store mid-scroll.
      if (
        !force &&
        appliedWidth > 0 &&
        nextWidth === appliedWidth &&
        nextDpr === appliedDpr &&
        Math.abs(nextHeight - appliedHeight) < 130
      ) {
        height = nextHeight;
        return;
      }

      width = nextWidth;
      height = nextHeight;
      appliedWidth = nextWidth;
      appliedHeight = nextHeight;
      appliedDpr = nextDpr;

      const pixelWidth = Math.max(1, Math.floor(nextWidth * nextDpr));
      const pixelHeight = Math.max(1, Math.floor(nextHeight * nextDpr));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      canvas.style.width = `${nextWidth}px`;
      canvas.style.height = `${nextHeight}px`;
      ctx.setTransform(nextDpr, 0, 0, nextDpr, 0, 0);
    };

    const handleResize = () => {
      if (resizeRafId !== null) return;
      resizeRafId = window.requestAnimationFrame(() => {
        resizeRafId = null;
        if (!isDisposed) {
          applyCanvasSize(false);
        }
      });
    };

    applyCanvasSize(true);

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastFrameTime = 0;
    };

    const clearAmbientTimer = () => {
      if (nextLaunchTimeout !== null) {
        window.clearTimeout(nextLaunchTimeout);
        nextLaunchTimeout = null;
      }
    };

    const explodeAt = (x: number, y: number, palette: readonly string[]) => {
      const isCompact = width < 640 || lowPower;
      const outerCount = isCompact ? 18 : 28;
      const innerCount = isCompact ? 8 : 12;
      const maxSparks = getMaxSparks(width);

      if (sparks.length + outerCount + innerCount > maxSparks) {
        const trimCount = Math.min(
          sparks.length,
          sparks.length + outerCount + innerCount - maxSparks
        );
        if (trimCount > 0) {
          sparks.splice(0, trimCount);
        }
      }

      // Crisp concentric shockwave rings
      rings.push({
        x,
        y,
        radius: 4,
        maxRadius: isCompact ? 54 : 80,
        color: palette[0] ?? "#1D4ED8",
        alpha: 0.52,
      });
      rings.push({
        x,
        y,
        radius: 2,
        maxRadius: isCompact ? 32 : 48,
        color: "#F59E0B",
        alpha: 0.46,
      });

      // Outer wide cracker burst with tapered comet streaks
      for (let i = 0; i < outerCount; i++) {
        const baseAngle = (Math.PI * 2 * i) / outerCount;
        const angle = baseAngle + randomBetween(-0.08, 0.08);
        const speed = randomBetween(isCompact ? 3.0 : 4.2, isCompact ? 6.0 : 8.2);
        const color = palette[i % palette.length] ?? "#1D4ED8";

        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color,
          size: randomBetween(isCompact ? 2.3 : 2.7, isCompact ? 3.3 : 4.0),
          alpha: 0.96,
          decay: randomBetween(0.012, 0.018),
          gravity: 0.055,
          drag: 0.962,
          trail: [{ x, y }],
          twinkle: i % 3 === 0,
          star: i % 4 === 0,
          phase: i * 1.37,
        });
      }

      // Inner bright core sparkle ring
      for (let i = 0; i < innerCount; i++) {
        const angle = (Math.PI * 2 * i) / innerCount + randomBetween(-0.14, 0.14);
        const speed = randomBetween(1.4, isCompact ? 2.6 : 3.6);
        const color = i % 2 === 0 ? "#EA580C" : "#1D4ED8";

        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color,
          size: randomBetween(2.0, 2.9),
          alpha: 0.96,
          decay: randomBetween(0.017, 0.025),
          gravity: 0.04,
          drag: 0.955,
          trail: [{ x, y }],
          twinkle: true,
          star: i % 2 === 0,
          phase: i * 2.11,
        });
      }
    };

    const launchRocket = (customX?: number, customTargetY?: number) => {
      const maxRockets = lowPower || width < 640 ? 3 : 5;
      if (rockets.length >= maxRockets) return;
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

    const startLoop = () => {
      if (rafId !== null || isDisposed || document.hidden) return;
      lastFrameTime = 0;

      const tick = (timestamp: number) => {
        if (isDisposed || document.hidden) {
          stopLoop();
          return;
        }

        // Normalize physics to 60fps using clamped delta-time so motion stays
        // consistently smooth across 30Hz, 60Hz, 90Hz, and 120Hz displays.
        if (lastFrameTime === 0) {
          lastFrameTime = timestamp;
        }
        const dtMs = Math.min(50, Math.max(4, timestamp - lastFrameTime));
        lastFrameTime = timestamp;
        const step = dtMs / 16.6667;
        const maxSparks = getMaxSparks(width);

        ctx.clearRect(0, 0, appliedWidth, appliedHeight);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        // 1. Update & draw ascending cracker rockets
        const rocketDrag = Math.pow(0.985, step);
        for (let i = rockets.length - 1; i >= 0; i--) {
          const r = rockets[i]!;
          r.x += r.vx * step;
          r.y += r.vy * step;
          r.vy *= rocketDrag;

          r.trail.push({ x: r.x, y: r.y });
          if (r.trail.length > 12) {
            r.trail.shift();
          }

          // Crackling tail embers
          if (Math.random() < 0.5 * step && sparks.length < maxSparks) {
            sparks.push({
              x: r.x + randomBetween(-2, 2),
              y: r.y + 6,
              vx: randomBetween(-0.8, 0.8),
              vy: randomBetween(0.6, 1.8),
              color: Math.random() < 0.55 ? "#F59E0B" : "#1D4ED8",
              size: randomBetween(1.4, 2.2),
              alpha: 0.82,
              decay: 0.045,
              gravity: 0.035,
              drag: 0.94,
              trail: [{ x: r.x, y: r.y + 6 }],
              twinkle: false,
              star: false,
              phase: 0,
            });
          }

          // Tapered vivid rocket tail drawn in 3 batched polyline segments
          const trailLen = r.trail.length;
          if (trailLen >= 2) {
            const split1 = Math.max(1, Math.floor(trailLen * 0.4));
            const split2 = Math.max(split1 + 1, Math.floor(trailLen * 0.72));

            ctx.globalAlpha = 0.62;
            ctx.strokeStyle = "#1D4ED8";
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.moveTo(r.trail[0]!.x, r.trail[0]!.y);
            for (let t = 1; t <= Math.min(split1, trailLen - 1); t++) {
              ctx.lineTo(r.trail[t]!.x, r.trail[t]!.y);
            }
            ctx.stroke();

            if (split1 < trailLen - 1) {
              ctx.globalAlpha = 0.82;
              ctx.strokeStyle = "#F59E0B";
              ctx.lineWidth = 3.2;
              ctx.beginPath();
              ctx.moveTo(r.trail[split1]!.x, r.trail[split1]!.y);
              for (let t = split1 + 1; t <= Math.min(split2, trailLen - 1); t++) {
                ctx.lineTo(r.trail[t]!.x, r.trail[t]!.y);
              }
              ctx.stroke();
            }

            if (split2 < trailLen - 1) {
              ctx.globalAlpha = 0.94;
              ctx.strokeStyle = "#EA580C";
              ctx.lineWidth = 4.4;
              ctx.beginPath();
              ctx.moveTo(r.trail[split2]!.x, r.trail[split2]!.y);
              for (let t = split2 + 1; t < trailLen; t++) {
                ctx.lineTo(r.trail[t]!.x, r.trail[t]!.y);
              }
              ctx.stroke();
            }
          }

          // Vivid glowing rocket nose (concentric alpha halo — avoids expensive ctx.shadowBlur)
          ctx.globalAlpha = 0.28;
          ctx.fillStyle = "#F59E0B";
          ctx.beginPath();
          ctx.arc(r.x, r.y, 9.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.globalAlpha = 0.95;
          ctx.fillStyle = "#1D4ED8";
          ctx.beginPath();
          ctx.arc(r.x, r.y, 4.4, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = "#FFFFFF";
          ctx.beginPath();
          ctx.arc(r.x, r.y, 2.1, 0, Math.PI * 2);
          ctx.fill();

          if (r.y <= r.targetY || r.vy >= -2.4) {
            explodeAt(r.x, r.y, r.palette);
            rockets.splice(i, 1);
          }
        }

        // 2. Update & draw shockwave rings
        const ringEase = 1 - Math.pow(1 - 0.16, step);
        ctx.lineWidth = 2;
        for (let i = rings.length - 1; i >= 0; i--) {
          const ring = rings[i]!;
          ring.radius += (ring.maxRadius - ring.radius) * ringEase;
          ring.alpha -= 0.022 * step;

          if (ring.alpha <= 0.01) {
            rings.splice(i, 1);
            continue;
          }

          ctx.globalAlpha = ring.alpha;
          ctx.strokeStyle = ring.color;
          ctx.beginPath();
          ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
          ctx.stroke();
        }

        // 3. Update & draw radial cracker sparks (zero ctx.save/restore per spark)
        const twinkleClock = timestamp * 0.045;
        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i]!;
          const dragFactor = Math.pow(s.drag, step);
          s.vx *= dragFactor;
          s.vy = s.vy * dragFactor + s.gravity * step;
          s.x += s.vx * step;
          s.y += s.vy * step;
          s.alpha -= s.decay * step;

          if (s.alpha <= 0.02) {
            sparks.splice(i, 1);
            continue;
          }

          s.trail.push({ x: s.x, y: s.y });
          if (s.trail.length > 7) {
            s.trail.shift();
          }

          const twinkleFactor =
            s.twinkle && s.alpha < 0.45
              ? Math.sin(twinkleClock + s.phase) > 0
                ? 1
                : 0.45
              : 1;
          const drawAlpha = Math.max(0, Math.min(1, s.alpha * twinkleFactor));

          // 2-stage tapered comet streak (cuts per-spark stroke calls by ~75%)
          const tLen = s.trail.length;
          if (tLen >= 2) {
            const mid = Math.floor(tLen / 2);
            ctx.strokeStyle = s.color;

            if (mid > 0) {
              ctx.globalAlpha = drawAlpha * 0.42;
              ctx.lineWidth = Math.max(1.1, s.size * 0.48);
              ctx.beginPath();
              ctx.moveTo(s.trail[0]!.x, s.trail[0]!.y);
              for (let t = 1; t <= mid; t++) {
                ctx.lineTo(s.trail[t]!.x, s.trail[t]!.y);
              }
              ctx.stroke();
            }

            ctx.globalAlpha = drawAlpha * 0.86;
            ctx.lineWidth = Math.max(1.4, s.size * 0.88);
            ctx.beginPath();
            ctx.moveTo(s.trail[mid]!.x, s.trail[mid]!.y);
            for (let t = mid + 1; t < tLen; t++) {
              ctx.lineTo(s.trail[t]!.x, s.trail[t]!.y);
            }
            ctx.stroke();
          }

          // Bright spark bead
          ctx.globalAlpha = drawAlpha;
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size * 0.76, 0, Math.PI * 2);
          ctx.fill();

          // Crisp 4-point star glint on select sparks
          if (s.star && s.alpha > 0.35) {
            const arm = s.size * 2.1;
            ctx.globalAlpha = drawAlpha * 0.86;
            ctx.strokeStyle = s.color;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(s.x - arm, s.y);
            ctx.lineTo(s.x + arm, s.y);
            ctx.moveTo(s.x, s.y - arm);
            ctx.lineTo(s.x, s.y + arm);
            ctx.stroke();
          }
        }

        ctx.globalAlpha = 1;

        if (rockets.length > 0 || sparks.length > 0 || rings.length > 0) {
          rafId = window.requestAnimationFrame(tick);
        } else {
          rafId = null;
          lastFrameTime = 0;
        }
      };

      rafId = window.requestAnimationFrame(tick);
    };

    const scheduleAmbientLaunch = (delayMs?: number) => {
      clearAmbientTimer();
      if (!enabledRef.current || reducedMotion || isDisposed || document.hidden) return;

      const minDelay = lowPower || width < 640 ? 2200 : 1700;
      const maxDelay = lowPower || width < 640 ? 3400 : 2600;
      const wait = delayMs ?? randomBetween(minDelay, maxDelay);
      nextLaunchTimeout = window.setTimeout(() => {
        nextLaunchTimeout = null;
        if (isDisposed || !enabledRef.current || reducedMotion) return;
        if (!document.hidden) {
          launchRocket();
          startLoop();
          scheduleAmbientLaunch();
        }
      }, wait);
    };

    const triggerManualSalvo = (detail: CrackerBurstDetail = {}) => {
      if (isDisposed || document.hidden) return;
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
        reducedMotion = false;
        launchRocket(width * 0.80, height * 0.24);
        startLoop();
        scheduleAmbientLaunch(1900);
      } else {
        clearAmbientTimer();
      }
    };

    controlsRef.current = { triggerManualSalvo, setAmbientEnabled };

    // Smooth opening salvo scheduled right after initial paint settles so
    // first frames render without competing with hydration / hero decode.
    const introTimers: number[] = [];
    let introRaf1: number | null = null;
    let introRaf2: number | null = null;

    if (enabledRef.current && !reducedMotion) {
      introRaf1 = window.requestAnimationFrame(() => {
        introRaf1 = null;
        introRaf2 = window.requestAnimationFrame(() => {
          introRaf2 = null;
          if (isDisposed || !enabledRef.current || reducedMotion) return;
          introTimers.push(
            window.setTimeout(() => {
              if (isDisposed || !enabledRef.current || reducedMotion || document.hidden) return;
              launchRocket(width * 0.83, height * 0.22);
              startLoop();
            }, 220)
          );
          introTimers.push(
            window.setTimeout(() => {
              if (isDisposed || !enabledRef.current || reducedMotion || document.hidden) return;
              launchRocket(width * 0.16, height * 0.26);
              startLoop();
            }, 860)
          );
          scheduleAmbientLaunch(2300);
        });
      });
    }

    const handleBurstEvent = (event: Event) => {
      const detail = (event as CustomEvent<CrackerBurstDetail>).detail ?? {};
      triggerManualSalvo(detail);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stopLoop();
        clearAmbientTimer();
      } else if (enabledRef.current && !reducedMotion) {
        if (rockets.length > 0 || sparks.length > 0 || rings.length > 0) {
          startLoop();
        }
        scheduleAmbientLaunch(1200);
      }
    };

    const handleMotionChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
      if (reducedMotion) {
        enabledRef.current = false;
        setCrackersOn(false);
        clearAmbientTimer();
        stopLoop();
        rockets.length = 0;
        sparks.length = 0;
        rings.length = 0;
        ctx.clearRect(0, 0, appliedWidth, appliedHeight);
      }
    };

    window.addEventListener("resize", handleResize, { passive: true });
    window.addEventListener(CRACKER_BURST_EVENT, handleBurstEvent);
    document.addEventListener("visibilitychange", handleVisibility);
    motionQuery.addEventListener("change", handleMotionChange);

    return () => {
      isDisposed = true;
      controlsRef.current = null;
      if (introRaf1 !== null) window.cancelAnimationFrame(introRaf1);
      if (introRaf2 !== null) window.cancelAnimationFrame(introRaf2);
      if (resizeRafId !== null) window.cancelAnimationFrame(resizeRafId);
      for (const t of introTimers) window.clearTimeout(t);
      clearAmbientTimer();
      stopLoop();
      rockets.length = 0;
      sparks.length = 0;
      rings.length = 0;
      window.removeEventListener("resize", handleResize);
      window.removeEventListener(CRACKER_BURST_EVENT, handleBurstEvent);
      document.removeEventListener("visibilitychange", handleVisibility);
      motionQuery.removeEventListener("change", handleMotionChange);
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
        className="pointer-events-none fixed inset-0 z-[35] h-full w-full overflow-hidden"
        style={{ transform: "translate3d(0, 0, 0)" }}
      />

      {/* Rotating Editorial Brand Medallion + Synchronized Sparks Toggle */}
      <div className="fixed bottom-4 right-4 z-40 hidden flex-col items-center gap-1.5 md:flex">
        <button
          ref={sealRef}
          type="button"
          onClick={handleCelebrate}
          title="Launch festive crackers"
          aria-label="Launch festive cracker burst"
          className="group relative flex h-[70px] w-[70px] items-center justify-center rounded-full border border-accent/25 bg-white/95 shadow-elevated transition-transform duration-200 hover:scale-105 hover:border-accent active:scale-95"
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
            "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] shadow-subtle transition-colors",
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
