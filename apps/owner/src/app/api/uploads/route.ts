import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireOwnerApi } from "@/lib/owner-auth";

const ALLOWED_BUCKETS = new Set(["product-images", "category-images", "store-assets"]);
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const BUCKET_MIME_TYPES: Record<string, Set<string>> = {
  "product-images": new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]),
  "category-images": new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]),
  "store-assets": new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/avif",
    "image/svg+xml",
  ]),
};

function getExtensionFromMime(mime: string, originalName: string): string {
  switch (mime) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/avif":
      return "avif";
    case "image/svg+xml":
      return "svg";
    default: {
      const parts = originalName.split(".");
      return parts.length > 1 ? parts[parts.length - 1]!.toLowerCase().replace(/[^a-z0-9]/g, "") : "bin";
    }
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
      { error: `Unsupported file type "${file.type}" for bucket ${bucket}.` },
      { status: 400 }
    );
  }

  if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
    return NextResponse.json(
      { error: "File size must be greater than 0 and no larger than 5 MB." },
      { status: 400 }
    );
  }

  const ext = getExtensionFromMime(file.type, file.name);
  const datePrefix = new Date().toISOString().slice(0, 10);
  const objectPath = `${datePrefix}/${randomUUID()}.${ext}`;

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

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
