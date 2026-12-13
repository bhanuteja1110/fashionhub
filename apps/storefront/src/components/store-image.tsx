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
  const [loaded, setLoaded] = React.useState(false);

  React.useEffect(() => {
    setErrored(false);
    setLoaded(false);
  }, [src]);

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
    "object-cover transition-opacity duration-300",
    loaded ? "opacity-100" : "opacity-0",
    OBJECT_POSITION_CLASS[objectPosition],
    className
  );

  if (fill) {
    return (
      <>
        {!loaded ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 animate-pulse bg-bg-secondary"
          />
        ) : null}
        <Image
          src={src}
          alt={alt}
          fill
          sizes={sizes ?? "(max-width: 768px) 50vw, 25vw"}
          priority={priority}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          unoptimized={unoptimized}
          onLoad={() => setLoaded(true)}
          onError={() => setErrored(true)}
          className={imageClassName}
        />
      </>
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      width={width ?? 600}
      height={height ?? 750}
      sizes={sizes}
      priority={priority}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      unoptimized={unoptimized}
      onLoad={() => setLoaded(true)}
      onError={() => setErrored(true)}
      className={imageClassName}
    />
  );
}
