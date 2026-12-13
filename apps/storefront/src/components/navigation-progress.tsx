"use client";

import * as React from "react";
import { Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";

const NAV_START_EVENT = "ffh:nav-start";

/**
 * Triggers the top navigation progress bar immediately (0ms) for programmatic
 * `router.push()` transitions (e.g. Buy Now, Proceed to Checkout, Search).
 */
export function triggerNavigationProgress(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(NAV_START_EVENT));
  }
}

function NavigationProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;

  const [visible, setVisible] = React.useState(false);
  const [fading, setFading] = React.useState(false);
  const [progress, setProgress] = React.useState(0);

  const activeRef = React.useRef(false);
  const prevRouteKeyRef = React.useRef(routeKey);
  const trickleTimerRef = React.useRef<number | null>(null);
  const finishTimerRef = React.useRef<number | null>(null);
  const hideTimerRef = React.useRef<number | null>(null);
  const safetyTimerRef = React.useRef<number | null>(null);

  const clearTimers = React.useCallback(() => {
    if (trickleTimerRef.current !== null) {
      window.clearInterval(trickleTimerRef.current);
      trickleTimerRef.current = null;
    }
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, []);

  const completeNavigation = React.useCallback(() => {
    if (!activeRef.current) return;
    activeRef.current = false;
    clearTimers();

    setProgress(100);
    finishTimerRef.current = window.setTimeout(() => {
      setFading(true);
      hideTimerRef.current = window.setTimeout(() => {
        setVisible(false);
        setFading(false);
        setProgress(0);
      }, 200);
    }, 140);
  }, [clearTimers]);

  const startNavigation = React.useCallback(() => {
    clearTimers();
    activeRef.current = true;
    setFading(false);
    setVisible(true);
    setProgress(18);

    trickleTimerRef.current = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 90) return prev;
        const step = prev < 50 ? 12 : prev < 75 ? 6 : 2;
        return Math.min(90, prev + step);
      });
    }, 180);

    // Prevent a stuck bar if a navigation is cancelled or intercepted
    safetyTimerRef.current = window.setTimeout(() => {
      completeNavigation();
    }, 12000);
  }, [clearTimers, completeNavigation]);

  // Complete and fade out whenever pathname or searchParams commits
  React.useEffect(() => {
    if (prevRouteKeyRef.current !== routeKey) {
      prevRouteKeyRef.current = routeKey;
      completeNavigation();
    }
  }, [routeKey, completeNavigation]);

  // Trigger at 0ms on any internal same-origin anchor click
  React.useEffect(() => {
    const handleDocumentClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target instanceof Element ? event.target : null;
      const anchor = target?.closest<HTMLAnchorElement>("a[href]");
      if (!anchor) return;

      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href");
      if (
        !rawHref ||
        rawHref.startsWith("#") ||
        rawHref.startsWith("mailto:") ||
        rawHref.startsWith("tel:") ||
        rawHref.startsWith("javascript:")
      ) {
        return;
      }

      let nextUrl: URL;
      try {
        nextUrl = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }

      if (nextUrl.origin !== window.location.origin) return;

      // Ignore clicks to the exact same pathname + search (including hash-only jumps)
      if (
        nextUrl.pathname === window.location.pathname &&
        nextUrl.search === window.location.search
      ) {
        return;
      }

      startNavigation();
    };

    const handleManualStart = () => {
      startNavigation();
    };

    document.addEventListener("click", handleDocumentClick);
    window.addEventListener(NAV_START_EVENT, handleManualStart);
    return () => {
      document.removeEventListener("click", handleDocumentClick);
      window.removeEventListener(NAV_START_EVENT, handleManualStart);
      clearTimers();
    };
  }, [startNavigation, clearTimers]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[2px] overflow-hidden"
    >
      <div
        className="h-full w-full origin-left bg-accent transition-[transform,opacity] duration-200 ease-out"
        style={{
          transform: `scaleX(${progress / 100})`,
          opacity: fading ? 0 : 1,
        }}
      />
    </div>
  );
}

export function NavigationProgress() {
  return (
    <Suspense fallback={null}>
      <NavigationProgressInner />
    </Suspense>
  );
}
