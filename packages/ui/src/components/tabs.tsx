"use client";

import * as React from "react";
import { cn } from "../utils/cn";

export type TabsVariant = "underline" | "pills";

interface TabsContextValue {
  activeValue: string;
  setActiveValue: (value: string) => void;
  variant: TabsVariant;
  baseId: string;
}

const TabsContext = React.createContext<TabsContextValue | null>(null);

function useTabsContext(componentName: string): TabsContextValue {
  const ctx = React.useContext(TabsContext);
  if (!ctx) {
    throw new Error(`${componentName} must be used within <Tabs>.`);
  }
  return ctx;
}

export interface TabsProps extends React.HTMLAttributes<HTMLDivElement> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  variant?: TabsVariant;
}

export function Tabs({
  value,
  defaultValue = "",
  onValueChange,
  variant = "underline",
  className,
  children,
  ...props
}: TabsProps) {
  const baseId = React.useId();
  const isControlled = value !== undefined;
  const [uncontrolledValue, setUncontrolledValue] =
    React.useState(defaultValue);
  const activeValue = isControlled ? value : uncontrolledValue;

  const setActiveValue = React.useCallback(
    (nextValue: string) => {
      if (!isControlled) {
        setUncontrolledValue(nextValue);
      }
      onValueChange?.(nextValue);
    },
    [isControlled, onValueChange]
  );

  const contextValue = React.useMemo<TabsContextValue>(
    () => ({ activeValue, setActiveValue, variant, baseId }),
    [activeValue, setActiveValue, variant, baseId]
  );

  return (
    <TabsContext.Provider value={contextValue}>
      <div className={cn("w-full", className)} {...props}>
        {children}
      </div>
    </TabsContext.Provider>
  );
}

export type TabsListProps = React.HTMLAttributes<HTMLDivElement>;

export const TabsList = React.forwardRef<HTMLDivElement, TabsListProps>(
  function TabsList({ className, onKeyDown, ...props }, ref) {
    const { variant } = useTabsContext("TabsList");

    const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(event);
      if (event.defaultPrevented) return;

      const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
      if (!keys.includes(event.key)) return;

      const tabs = Array.from(
        event.currentTarget.querySelectorAll<HTMLButtonElement>(
          '[role="tab"]:not([disabled])'
        )
      );
      if (tabs.length === 0) return;

      const currentIndex = tabs.findIndex(
        (tab) => tab === document.activeElement
      );
      if (currentIndex === -1) return;

      let nextIndex = currentIndex;
      if (event.key === "ArrowRight") {
        nextIndex = (currentIndex + 1) % tabs.length;
      } else if (event.key === "ArrowLeft") {
        nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = tabs.length - 1;
      }

      const nextTab = tabs[nextIndex];
      if (nextTab) {
        event.preventDefault();
        nextTab.focus();
        nextTab.click();
      }
    };

    return (
      <div
        ref={ref}
        role="tablist"
        onKeyDown={handleKeyDown}
        className={cn(
          "spread-scrollbar-none flex items-center overflow-x-auto",
          variant === "underline"
            ? "gap-5 border-b border-border-subtle"
            : "inline-flex gap-1 rounded-md border border-border-subtle bg-bg-secondary p-1",
          className
        )}
        {...props}
      />
    );
  }
);

export interface TabsTriggerProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  value: string;
  badge?: React.ReactNode;
}

export const TabsTrigger = React.forwardRef<
  HTMLButtonElement,
  TabsTriggerProps
>(function TabsTrigger(
  { value, badge, className, children, onClick, disabled, ...props },
  ref
) {
  const { activeValue, setActiveValue, variant, baseId } =
    useTabsContext("TabsTrigger");
  const isActive = activeValue === value;
  const triggerId = `${baseId}-tab-${value}`;
  const panelId = `${baseId}-panel-${value}`;

  return (
    <button
      ref={ref}
      id={triggerId}
      type="button"
      role="tab"
      aria-selected={isActive}
      aria-controls={panelId}
      tabIndex={isActive ? 0 : -1}
      disabled={disabled}
      onClick={(event) => {
        if (!disabled) {
          setActiveValue(value);
        }
        onClick?.(event);
      }}
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1",
        "disabled:pointer-events-none disabled:opacity-45",
        variant === "underline"
          ? cn(
              "relative -mb-px border-b-2 pb-3 pt-1",
              isActive
                ? "border-ink-primary text-ink-primary"
                : "border-transparent text-ink-secondary hover:border-border-strong hover:text-ink-primary"
            )
          : cn(
              "rounded-sm px-3 py-1.5",
              isActive
                ? "bg-bg-primary text-ink-primary shadow-subtle"
                : "text-ink-secondary hover:text-ink-primary"
            ),
        className
      )}
      {...props}
    >
      <span>{children}</span>
      {badge !== undefined && badge !== null ? (
        <span
          className={cn(
            "inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-medium tabular-nums leading-none",
            isActive
              ? "bg-accent-soft text-accent"
              : "bg-bg-tertiary text-ink-secondary"
          )}
        >
          {badge}
        </span>
      ) : null}
    </button>
  );
});

export interface TabsContentProps extends React.HTMLAttributes<HTMLDivElement> {
  value: string;
  forceMount?: boolean;
}

export const TabsContent = React.forwardRef<HTMLDivElement, TabsContentProps>(
  function TabsContent(
    { value, forceMount = false, className, children, ...props },
    ref
  ) {
    const { activeValue, baseId } = useTabsContext("TabsContent");
    const isActive = activeValue === value;
    const triggerId = `${baseId}-tab-${value}`;
    const panelId = `${baseId}-panel-${value}`;

    if (!isActive && !forceMount) {
      return null;
    }

    return (
      <div
        ref={ref}
        id={panelId}
        role="tabpanel"
        aria-labelledby={triggerId}
        tabIndex={0}
        hidden={!isActive}
        className={cn(
          "mt-4 outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2",
          !isActive && "hidden",
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);
