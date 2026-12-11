"use client";

import * as React from "react";
import { ImageIcon, Link2, Loader2, Trash2, Upload } from "lucide-react";
import { Button, Input } from "@spread/ui";

export type UploadBucket = "product-images" | "category-images" | "store-assets";

export interface ImageUploadProps {
  bucket: UploadBucket;
  value: string | null | undefined;
  onChange: (url: string | null) => void;
  label?: string;
  hint?: string;
  aspectClassName?: string;
  disabled?: boolean;
}

const MAX_BYTES = 5 * 1024 * 1024;

// Strictly raster formats only — SVG is disallowed across all buckets to prevent stored XSS.
const ALLOWED_RASTER_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;

const ACCEPT_ATTR = ALLOWED_RASTER_TYPES.join(",");

function isSafeManualImageUrl(value: string): boolean {
  if (/^https?:\/\//i.test(value)) return true;
  // Allow safe single-leading-slash relative paths only (reject // and /\)
  return /^\/(?![/\\])/.test(value);
}

export function ImageUpload({
  bucket,
  value,
  onChange,
  label,
  hint,
  aspectClassName = "aspect-[16/9]",
  disabled = false,
}: ImageUploadProps) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [showUrlInput, setShowUrlInput] = React.useState(false);
  const [manualUrl, setManualUrl] = React.useState("");

  async function handleFileSelect(file: File) {
    setError(null);

    if (!ALLOWED_RASTER_TYPES.includes(file.type as (typeof ALLOWED_RASTER_TYPES)[number])) {
      setError("Supported formats: JPEG, PNG, WebP, AVIF.");
      return;
    }

    if (file.size > MAX_BYTES) {
      setError("File exceeds maximum allowed size of 5 MB.");
      return;
    }

    setUploading(true);
    setProgress(25);

    let timer: number | null = null;

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("bucket", bucket);

      timer = window.setInterval(() => {
        setProgress((prev) => (prev < 85 ? prev + 15 : prev));
      }, 220);

      const res = await fetch("/api/uploads", {
        method: "POST",
        body: formData,
      });

      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || "Failed to upload image.");
      }

      setProgress(100);
      onChange(data.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
      window.setTimeout(() => {
        setUploading(false);
        setProgress(0);
      }, 200);
    }
  }

  function applyManualUrl() {
    const trimmed = manualUrl.trim();
    if (!trimmed) return;
    if (!isSafeManualImageUrl(trimmed)) {
      setError("Enter a valid http(s) URL or relative path starting with '/'.");
      return;
    }
    setError(null);
    onChange(trimmed);
    setManualUrl("");
    setShowUrlInput(false);
  }

  return (
    <div className="space-y-2">
      {label ? (
        <span className="block text-[13px] font-medium text-ink-primary">{label}</span>
      ) : null}

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTR}
        disabled={disabled || uploading}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleFileSelect(file);
          }
          e.target.value = "";
        }}
      />

      {value ? (
        <div className="overflow-hidden rounded-lg border border-border-subtle bg-bg-secondary">
          <div className={`relative w-full overflow-hidden bg-bg-secondary ${aspectClassName}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={value}
              alt={label || "Uploaded asset"}
              className="h-full w-full object-cover"
            />
            {uploading ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-bg-primary/90">
                <Loader2 className="h-5 w-5 animate-spin text-accent" />
                <div className="h-1.5 w-32 overflow-hidden rounded-full bg-border-subtle">
                  <div
                    className="h-full bg-accent transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle bg-bg-primary px-3 py-2">
            <span className="max-w-[220px] truncate text-xs text-ink-secondary">{value}</span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled || uploading}
                onClick={() => inputRef.current?.click()}
                leftIcon={<Upload className="h-3.5 w-3.5" />}
              >
                Replace
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled || uploading}
                onClick={() => onChange(null)}
                className="text-[#DC2626] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              >
                Remove
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border-strong bg-bg-secondary/60 p-4 text-center transition-colors hover:border-accent/60">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-md border border-border-subtle bg-bg-primary text-ink-secondary">
            {uploading ? (
              <Loader2 className="h-5 w-5 animate-spin text-accent" />
            ) : (
              <ImageIcon className="h-5 w-5" />
            )}
          </div>
          <p className="mt-2.5 text-sm font-medium text-ink-primary">
            {uploading ? `Uploading... ${progress}%` : "Upload image to storage"}
          </p>
          <p className="mt-0.5 text-xs text-ink-secondary">
            JPG, PNG, WebP, or AVIF up to 5 MB
          </p>

          {uploading ? (
            <div className="mx-auto mt-3 h-1.5 w-44 overflow-hidden rounded-full bg-border-subtle">
              <div
                className="h-full bg-accent transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() => inputRef.current?.click()}
                leftIcon={<Upload className="h-3.5 w-3.5" />}
              >
                Choose File
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={() => setShowUrlInput((prev) => !prev)}
                leftIcon={<Link2 className="h-3.5 w-3.5" />}
              >
                Use URL
              </Button>
            </div>
          )}
        </div>
      )}

      {showUrlInput ? (
        <div className="flex items-center gap-2">
          <Input
            inputSize="sm"
            placeholder="https://example.com/image.jpg"
            value={manualUrl}
            onChange={(e) => setManualUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyManualUrl();
              }
            }}
          />
          <Button type="button" size="sm" variant="primary" onClick={applyManualUrl}>
            Apply
          </Button>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-xs text-[#DC2626]">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-ink-secondary">{hint}</p>
      ) : null}
    </div>
  );
}
