"use client";

let activeLockCount = 0;
let previousOverflow: string | null = null;
let previousPaddingRight: string | null = null;

/**
 * Reference-counted body scroll lock so nested overlays (e.g. a ConfirmDialog
 * opened above a Drawer) do not prematurely restore scrolling.
 */
export function lockBodyScroll(): () => void {
  if (typeof document === "undefined") {
    return () => {};
  }

  if (activeLockCount === 0) {
    const body = document.body;
    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;

    previousOverflow = body.style.overflow;
    previousPaddingRight = body.style.paddingRight;

    body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }
  }

  activeLockCount += 1;
  let released = false;

  return () => {
    if (released) return;
    released = true;

    activeLockCount = Math.max(0, activeLockCount - 1);
    if (activeLockCount === 0) {
      document.body.style.overflow = previousOverflow ?? "";
      document.body.style.paddingRight = previousPaddingRight ?? "";
      previousOverflow = null;
      previousPaddingRight = null;
    }
  };
}
