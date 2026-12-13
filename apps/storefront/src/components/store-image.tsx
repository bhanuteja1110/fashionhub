"use client";

import * as React from "react";
import Image from "next/image";
import { ImageOff } from "lucide-react";
import { cn } from "@spread/ui";

const OPTIMIZED_HOSTS = new Set(["images.unsplash.com", "localhost", "127.0.0.1"]);

function isNextOptimizedSrc(src: string): boolean {
  if (src.startsWith("/")) return true;
  try {
    const parsed = new URL(src);
    if (OPTIMIZED_HOSTS.has(parsed.hostname)) return true;
    if (parsed.hostname.endsWith(".supabase.co")) return true;
    return false;
  } catch {
    return false;
  }
}

export type StoreImageObjectPosition = "center" | "top" | "bottom";

export interface StoreImageProps {
  src: string | null | undefined;
  alt: string;
  fill?: boolean;
  width?: number;
  height?: number;
  sizes?: string;
  priority?: boolean;
  objectPosition?: StoreImageObjectPosition;
  className?: string;
  placeholderClassName?: string;
}

const OBJECT_POSITION_CLASS: Record<StoreImageObjectPosition, string> = {
  center: "object-center",
  top: "object-top",
  bottom: "object-bottom",
};

export function StoreImage({
  src,
  alt,
  fill = false,
  width,
  height,
  sizes,
  priority = false,
  objectPosition = "center",
  className,
  placeholderClassName,
}: StoreImageProps) {
  const [errored, setErrored] = React.useState(false);
  // Priority (LCP / above-the-fold) images render immediately visible so the
  // browser paints LCP as soon as bytes arrive without waiting for React hydration.
  const [loaded, setLoaded] = React.useState(priority);
  const imgRef = React.useRef<HTMLImageElement | null>(null);

  React.useEffect(() => {
    setErrored(false);
    if (priority) {
      setLoaded(true);
      return;
    }
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src, priority]);

  if (!src || errored) {
    return (
      <div
        className={cn(
          "flex items-center justify-center bg-bg-secondary text-ink-secondary/60",
          fill ? "absolute inset-0" : "h-full w-full",
          placeholderClassName
        )}
        aria-label={alt}
      >
        <ImageOff className="h-6 w-6 stroke-[1.5]" aria-hidden="true" />
      </div>
    );
  }

  const unoptimized = !isNextOptimizedSrc(src);
  const imageClassName = cn(
    "object-cover",
    priority
      ? "opacity-100"
      : cn("transition-opacity duration-200", loaded ? "opacity-100" : "opacity-0"),
    OBJECT_POSITION_CLASS[objectPosition],
    className
  );

  if (fill) {
    return (
      <Image
        ref={imgRef}
        src={src}
        alt={alt}
        fill
        sizes={sizes ?? "(max-width: 640px) 46vw, (max-width: 1024px) 32vw, 24vw"}
        priority={priority}
        loading={priority ? "eager" : "lazy"}
        decoding={priority ? "sync" : "async"}
        fetchPriority={priority ? "high" : undefined}
        unoptimized={unoptimized}
        onLoad={() => setLoaded(true)}
        onError={() => setErrored(true)}
        className={imageClassName}
      />
    );
  }

  return (
    <Image
      ref={imgRef}
      src={src}
      alt={alt}
      width={width ?? 600}
      height={height ?? 750}
      sizes={sizes}
      priority={priority}
      loading={priority ? "eager" : "lazy"}
      decoding={priority ? "sync" : "async"}
      fetchPriority={priority ? "high" : undefined}
      unoptimized={unoptimized}
      onLoad={() => setLoaded(true)}
      onError={() => setErrored(true)}
      className={imageClassName}
    />
  );
}
