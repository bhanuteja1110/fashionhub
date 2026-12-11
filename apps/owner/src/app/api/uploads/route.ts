import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireOwnerApi } from "@/lib/owner-auth";

const ALLOWED_BUCKETS = new Set(["product-images", "category-images", "store-assets"]);
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

// SECURITY: Strictly allow raster image formats only; image/svg+xml is disallowed
// across all public buckets to prevent stored XSS via malicious SVG uploads.
const ALLOWED_RASTER_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

const BUCKET_MIME_TYPES: Record<string, Set<string>> = {
  "product-images": ALLOWED_RASTER_MIME_TYPES,
  "category-images": ALLOWED_RASTER_MIME_TYPES,
  "store-assets": ALLOWED_RASTER_MIME_TYPES,
};

const AVIF_BRANDS = new Set(["avif", "avis", "mif1", "miaf"]);

/**
 * Verifies the actual binary header (magic bytes) of an uploaded file buffer
 * matches the declared MIME type so spoofed Content-Type headers are rejected.
 */
function matchesImageMagicBytes(buffer: Buffer, mime: string): boolean {
  switch (mime) {
    case "image/jpeg":
      return (
        buffer.length >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff
      );

    case "image/png":
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );

    case "image/webp":
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
      );

    case "image/avif": {
      // ISO Base Media File Format: 4-byte box size + "ftyp" + 4-byte major brand
      // + 4-byte minor version + N * 4-byte compatible brands
      if (buffer.length < 12) return false;
      if (buffer.subarray(4, 8).toString("ascii") !== "ftyp") return false;

      const boxSize = buffer.readUInt32BE(0);
      const scanLimit = Math.min(buffer.length, Math.max(12, Math.min(boxSize || 64, 64)));
      const majorBrand = buffer.subarray(8, 12).toString("ascii");
      if (AVIF_BRANDS.has(majorBrand)) return true;

      for (let offset = 16; offset + 4 <= scanLimit; offset += 4) {
        const compatBrand = buffer.subarray(offset, offset + 4).toString("ascii");
        if (AVIF_BRANDS.has(compatBrand)) return true;
      }
      return false;
    }

    default:
      return false;
  }
}

function getExtensionFromMime(mime: string): string {
  switch (mime) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/avif":
      return "avif";
    default:
      return "bin";
  }
}

export async function POST(request: Request) {
  const auth = await requireOwnerApi();
  if (!auth.ok) return auth.response;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart form data." }, { status: 400 });
  }

  const file = formData.get("file");
  const rawBucket = formData.get("bucket");
  const bucket = typeof rawBucket === "string" ? rawBucket.trim() : "product-images";

  if (!ALLOWED_BUCKETS.has(bucket)) {
    return NextResponse.json(
      { error: "Invalid upload bucket. Allowed: product-images, category-images, store-assets." },
      { status: 400 }
    );
  }

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Image file is required." }, { status: 400 });
  }

  const allowedMimes = BUCKET_MIME_TYPES[bucket];
  if (!allowedMimes || !allowedMimes.has(file.type)) {
    return NextResponse.json(
      {
        error: `Unsupported file type "${file.type}". Allowed formats: JPEG, PNG, WebP, AVIF.`,
      },
      { status: 400 }
    );
  }

  if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
    return NextResponse.json(
      { error: "File size must be greater than 0 and no larger than 5 MB." },
      { status: 400 }
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (buffer.length <= 0 || buffer.length > MAX_FILE_SIZE_BYTES) {
    return NextResponse.json(
      { error: "File size must be greater than 0 and no larger than 5 MB." },
      { status: 400 }
    );
  }

  if (!matchesImageMagicBytes(buffer, file.type)) {
    return NextResponse.json(
      { error: "Uploaded file contents do not match the declared image format." },
      { status: 400 }
    );
  }

  const ext = getExtensionFromMime(file.type);
  const datePrefix = new Date().toISOString().slice(0, 10);
  const objectPath = `${datePrefix}/${randomUUID()}.${ext}`;

  const { error: uploadError } = await auth.supabase.storage
    .from(bucket)
    .upload(objectPath, buffer, {
      contentType: file.type,
      cacheControl: "31536000",
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json(
      { error: uploadError.message || "Failed to upload file to storage." },
      { status: 500 }
    );
  }

  const { data: publicUrlData } = auth.supabase.storage.from(bucket).getPublicUrl(objectPath);

  return NextResponse.json(
    {
      url: publicUrlData.publicUrl,
      path: objectPath,
      bucket,
    },
    { status: 201 }
  );
}
