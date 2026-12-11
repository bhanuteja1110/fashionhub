"use client";

import * as React from "react";
import { ToastProvider } from "@spread/ui";

export function Providers({ children }: { children: React.ReactNode }) {
  return <ToastProvider position="bottom-right">{children}</ToastProvider>;
}
