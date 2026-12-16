"use client";

import dynamic from "next/dynamic";

const CrackerFireworksOverlay = dynamic(
  () => import("./cracker-fireworks").then((m) => m.CrackerFireworksOverlay),
  { ssr: false }
);

export function LazyCrackerFireworks({ storeName }: { storeName: string }) {
  return <CrackerFireworksOverlay storeName={storeName} />;
}
