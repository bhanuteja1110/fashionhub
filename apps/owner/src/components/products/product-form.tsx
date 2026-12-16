"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Link2,
  Loader2,
  Lock,
  Palette,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Unlock,
  Upload,
  X,
} from "lucide-react";
import {
  calculateDiscountPercent,
  createAttributesFingerprint,
  extractDistinctColors,
  findDuplicateVariants,
  formatCurrency,
  formatVariantTitle,
  generateVariantSku,
  getVariantColorValue,
  normalizeColorKey,
  resolveColorSwatchHex,
  slugify,
  type Category,
  type Product,
  type ProductImage,
  type ProductStatus,
  type ProductVariant,
  type SizeGuide,
  type VariantAttributes,
} from "@spread/shared";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  FormField,
  Input,
  Select,
  Switch,
  Textarea,
  useToast,
} from "@spread/ui";
import { ProductStatusBadge } from "@/components/common/status-badge";

interface EditableImage {
  clientKey: string;
  id?: string;
  image_url: string;
  alt_text: string;
  color: string;
  is_primary: boolean;
}

interface EditableVariant {
  clientKey: string;
  id?: string;
  title: string;
  sku: string;
  attributes: VariantAttributes;
  price_override: string;
  original_price_override: string;
  stock_quantity: string;
  /** Original loaded DB stock quantity for existing variants so PATCH computes safe deltas */
  initial_stock_quantity?: number;
  is_available: boolean;
}

interface SpecRow {
  clientKey: string;
  key: string;
  value: string;
}

interface OptionGroup {
  clientKey: string;
  name: string;
  values: string[];
  draftValue: string;
}

const OPTION_PRESETS: { label: string; groups: { name: string; values: string[] }[] }[] = [
  {
    label: "Clothing (Sizes + Colors)",
    groups: [
      { name: "Size", values: ["XS", "S", "M", "L", "XL", "XXL"] },
      { name: "Color", values: ["Black", "White", "Navy"] },
    ],
  },
  {
    label: "Electronics (Storage + Color)",
    groups: [
      { name: "Storage", values: ["64GB", "128GB", "256GB"] },
      { name: "Color", values: ["Graphite", "Silver"] },
    ],
  },
  {
    label: "Footwear (UK Sizes + Color)",
    groups: [
      { name: "UK Size", values: ["6", "7", "8", "9", "10"] },
      { name: "Color", values: ["Black", "Tan"] },
    ],
  },
];

let uidSeq = 1;
function nextKey(prefix: string): string {
  uidSeq += 1;
  return `${prefix}-${uidSeq}`;
}

/**
 * Gentle live slug sanitizer for `onChange` that preserves trailing hyphens
 * while typing; full `slugify()` runs on `onBlur` and submit.
 */
function sanitizeSlugDraft(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-\s]+/g, "")
    .replace(/\s+/g, "-")
    .replace(/-{2,}/g, "-");
}

function generateShortSkuToken(): string {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => alphabet[b % alphabet.length]!).join("");
  }
  return Date.now().toString(36).slice(-4).toUpperCase();
}

function deriveOptionGroupsFromVariants(variants: ProductVariant[]): OptionGroup[] {
  const map = new Map<string, Set<string>>();
  for (const variant of variants) {
    const attrs = variant.attributes ?? {};
    for (const [k, v] of Object.entries(attrs)) {
      const cleanK = k.trim();
      const cleanV = v.trim();
      if (!cleanK || !cleanV) continue;
      if (!map.has(cleanK)) map.set(cleanK, new Set());
      map.get(cleanK)!.add(cleanV);
    }
  }

  return Array.from(map.entries()).map(([name, values]) => ({
    clientKey: nextKey("opt"),
    name,
    values: Array.from(values),
    draftValue: "",
  }));
}

function buildCartesianAttributes(groups: OptionGroup[]): VariantAttributes[] {
  const validGroups = groups
    .map((g) => ({
      name: g.name.trim(),
      values: g.values.map((v) => v.trim()).filter(Boolean),
    }))
    .filter((g) => g.name.length > 0 && g.values.length > 0);

  if (validGroups.length === 0) return [];

  let combinations: VariantAttributes[] = [{}];
  for (const group of validGroups) {
    const next: VariantAttributes[] = [];
    for (const combo of combinations) {
      for (const value of group.values) {
        next.push({ ...combo, [group.name]: value });
      }
    }
    combinations = next;
  }

  return combinations;
}

export interface ProductFormProps {
  mode: "create" | "edit";
  categories: Category[];
  currency: string;
  storeUrl: string;
  canMutate: boolean;
  initialProduct?: Product;
  initialImages?: ProductImage[];
  initialVariants?: ProductVariant[];
}

export function ProductForm({
  mode,
  categories,
  currency,
  storeUrl,
  canMutate,
  initialProduct,
  initialImages = [],
  initialVariants = [],
}: ProductFormProps) {
  const router = useRouter();
  const { toast } = useToast();

  // Section A — Basic Information
  const [name, setName] = React.useState(initialProduct?.name ?? "");
  const [slug, setSlug] = React.useState(initialProduct?.slug ?? "");
  const [slugLocked, setSlugLocked] = React.useState(mode === "edit");
  const [shortDescription, setShortDescription] = React.useState(
    initialProduct?.short_description ?? ""
  );
  const [description, setDescription] = React.useState(initialProduct?.description ?? "");
  const [categoryId, setCategoryId] = React.useState(
    initialProduct?.category_id ?? categories[0]?.id ?? ""
  );
  const [brand, setBrand] = React.useState(initialProduct?.brand ?? "");
  const [tags, setTags] = React.useState<string[]>(initialProduct?.tags ?? []);
  const [tagInput, setTagInput] = React.useState("");
  const [specs, setSpecs] = React.useState<SpecRow[]>(() =>
    Object.entries(initialProduct?.specifications ?? {}).map(([k, v]) => ({
      clientKey: nextKey("spec"),
      key: k,
      value: v,
    }))
  );
  const [materials, setMaterials] = React.useState(initialProduct?.materials ?? "");
  const [sizeGuideEnabled, setSizeGuideEnabled] = React.useState(
    Boolean(initialProduct?.size_guide)
  );
  const [sizeGuideUnit, setSizeGuideUnit] = React.useState(
    initialProduct?.size_guide?.unit ?? "inches"
  );
  const [sizeGuideHeaders, setSizeGuideHeaders] = React.useState<string[]>(
    initialProduct?.size_guide?.headers ?? ["Size", "Chest", "Length"]
  );
  const [sizeGuideRows, setSizeGuideRows] = React.useState<string[][]>(
    initialProduct?.size_guide?.rows ?? [
      ["S", "38", "27"],
      ["M", "40", "28"],
      ["L", "42", "29"],
    ]
  );
  const [isFeatured, setIsFeatured] = React.useState(initialProduct?.is_featured ?? false);
  const [isBestseller, setIsBestseller] = React.useState(initialProduct?.is_bestseller ?? false);

  // Section B — Product Images
  const [images, setImages] = React.useState<EditableImage[]>(() =>
    initialImages.map((img) => ({
      clientKey: nextKey("img"),
      id: img.id,
      image_url: img.image_url,
      alt_text: img.alt_text ?? "",
      color: img.color ?? "",
      is_primary: img.is_primary,
    }))
  );
  const [activeImageColorFilter, setActiveImageColorFilter] = React.useState<string>("__all__");
  const [uploadingImages, setUploadingImages] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState(0);
  const [imageError, setImageError] = React.useState<string | null>(null);
  const [manualImageUrl, setManualImageUrl] = React.useState("");
  const [showUrlBox, setShowUrlBox] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Section C — Pricing (cost_price strictly hydrated and displayed for owners only)
  const [sellingPrice, setSellingPrice] = React.useState(
    initialProduct ? String(initialProduct.selling_price) : ""
  );
  const [originalPrice, setOriginalPrice] = React.useState(
    initialProduct?.original_price != null ? String(initialProduct.original_price) : ""
  );
  const [costPrice, setCostPrice] = React.useState(
    canMutate && initialProduct?.cost_price != null ? String(initialProduct.cost_price) : ""
  );

  // Section E — Inventory (defined before variants so baseSku is available)
  const [baseSku, setBaseSku] = React.useState(initialProduct?.sku ?? "");
  const skuTokenRef = React.useRef<string>("");
  const baseSkuManuallyEditedRef = React.useRef<boolean>(mode === "edit");
  const defaultVariantSkuEditedRef = React.useRef<boolean>(mode === "edit");
  const [lowStockThreshold, setLowStockThreshold] = React.useState(
    String(initialProduct?.low_stock_threshold ?? 5)
  );
  const [trackInventory, setTrackInventory] = React.useState(
    initialProduct?.track_inventory ?? true
  );
  const [continueSellingOutOfStock, setContinueSellingOutOfStock] = React.useState(
    initialProduct?.continue_selling_out_of_stock ?? false
  );

  // Section D — Product Variants
  const [optionGroups, setOptionGroups] = React.useState<OptionGroup[]>(() =>
    deriveOptionGroupsFromVariants(initialVariants)
  );
  const [variants, setVariants] = React.useState<EditableVariant[]>(() => {
    if (initialVariants.length > 0) {
      return initialVariants.map((v) => ({
        clientKey: nextKey("var"),
        id: v.id,
        title: v.title,
        sku: v.sku,
        attributes: v.attributes ?? {},
        price_override: v.price_override != null ? String(v.price_override) : "",
        original_price_override:
          v.original_price_override != null ? String(v.original_price_override) : "",
        stock_quantity: String(v.stock_quantity),
        initial_stock_quantity: v.stock_quantity,
        is_available: v.is_available,
      }));
    }
    return [
      {
        clientKey: nextKey("var"),
        title: "Default",
        sku: "FFH-DEFAULT",
        attributes: {},
        price_override: "",
        original_price_override: "",
        stock_quantity: "0",
        is_available: true,
      },
    ];
  });

  // Assign a unique client-side SKU token after mount in create mode (no SSR hydration mismatch)
  React.useEffect(() => {
    if (mode !== "create" || skuTokenRef.current) return;
    const token = generateShortSkuToken();
    skuTokenRef.current = token;

    setVariants((prev) => {
      if (defaultVariantSkuEditedRef.current || prev.length !== 1) return prev;
      const first = prev[0]!;
      if (first.id || first.sku !== "FFH-DEFAULT") return prev;
      return [{ ...first, sku: `FFH-${token}-DEF` }];
    });
  }, [mode]);

  // Inline attribute editor for manually adding an attribute pair to a variant row
  const [editingAttrRowKey, setEditingAttrRowKey] = React.useState<string | null>(null);
  const [newAttrKey, setNewAttrKey] = React.useState("");
  const [newAttrVal, setNewAttrVal] = React.useState("");

  // Section F — Shipping
  const [requiresShipping, setRequiresShipping] = React.useState(
    initialProduct?.requires_shipping ?? true
  );
  const [weight, setWeight] = React.useState(
    initialProduct?.weight != null ? String(initialProduct.weight) : ""
  );
  const [lengthCm, setLengthCm] = React.useState(
    initialProduct?.length_cm != null ? String(initialProduct.length_cm) : ""
  );
  const [widthCm, setWidthCm] = React.useState(
    initialProduct?.width_cm != null ? String(initialProduct.width_cm) : ""
  );
  const [heightCm, setHeightCm] = React.useState(
    initialProduct?.height_cm != null ? String(initialProduct.height_cm) : ""
  );

  // Section G — SEO
  const [seoTitle, setSeoTitle] = React.useState(initialProduct?.seo_title ?? "");
  const [seoDescription, setSeoDescription] = React.useState(
    initialProduct?.seo_description ?? ""
  );

  // Form submission states
  const [submittingAction, setSubmittingAction] = React.useState<ProductStatus | null>(null);
  const submittingRef = React.useRef(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = React.useState(false);

  // Auto-generate slug and unique default SKU while untouched in create mode
  function handleNameChange(nextName: string) {
    setName(nextName);
    if (!slugLocked) {
      setSlug(slugify(nextName));
    }
    if (mode === "create" && !baseSkuManuallyEditedRef.current) {
      const code = nextName
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 12);
      const token = skuTokenRef.current || generateShortSkuToken();
      skuTokenRef.current = token;

      if (code.length >= 2) {
        const derivedBase = `FFH-${code}-${token}`;
        setBaseSku(derivedBase);
        if (!defaultVariantSkuEditedRef.current) {
          setVariants((prev) => {
            if (prev.length !== 1 || prev[0]!.id) return prev;
            return [{ ...prev[0]!, sku: `${derivedBase}-DEF` }];
          });
        }
      }
    }
  }

  // Live Pricing & Margin calculations
  const parsedSelling = Number(sellingPrice);
  const parsedOriginal = originalPrice.trim() ? Number(originalPrice) : null;
  const parsedCost = costPrice.trim() ? Number(costPrice) : null;

  const discountPercent =
    Number.isFinite(parsedSelling) && parsedOriginal != null && Number.isFinite(parsedOriginal)
      ? calculateDiscountPercent(parsedSelling, parsedOriginal)
      : 0;

  const profitAmount =
    Number.isFinite(parsedSelling) &&
    parsedSelling > 0 &&
    parsedCost != null &&
    Number.isFinite(parsedCost)
      ? parsedSelling - parsedCost
      : null;

  const marginPercent =
    profitAmount != null && parsedSelling > 0
      ? Math.round((profitAmount / parsedSelling) * 1000) / 10
      : null;

  // Duplicate variant check
  const duplicateCheck = React.useMemo(
    () =>
      findDuplicateVariants(
        variants.map((v) => ({ sku: v.sku, attributes: v.attributes }))
      ),
    [variants]
  );

  // Available product colours (derived live from Section D option groups + variants)
  const availableColors = React.useMemo(
    () =>
      extractDistinctColors(
        variants.map((v) => ({ attributes: v.attributes })),
        optionGroups.map((g) => ({ name: g.name, values: g.values }))
      ),
    [variants, optionGroups]
  );

  // Map normalized colour key -> count of linked images, plus preview URL for variants table
  const { colorImageCountMap, colorPreviewUrlMap, generalImageCount } = React.useMemo(() => {
    const counts = new Map<string, number>();
    const previews = new Map<string, string>();
    let general = 0;

    // Sort primary first so preview matches storefront primary resolution
    const ordered = [...images].sort((a, b) => Number(b.is_primary) - Number(a.is_primary));
    for (const img of ordered) {
      const key = normalizeColorKey(img.color);
      if (!key) {
        general += 1;
        continue;
      }
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (!previews.has(key)) {
        previews.set(key, img.image_url);
      }
    }

    return {
      colorImageCountMap: counts,
      colorPreviewUrlMap: previews,
      generalImageCount: general,
    };
  }, [images]);

  // Reset image colour filter if the selected colour was removed from option groups & variants
  React.useEffect(() => {
    if (activeImageColorFilter === "__all__" || activeImageColorFilter === "__general__") {
      return;
    }
    const targetKey = normalizeColorKey(activeImageColorFilter);
    const stillExists = availableColors.some((c) => normalizeColorKey(c) === targetKey);
    if (!stillExists) {
      setActiveImageColorFilter("__all__");
    }
  }, [activeImageColorFilter, availableColors]);

  const activeUploadColor =
    activeImageColorFilter !== "__all__" && activeImageColorFilter !== "__general__"
      ? activeImageColorFilter
      : "";

  const visibleImages = React.useMemo(() => {
    if (activeImageColorFilter === "__all__") return images;
    if (activeImageColorFilter === "__general__") {
      return images.filter((img) => !normalizeColorKey(img.color));
    }
    const targetKey = normalizeColorKey(activeImageColorFilter);
    return images.filter((img) => normalizeColorKey(img.color) === targetKey);
  }, [activeImageColorFilter, images]);

  // Tag helpers
  function addTagFromInput() {
    const pieces = tagInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    if (pieces.length === 0) return;
    setTags((prev) => {
      const existingLower = new Set(prev.map((t) => t.toLowerCase()));
      const additions = pieces.filter((p) => !existingLower.has(p.toLowerCase()));
      return [...prev, ...additions].slice(0, 25);
    });
    setTagInput("");
  }

  // Multi-image upload handler (parallel batches of 3 for fast uploads; preserves succeeded files)
  async function handleImageFilesUpload(files: FileList) {
    setImageError(null);
    const list = Array.from(files);
    if (list.length === 0) return;

    const allowed = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
    for (const file of list) {
      if (!allowed.has(file.type)) {
        setImageError(`"${file.name}" is not a supported image (use JPG, PNG, WebP, or AVIF).`);
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setImageError(`"${file.name}" exceeds the 5 MB file size limit.`);
        return;
      }
    }

    setUploadingImages(true);
    setUploadProgress(10);

    try {
      const CONCURRENCY = 3;
      const uploaded: EditableImage[] = [];
      const failedMessages: string[] = [];
      let completedCount = 0;

      for (let start = 0; start < list.length; start += CONCURRENCY) {
        const batch = list.slice(start, start + CONCURRENCY);
        const batchResults = await Promise.allSettled(
          batch.map(async (file) => {
            const formData = new FormData();
            formData.append("file", file);
            formData.append("bucket", "product-images");

            const res = await fetch("/api/uploads", { method: "POST", body: formData });
            const data = (await res.json().catch(() => ({}))) as {
              url?: string;
              error?: string;
            };
            if (!res.ok || !data.url) {
              throw new Error(data.error || `Failed to upload ${file.name}.`);
            }

            return {
              clientKey: nextKey("img"),
              image_url: data.url,
              alt_text:
                activeUploadColor && name.trim()
                  ? `${name.trim()} — ${activeUploadColor}`
                  : name.trim() || file.name.replace(/\.[^.]+$/, ""),
              color: activeUploadColor,
              is_primary: false,
            } satisfies EditableImage;
          })
        );

        for (const result of batchResults) {
          completedCount += 1;
          if (result.status === "fulfilled") {
            uploaded.push(result.value);
          } else {
            failedMessages.push(
              result.reason instanceof Error
                ? result.reason.message
                : "Image upload failed."
            );
          }
        }

        setUploadProgress(Math.round((completedCount / list.length) * 100));
      }

      if (uploaded.length > 0) {
        setImages((prev) => {
          const combined = [...prev, ...uploaded];
          if (combined.length > 0 && !combined.some((img) => img.is_primary)) {
            combined[0] = { ...combined[0]!, is_primary: true };
          }
          return combined;
        });
      }

      if (failedMessages.length > 0) {
        const msg = failedMessages[0] ?? "One or more images failed to upload.";
        setImageError(msg);
        toast({
          variant: "error",
          title: "Some images failed to upload",
          description: msg,
        });
      } else if (uploaded.length > 0) {
        toast({
          variant: "success",
          title:
            uploaded.length === 1
              ? "Photo uploaded"
              : `${uploaded.length} photos uploaded`,
          description: activeUploadColor
            ? `Linked automatically to "${activeUploadColor}". Save or Publish to persist.`
            : "Click Save as Draft or Publish Product to save changes.",
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Network error — please check your internet connection and retry.";
      setImageError(msg);
      toast({ variant: "error", title: "Image upload failed", description: msg });
    } finally {
      setUploadingImages(false);
      setUploadProgress(0);
    }
  }

  function addManualImageUrl() {
    const trimmed = manualImageUrl.trim();
    if (!trimmed) return;
    if (!/^\/(?![/\\])/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
      setImageError("Enter a valid http(s) URL or relative path starting with '/'.");
      return;
    }
    setImageError(null);
    setImages((prev) => {
      const next: EditableImage[] = [
        ...prev,
        {
          clientKey: nextKey("img"),
          image_url: trimmed,
          alt_text:
            activeUploadColor && name.trim()
              ? `${name.trim()} — ${activeUploadColor}`
              : name.trim(),
          color: activeUploadColor,
          is_primary: prev.length === 0,
        },
      ];
      return next;
    });
    setManualImageUrl("");
    setShowUrlBox(false);
  }

  function setPrimaryImage(clientKey: string) {
    setImages((prev) =>
      prev.map((img) => ({ ...img, is_primary: img.clientKey === clientKey }))
    );
  }

  function moveImage(index: number, direction: -1 | 1) {
    setImages((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[index]!;
      copy[index] = copy[target]!;
      copy[target] = temp;
      return copy;
    });
  }

  function removeImage(clientKey: string) {
    setImages((prev) => {
      const next = prev.filter((img) => img.clientKey !== clientKey);
      if (next.length > 0 && !next.some((img) => img.is_primary)) {
        next[0] = { ...next[0]!, is_primary: true };
      }
      return next;
    });
  }

  // Option group & Variant matrix helpers
  function applyPreset(presetGroups: { name: string; values: string[] }[]) {
    setOptionGroups(
      presetGroups.map((g) => ({
        clientKey: nextKey("opt"),
        name: g.name,
        values: [...g.values],
        draftValue: "",
      }))
    );
  }

  function addOptionGroup() {
    setOptionGroups((prev) => [
      ...prev,
      { clientKey: nextKey("opt"), name: "", values: [], draftValue: "" },
    ]);
  }

  function addOptionValue(groupKey: string) {
    setOptionGroups((prev) =>
      prev.map((group) => {
        if (group.clientKey !== groupKey) return group;
        const additions = group.draftValue
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean);
        if (additions.length === 0) return group;
        const existingLower = new Set(group.values.map((v) => v.toLowerCase()));
        const uniqueAdditions = additions.filter((v) => !existingLower.has(v.toLowerCase()));
        return {
          ...group,
          values: [...group.values, ...uniqueAdditions],
          draftValue: "",
        };
      })
    );
  }

  function generateVariantMatrix() {
    const combos = buildCartesianAttributes(optionGroups);
    if (combos.length === 0) {
      toast({
        variant: "warning",
        title: "Add option names and values first",
        description: "Define at least one option group with one or more values.",
      });
      return;
    }

    if (combos.length > 60) {
      toast({
        variant: "warning",
        title: "Too many combinations",
        description: `Generating ${combos.length} variants at once is capped at 60. Reduce option values slightly.`,
      });
      return;
    }

    // Preserve existing variants matched by canonical attributes fingerprint!
    const existingByFingerprint = new Map<string, EditableVariant>();
    for (const v of variants) {
      existingByFingerprint.set(createAttributesFingerprint(v.attributes), v);
    }

    const usedSkus = new Set<string>();
    const skuBase = baseSku.trim() || slug.trim() || "FFH";

    for (const v of variants) {
      const preserved = existingByFingerprint.has(createAttributesFingerprint(v.attributes));
      if (preserved && v.sku.trim()) {
        usedSkus.add(v.sku.trim().toUpperCase());
      }
    }

    const nextVariants: EditableVariant[] = combos.map((attrs) => {
      const fp = createAttributesFingerprint(attrs);
      const preserved = existingByFingerprint.get(fp);
      if (preserved) {
        usedSkus.add(preserved.sku.toUpperCase());
        return preserved;
      }

      let candidateSku = generateVariantSku(skuBase, attrs);
      let suffix = 2;
      while (usedSkus.has(candidateSku)) {
        candidateSku = `${generateVariantSku(skuBase, attrs)}-${suffix}`;
        suffix += 1;
      }
      usedSkus.add(candidateSku);

      return {
        clientKey: nextKey("var"),
        title: formatVariantTitle(attrs),
        sku: candidateSku,
        attributes: attrs,
        price_override: "",
        original_price_override: "",
        stock_quantity: "0",
        is_available: true,
      };
    });

    setVariants(nextVariants);
    toast({
      variant: "success",
      title: `Prepared ${nextVariants.length} variants`,
      description: "Existing matched variants kept their IDs, SKUs, and stock quantities.",
    });
  }

  function addManualVariantRow() {
    const token = skuTokenRef.current || generateShortSkuToken();
    skuTokenRef.current = token;
    const skuBase = (baseSku.trim() || `FFH-${token}`).toUpperCase();

    setVariants((prev) => {
      const usedSkus = new Set(prev.map((v) => v.sku.trim().toUpperCase()));
      const usedFingerprints = new Set(
        prev.map((v) => createAttributesFingerprint(v.attributes))
      );

      let index = prev.length + 1;
      while (
        usedSkus.has(`${skuBase}-V${index}`) ||
        usedFingerprints.has(createAttributesFingerprint({ Option: `Variant ${index}` }))
      ) {
        index += 1;
      }

      return [
        ...prev,
        {
          clientKey: nextKey("var"),
          title: `Variant ${index}`,
          sku: `${skuBase}-V${index}`,
          attributes: { Option: `Variant ${index}` },
          price_override: "",
          original_price_override: "",
          stock_quantity: "0",
          is_available: true,
        },
      ];
    });
  }

  function addAttributeToVariant(variantKey: string) {
    const k = newAttrKey.trim();
    const v = newAttrVal.trim();
    if (!k || !v) return;
    setVariants((prev) =>
      prev.map((row) => {
        if (row.clientKey !== variantKey) return row;
        const nextAttrs = { ...row.attributes, [k]: v };
        return {
          ...row,
          attributes: nextAttrs,
          title: formatVariantTitle(nextAttrs, row.title),
        };
      })
    );
    setNewAttrKey("");
    setNewAttrVal("");
    setEditingAttrRowKey(null);
  }

  function removeAttributeFromVariant(variantKey: string, attrKey: string) {
    setVariants((prev) =>
      prev.map((row) => {
        if (row.clientKey !== variantKey) return row;
        const copy = { ...row.attributes };
        delete copy[attrKey];
        return {
          ...row,
          attributes: copy,
          title: formatVariantTitle(copy, row.title || "Default"),
        };
      })
    );
  }

  // Size guide helpers
  function updateSizeGuideCell(rIdx: number, cIdx: number, val: string) {
    setSizeGuideRows((prev) =>
      prev.map((row, ri) => (ri === rIdx ? row.map((cell, ci) => (ci === cIdx ? val : cell)) : row))
    );
  }

  // Build payload & submit
  async function handleSubmitStatus(targetStatus: ProductStatus) {
    if (submittingRef.current) return;

    const failValidation = (msg: string) => {
      setArchiveConfirmOpen(false);
      setFormError(msg);
      toast({ variant: "warning", title: "Please check product details", description: msg });
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    };

    if (uploadingImages) {
      failValidation("Please wait for all product photos to finish uploading before saving.");
      return;
    }

    setFormError(null);

    if (!categoryId) {
      failValidation("Please select a category. Create a category first if none exist.");
      return;
    }

    if (name.trim().length < 2) {
      failValidation("Product name must be at least 2 characters.");
      return;
    }

    const cleanSlug = slugify(slug);
    if (cleanSlug !== slug) {
      setSlug(cleanSlug);
    }

    if (!cleanSlug) {
      failValidation("Product URL slug is required.");
      return;
    }

    if (baseSku.trim().length < 2) {
      failValidation("Base SKU must be at least 2 characters.");
      return;
    }

    const numericSelling = sellingPrice.trim() === "" ? NaN : Number(sellingPrice);
    if (!Number.isFinite(numericSelling) || numericSelling < 0) {
      failValidation("Enter a valid non-negative selling price.");
      return;
    }

    if (targetStatus === "published" && numericSelling <= 0) {
      failValidation("Selling price must be greater than zero before publishing a product.");
      return;
    }

    if (originalPrice.trim()) {
      const numericOriginal = Number(originalPrice);
      if (!Number.isFinite(numericOriginal) || numericOriginal < numericSelling) {
        failValidation("Original (MRP) price must be greater than or equal to selling price.");
        return;
      }
    }

    if (variants.length === 0) {
      failValidation("At least one product variant is required.");
      return;
    }

    for (const variant of variants) {
      if (variant.sku.trim().length < 2) {
        failValidation("Every variant requires a SKU of at least 2 characters.");
        return;
      }
      const trimmedStock = variant.stock_quantity.trim();
      const parsedStock = Number(trimmedStock);
      if (!trimmedStock || !Number.isInteger(parsedStock) || parsedStock < 0) {
        failValidation(
          `Enter a valid non-negative whole number stock quantity for variant SKU "${variant.sku || variant.title}".`
        );
        return;
      }
    }

    if (duplicateCheck.duplicateSkus.length > 0) {
      failValidation(`Resolve duplicate variant SKUs: ${duplicateCheck.duplicateSkus.join(", ")}`);
      return;
    }

    if (duplicateCheck.duplicateFingerprints.length > 0) {
      failValidation(
        `Resolve duplicate variant option combinations before saving (${duplicateCheck.duplicateFingerprints.join(", ")}).`
      );
      return;
    }

    const specificationsRecord: Record<string, string> = {};
    for (const row of specs) {
      const k = row.key.trim();
      const v = row.value.trim();
      if (k && v) specificationsRecord[k] = v;
    }

    let sizeGuidePayload: SizeGuide | null = null;
    if (sizeGuideEnabled) {
      const cleanHeaders = sizeGuideHeaders.map((h) => h.trim()).filter(Boolean);
      const cleanRows = sizeGuideRows
        .map((r) => r.slice(0, cleanHeaders.length).map((c) => c.trim()))
        .filter((r) => r.some(Boolean));
      if (cleanHeaders.length > 0 && cleanRows.length > 0) {
        sizeGuidePayload = {
          unit: sizeGuideUnit.trim() || "inches",
          headers: cleanHeaders,
          rows: cleanRows,
        };
      }
    }

    const payload = {
      category_id: categoryId,
      name: name.trim(),
      slug: cleanSlug,
      short_description: shortDescription.trim() || null,
      description: description.trim(),
      brand: brand.trim() || null,
      tags,
      specifications: specificationsRecord,
      materials: materials.trim() || null,
      size_guide: sizeGuidePayload,
      selling_price: numericSelling,
      original_price: originalPrice.trim() ? Number(originalPrice) : null,
      cost_price: canMutate && costPrice.trim() ? Number(costPrice) : null,
      main_image_url:
        images.find((i) => i.is_primary)?.image_url ?? images[0]?.image_url ?? null,
      product_status: targetStatus,
      is_featured: isFeatured,
      is_bestseller: isBestseller,
      sku: baseSku.trim().toUpperCase(),
      track_inventory: trackInventory,
      continue_selling_out_of_stock: continueSellingOutOfStock,
      low_stock_threshold: Number(lowStockThreshold) || 0,
      weight: weight.trim() ? Number(weight) : null,
      length_cm: lengthCm.trim() ? Number(lengthCm) : null,
      width_cm: widthCm.trim() ? Number(widthCm) : null,
      height_cm: heightCm.trim() ? Number(heightCm) : null,
      requires_shipping: requiresShipping,
      seo_title: seoTitle.trim() || null,
      seo_description: seoDescription.trim() || null,
      images: images.map((img, idx) => ({
        id: img.id,
        image_url: img.image_url,
        alt_text: img.alt_text.trim() || null,
        color: img.color.trim() || null,
        display_order: idx,
        is_primary: img.is_primary,
      })),
      variants: variants.map((v) => ({
        id: v.id,
        title: v.title.trim() || formatVariantTitle(v.attributes),
        sku: v.sku.trim().toUpperCase(),
        attributes: v.attributes,
        price_override: v.price_override.trim() ? Number(v.price_override) : null,
        original_price_override: v.original_price_override.trim()
          ? Number(v.original_price_override)
          : null,
        stock_quantity: Math.max(0, Math.floor(Number(v.stock_quantity) || 0)),
        ...(v.id && v.initial_stock_quantity !== undefined
          ? { initial_stock_quantity: v.initial_stock_quantity }
          : {}),
        is_available: v.is_available,
      })),
    };

    submittingRef.current = true;
    setSubmittingAction(targetStatus);
    let succeeded = false;
    try {
      const endpoint =
        mode === "create" ? "/api/products" : `/api/products/${initialProduct!.id}`;
      const method = mode === "create" ? "POST" : "PATCH";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        product?: Product;
        revalidationWarning?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || "Failed to save product.");
      }

      succeeded = true;
      toast({
        variant: data.revalidationWarning ? "warning" : "success",
        title:
          targetStatus === "published"
            ? "Product published"
            : targetStatus === "archived"
              ? "Product archived"
              : "Draft saved",
        description:
          data.revalidationWarning ||
          (mode === "create"
            ? `"${name.trim()}" has been created and synced to the storefront.`
            : `"${name.trim()}" has been updated and synced live.`),
      });

      setArchiveConfirmOpen(false);
      router.push("/products");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Network error — could not save product. Please check your connection.";
      setArchiveConfirmOpen(false);
      setFormError(msg);
      toast({ variant: "error", title: "Save failed", description: msg });
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } finally {
      submittingRef.current = false;
      if (!succeeded) {
        setSubmittingAction(null);
      }
    }
  }

  return (
    <div className="space-y-6 pb-16">
      {/* Top Action Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/products"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border-subtle bg-bg-primary text-ink-secondary shadow-subtle hover:bg-bg-secondary hover:text-ink-primary"
            aria-label="Back to products"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink-primary">
                {mode === "create" ? "Add New Product" : initialProduct?.name || "Edit Product"}
              </h2>
              {initialProduct ? (
                <ProductStatusBadge status={initialProduct.product_status} size="sm" />
              ) : (
                <Badge variant="warning" size="sm" dot>
                  New Draft
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Complete the sections below and publish when ready for the storefront.
            </p>
          </div>
        </div>

        {canMutate ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              loading={submittingAction === "draft"}
              disabled={submittingAction !== null || uploadingImages}
              onClick={() => void handleSubmitStatus("draft")}
            >
              Save as Draft
            </Button>
            <Button
              variant="primary"
              loading={submittingAction === "published"}
              disabled={submittingAction !== null || uploadingImages}
              onClick={() => void handleSubmitStatus("published")}
            >
              Publish Product
            </Button>
          </div>
        ) : null}
      </div>

      {!canMutate ? (
        <Alert
          variant="info"
          title="Read-only Staff Mode"
          description="Only store owners can create or modify products. Contact the store owner for catalog changes."
        />
      ) : null}

      {categories.length === 0 ? (
        <Alert
          variant="warning"
          title="No categories available"
          description="You must create at least one category before adding products."
          action={
            <Link
              href="/categories"
              className="text-xs font-semibold text-[#92400E] underline underline-offset-2"
            >
              Go to Categories
            </Link>
          }
        />
      ) : null}

      {formError ? (
        <Alert
          variant="error"
          title="Please check your product details"
          description={formError}
          onDismiss={() => setFormError(null)}
        />
      ) : null}

      {/* SECTION A — Basic Information */}
      <Card>
        <CardHeader className="border-b border-border-subtle">
          <CardTitle>A. Basic Information</CardTitle>
          <CardDescription>
            Core product identity, description, taxonomy, tags, specifications, and size guide.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 pt-6">
          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="Product Name" required>
              <Input
                placeholder="e.g. Heavyweight Cotton Overshirt"
                value={name}
                disabled={!canMutate}
                onChange={(e) => handleNameChange(e.target.value)}
              />
            </FormField>

            <FormField
              label="URL Slug"
              required
              hint={`Storefront URL: ${storeUrl}/product/${slug || "your-product-slug"}`}
            >
              <div className="flex items-center gap-2">
                <Input
                  placeholder="heavyweight-cotton-overshirt"
                  value={slug}
                  disabled={!canMutate || slugLocked}
                  onChange={(e) => setSlug(sanitizeSlugDraft(e.target.value))}
                  onBlur={() => setSlug((prev) => slugify(prev))}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={!canMutate}
                  onClick={() => setSlugLocked((prev) => !prev)}
                  title={slugLocked ? "Unlock slug editing" : "Lock slug"}
                  aria-label={slugLocked ? "Unlock slug editing" : "Lock slug"}
                >
                  {slugLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                </Button>
              </div>
            </FormField>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="Category" required>
              <Select
                value={categoryId}
                disabled={!canMutate}
                onChange={(e) => setCategoryId(e.target.value)}
                placeholder="Select a category"
                options={categories.map((cat) => ({
                  value: cat.id,
                  label: cat.is_active ? cat.name : `${cat.name} (Inactive)`,
                }))}
              />
            </FormField>

            <FormField label="Brand (Optional)">
              <Input
                placeholder="e.g. Famous Fashion Hub"
                value={brand}
                disabled={!canMutate}
                onChange={(e) => setBrand(e.target.value)}
              />
            </FormField>
          </div>

          <FormField
            label="Short Description"
            hint="Concise 1–2 line summary displayed near the product title and in quick view."
          >
            <Input
              placeholder="Structured 320 GSM combed cotton overshirt tailored for year-round layering."
              value={shortDescription}
              disabled={!canMutate}
              onChange={(e) => setShortDescription(e.target.value)}
            />
          </FormField>

          <FormField label="Full Description">
            <Textarea
              rows={5}
              placeholder="Write detailed product highlights, fit notes, care instructions, and styling details..."
              value={description}
              disabled={!canMutate}
              onChange={(e) => setDescription(e.target.value)}
            />
          </FormField>

          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="Materials & Care (Optional)">
              <Input
                placeholder="e.g. 100% Organic Cotton · Cold machine wash"
                value={materials}
                disabled={!canMutate}
                onChange={(e) => setMaterials(e.target.value)}
              />
            </FormField>

            <FormField label="Search Tags" hint="Press Enter or comma to add tags (max 25).">
              <div className="space-y-2">
                <div className="flex gap-2">
                  <Input
                    placeholder="minimal, summer, linen..."
                    value={tagInput}
                    disabled={!canMutate}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === ",") {
                        e.preventDefault();
                        addTagFromInput();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!canMutate}
                    onClick={addTagFromInput}
                  >
                    Add
                  </Button>
                </div>
                {tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {tags.map((tag) => (
                      <Badge key={tag} variant="secondary" size="sm" className="pr-1">
                        <span>{tag}</span>
                        {canMutate ? (
                          <button
                            type="button"
                            onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
                            aria-label={`Remove tag ${tag}`}
                            className="ml-1 rounded-full p-0.5 hover:bg-black/10"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        ) : null}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>
            </FormField>
          </div>

          {/* Merchandising flags */}
          <div className="flex flex-wrap gap-6 rounded-md border border-border-subtle bg-bg-secondary/60 p-4">
            <Switch
              checked={isFeatured}
              disabled={!canMutate}
              onCheckedChange={setIsFeatured}
              label="Featured Product"
              description="Highlight in the storefront Featured Collection section."
            />
            <Switch
              checked={isBestseller}
              disabled={!canMutate}
              onCheckedChange={setIsBestseller}
              label="Mark as Bestseller"
              description="Display the Bestseller badge and showcase on homepage."
            />
          </div>

          {/* Specifications Key/Value Rows */}
          <div className="space-y-3 border-t border-border-subtle pt-5">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-ink-primary">Specifications</h4>
                <p className="text-xs text-ink-secondary">
                  Structured key-value details rendered in the product Specifications table.
                </p>
              </div>
              {canMutate ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setSpecs((prev) => [...prev, { clientKey: nextKey("spec"), key: "", value: "" }])
                  }
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                >
                  Add Row
                </Button>
              ) : null}
            </div>

            {specs.length === 0 ? (
              <p className="text-xs text-ink-secondary">No specification rows added yet.</p>
            ) : (
              <div className="space-y-2">
                {specs.map((row) => (
                  <div key={row.clientKey} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                    <Input
                      inputSize="sm"
                      placeholder="Label (e.g. Fabric Weight)"
                      value={row.key}
                      disabled={!canMutate}
                      onChange={(e) =>
                        setSpecs((prev) =>
                          prev.map((s) =>
                            s.clientKey === row.clientKey ? { ...s, key: e.target.value } : s
                          )
                        )
                      }
                    />
                    <Input
                      inputSize="sm"
                      placeholder="Value (e.g. 320 GSM)"
                      value={row.value}
                      disabled={!canMutate}
                      onChange={(e) =>
                        setSpecs((prev) =>
                          prev.map((s) =>
                            s.clientKey === row.clientKey ? { ...s, value: e.target.value } : s
                          )
                        )
                      }
                    />
                    {canMutate ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                          setSpecs((prev) => prev.filter((s) => s.clientKey !== row.clientKey))
                        }
                        aria-label="Remove specification row"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Size Guide Editor */}
          <div className="space-y-3 border-t border-border-subtle pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Switch
                checked={sizeGuideEnabled}
                disabled={!canMutate}
                onCheckedChange={setSizeGuideEnabled}
                label="Include Size Guide"
                description="Enable an interactive measurement chart on the storefront product page."
              />
            </div>

            {sizeGuideEnabled ? (
              <div className="space-y-3 rounded-md border border-border-subtle bg-bg-secondary/50 p-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <FormField label="Measurement Unit" className="w-40">
                    <Input
                      inputSize="sm"
                      value={sizeGuideUnit}
                      disabled={!canMutate}
                      onChange={(e) => setSizeGuideUnit(e.target.value)}
                      placeholder="inches / cm"
                    />
                  </FormField>
                  {canMutate ? (
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSizeGuideHeaders((prev) => [...prev, `Col ${prev.length + 1}`]);
                          setSizeGuideRows((prev) => prev.map((r) => [...r, ""]));
                        }}
                      >
                        + Column
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setSizeGuideRows((prev) => [
                            ...prev,
                            new Array(sizeGuideHeaders.length).fill(""),
                          ])
                        }
                      >
                        + Row
                      </Button>
                    </div>
                  ) : null}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr>
                        {sizeGuideHeaders.map((header, cIdx) => (
                          <th key={cIdx} className="p-1 text-left">
                            <div className="flex items-center gap-1">
                              <Input
                                inputSize="sm"
                                value={header}
                                disabled={!canMutate}
                                onChange={(e) =>
                                  setSizeGuideHeaders((prev) =>
                                    prev.map((h, i) => (i === cIdx ? e.target.value : h))
                                  )
                                }
                              />
                              {canMutate && sizeGuideHeaders.length > 1 ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSizeGuideHeaders((prev) => prev.filter((_, i) => i !== cIdx));
                                    setSizeGuideRows((prev) =>
                                      prev.map((r) => r.filter((_, i) => i !== cIdx))
                                    );
                                  }}
                                  className="text-ink-secondary hover:text-[#DC2626]"
                                  aria-label="Remove column"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              ) : null}
                            </div>
                          </th>
                        ))}
                        <th className="w-8" />
                      </tr>
                    </thead>
                    <tbody>
                      {sizeGuideRows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {sizeGuideHeaders.map((_, cIdx) => (
                            <td key={cIdx} className="p-1">
                              <Input
                                inputSize="sm"
                                value={row[cIdx] ?? ""}
                                disabled={!canMutate}
                                onChange={(e) => updateSizeGuideCell(rIdx, cIdx, e.target.value)}
                              />
                            </td>
                          ))}
                          <td className="p-1 text-right">
                            {canMutate ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setSizeGuideRows((prev) => prev.filter((_, i) => i !== rIdx))
                                }
                                className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-ink-secondary hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                                aria-label="Remove size guide row"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* SECTION B — Product Images */}
      <Card>
        <CardHeader className="border-b border-border-subtle">
          <CardTitle>B. Product Images</CardTitle>
          <CardDescription>
            Upload high-resolution photos directly to Supabase Storage (product-images bucket), link
            each photo to a colour variant, mark one image as primary, and reorder left or right.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-6">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/avif"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) {
                void handleImageFilesUpload(e.target.files);
              }
              e.target.value = "";
            }}
          />

          {/* Colour-linking filter & coverage bar */}
          {availableColors.length > 0 ? (
            <div className="space-y-2.5 rounded-lg border border-border-subtle bg-bg-secondary/50 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink-primary">
                  <Palette className="h-3.5 w-3.5 text-accent" />
                  <span>Link Photos by Colour</span>
                </div>
                <p className="text-[11.5px] text-ink-secondary">
                  Pick a colour below to filter or auto-tag new uploads, or assign a colour on any photo card.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveImageColorFilter("__all__")}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                    activeImageColorFilter === "__all__"
                      ? "border-accent bg-accent text-white shadow-subtle"
                      : "border-border-subtle bg-bg-primary text-ink-primary hover:border-accent/50"
                  }`}
                >
                  <span>All Photos</span>
                  <span className="tabular-nums opacity-80">({images.length})</span>
                </button>

                {availableColors.map((color) => {
                  const key = normalizeColorKey(color) ?? "";
                  const count = colorImageCountMap.get(key) ?? 0;
                  const hex = resolveColorSwatchHex(color);
                  const isActive = normalizeColorKey(activeImageColorFilter) === key;
                  return (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setActiveImageColorFilter(color)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                        isActive
                          ? "border-accent bg-accent text-white shadow-subtle"
                          : count === 0
                            ? "border-[#FCD34D] bg-[#FFFBEB] text-[#92400E] hover:border-[#F59E0B]"
                            : "border-border-subtle bg-bg-primary text-ink-primary hover:border-accent/50"
                      }`}
                    >
                      {hex ? (
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/20"
                          style={{ backgroundColor: hex }}
                        />
                      ) : null}
                      <span>{color}</span>
                      <span className="tabular-nums opacity-85">({count})</span>
                    </button>
                  );
                })}

                {generalImageCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => setActiveImageColorFilter("__general__")}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                      activeImageColorFilter === "__general__"
                        ? "border-accent bg-accent text-white shadow-subtle"
                        : "border-border-subtle bg-bg-primary text-ink-secondary hover:border-accent/50 hover:text-ink-primary"
                    }`}
                  >
                    <span>General</span>
                    <span className="tabular-nums opacity-80">({generalImageCount})</span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : images.length > 0 ? (
            <div className="flex items-center gap-2 rounded-md border border-border-subtle bg-bg-secondary/40 px-3 py-2 text-xs text-ink-secondary">
              <Palette className="h-3.5 w-3.5 shrink-0 text-accent" />
              <span>
                Tip: Add a <strong>Color</strong> option in <strong>Section D (Variants)</strong>{" "}
                below to pick from a colour dropdown on every photo, or type a colour name directly
                on any photo card.
              </span>
            </div>
          ) : null}

          {canMutate ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-[#CFD4DF] bg-bg-secondary/60 p-4">
              <div className="flex items-center gap-3">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border-subtle bg-bg-primary text-ink-secondary">
                  {uploadingImages ? (
                    <Loader2 className="h-5 w-5 animate-spin text-accent" />
                  ) : (
                    <Upload className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <p className="text-sm font-medium text-ink-primary">
                    {uploadingImages
                      ? `Uploading product images (${uploadProgress}%)...`
                      : activeUploadColor
                        ? `Upload photos for "${activeUploadColor}" (auto-linked)`
                        : "Upload one or more product images"}
                  </p>
                  <p className="text-xs text-ink-secondary">
                    JPG, PNG, WebP, or AVIF · Max 5 MB per file · Recommended 4:5 portrait ratio
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingImages}
                  onClick={() => fileInputRef.current?.click()}
                  leftIcon={<Upload className="h-3.5 w-3.5" />}
                >
                  Select Files
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={uploadingImages}
                  onClick={() => setShowUrlBox((prev) => !prev)}
                  leftIcon={<Link2 className="h-3.5 w-3.5" />}
                >
                  Add by URL
                </Button>
              </div>
            </div>
          ) : null}

          {showUrlBox && canMutate ? (
            <div className="flex items-center gap-2">
              <Input
                inputSize="sm"
                placeholder="https://images.unsplash.com/..."
                value={manualImageUrl}
                onChange={(e) => setManualImageUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addManualImageUrl();
                  }
                }}
              />
              <Button type="button" size="sm" onClick={addManualImageUrl}>
                Add Image
              </Button>
            </div>
          ) : null}

          {imageError ? (
            <Alert variant="error" description={imageError} onDismiss={() => setImageError(null)} />
          ) : null}

          {images.length === 0 ? (
            <p className="text-xs text-ink-secondary">
              No product images added yet. Upload at least one clean photo for the storefront card.
            </p>
          ) : visibleImages.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-bg-secondary/40 p-4 text-xs text-ink-secondary">
              <span>
                No photos are linked to{" "}
                <strong className="text-ink-primary">
                  {activeImageColorFilter === "__general__"
                    ? "General (All colours)"
                    : activeImageColorFilter}
                </strong>{" "}
                yet. Upload new files above or view all photos to link an existing photo.
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setActiveImageColorFilter("__all__")}
              >
                Show All Photos ({images.length})
              </Button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {visibleImages.map((img) => {
                const realIdx = images.findIndex((item) => item.clientKey === img.clientKey);
                const imgColorTrimmed = img.color.trim();
                const imgColorKey = normalizeColorKey(imgColorTrimmed);
                const matchedAvailableColor = imgColorKey
                  ? availableColors.find((c) => normalizeColorKey(c) === imgColorKey) ?? null
                  : null;
                const selectValue = matchedAvailableColor ?? imgColorTrimmed;
                const swatchHex = resolveColorSwatchHex(imgColorTrimmed);

                const colorSelectOptions = [
                  ...availableColors.map((c) => ({ value: c, label: c })),
                  ...(imgColorTrimmed && !matchedAvailableColor
                    ? [{ value: imgColorTrimmed, label: `${imgColorTrimmed} (custom)` }]
                    : []),
                ];

                return (
                  <div
                    key={img.clientKey}
                    className="flex flex-col overflow-hidden rounded-lg border border-border-subtle bg-bg-primary"
                  >
                    <div className="relative aspect-[4/5] w-full bg-bg-secondary">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={img.image_url}
                        alt={img.alt_text || `Product image ${realIdx + 1}`}
                        className="h-full w-full object-cover"
                      />
                      {img.is_primary ? (
                        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-[#111318] px-2 py-0.5 text-[10.5px] font-semibold text-white">
                          <Star className="h-3 w-3 fill-current" />
                          Primary
                        </span>
                      ) : null}
                      {imgColorTrimmed ? (
                        <span className="absolute right-2 top-2 inline-flex max-w-[60%] items-center gap-1.5 rounded-full border border-border-subtle bg-white/95 px-2 py-0.5 text-[10.5px] font-semibold text-ink-primary shadow-subtle backdrop-blur-sm">
                          {swatchHex ? (
                            <span
                              aria-hidden="true"
                              className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/20"
                              style={{ backgroundColor: swatchHex }}
                            />
                          ) : null}
                          <span className="truncate">{imgColorTrimmed}</span>
                        </span>
                      ) : null}
                    </div>
                    <div className="space-y-2 p-2.5">
                      <div className="space-y-1">
                        <label className="block text-[10.5px] font-semibold uppercase tracking-[0.04em] text-ink-secondary">
                          Linked Colour
                        </label>
                        {availableColors.length > 0 ? (
                          <Select
                            selectSize="sm"
                            aria-label={`Linked colour for image ${realIdx + 1}`}
                            value={selectValue}
                            disabled={!canMutate}
                            placeholder="All colours (General)"
                            options={colorSelectOptions}
                            onChange={(e) =>
                              setImages((prev) =>
                                prev.map((item) =>
                                  item.clientKey === img.clientKey
                                    ? { ...item, color: e.target.value }
                                    : item
                                )
                              )
                            }
                          />
                        ) : (
                          <Input
                            inputSize="sm"
                            aria-label={`Linked colour for image ${realIdx + 1}`}
                            placeholder="All colours (or e.g. Black)"
                            value={img.color}
                            disabled={!canMutate}
                            onChange={(e) =>
                              setImages((prev) =>
                                prev.map((item) =>
                                  item.clientKey === img.clientKey
                                    ? { ...item, color: e.target.value }
                                    : item
                                )
                              )
                            }
                          />
                        )}
                      </div>

                      <Input
                        inputSize="sm"
                        placeholder="Alt text"
                        value={img.alt_text}
                        disabled={!canMutate}
                        onChange={(e) =>
                          setImages((prev) =>
                            prev.map((item) =>
                              item.clientKey === img.clientKey
                                ? { ...item, alt_text: e.target.value }
                                : item
                            )
                          )
                        }
                      />
                      {canMutate ? (
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-7 w-7"
                              disabled={realIdx <= 0}
                              onClick={() => moveImage(realIdx, -1)}
                              aria-label="Move image left"
                            >
                              <ChevronLeft className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-7 w-7"
                              disabled={realIdx === -1 || realIdx >= images.length - 1}
                              onClick={() => moveImage(realIdx, 1)}
                              aria-label="Move image right"
                            >
                              <ChevronRight className="h-3.5 w-3.5" />
                            </Button>
                          </div>

                          <div className="flex items-center gap-1">
                            {!img.is_primary ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                onClick={() => setPrimaryImage(img.clientKey)}
                              >
                                Set Primary
                              </Button>
                            ) : null}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-[#DC2626] hover:bg-[#FEF2F2]"
                              onClick={() => removeImage(img.clientKey)}
                              aria-label="Remove image"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* SECTION C — Pricing */}
      <Card>
        <CardHeader className="border-b border-border-subtle">
          <CardTitle>C. Pricing</CardTitle>
          <CardDescription>
            {canMutate
              ? "Configure storefront selling price, optional compare-at MRP, and private owner cost."
              : "Storefront selling price and optional compare-at MRP."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-6">
          <div className={canMutate ? "grid gap-4 md:grid-cols-3" : "grid gap-4 md:grid-cols-2"}>
            <FormField label={`Selling Price (${currency})`} required>
              <Input
                type="number"
                min="0"
                step="0.01"
                placeholder="1499"
                value={sellingPrice}
                disabled={!canMutate}
                onChange={(e) => setSellingPrice(e.target.value)}
              />
            </FormField>

            <FormField
              label={`Original / MRP Price (${currency})`}
              hint="Must be greater than or equal to selling price to display a discount."
            >
              <Input
                type="number"
                min="0"
                step="0.01"
                placeholder="1999"
                value={originalPrice}
                disabled={!canMutate}
                onChange={(e) => setOriginalPrice(e.target.value)}
              />
            </FormField>

            {canMutate ? (
              <FormField
                label={`Cost Price (${currency}) — Owner Only`}
                hint="Private column. Never exposed on storefront APIs or public views."
              >
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="650"
                  value={costPrice}
                  onChange={(e) => setCostPrice(e.target.value)}
                />
              </FormField>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-6 rounded-md border border-border-subtle bg-bg-secondary/60 px-4 py-3 text-xs">
            <div>
              <span className="text-ink-secondary">Customer Discount: </span>
              <span className="font-semibold tabular-nums text-ink-primary">
                {discountPercent > 0 ? `${discountPercent}% OFF` : "None"}
              </span>
            </div>
            {canMutate ? (
              <>
                <div>
                  <span className="text-ink-secondary">Unit Profit: </span>
                  <span className="font-semibold tabular-nums text-ink-primary">
                    {profitAmount != null ? formatCurrency(profitAmount, currency) : "—"}
                  </span>
                </div>
                <div>
                  <span className="text-ink-secondary">Gross Margin: </span>
                  <span className="font-semibold tabular-nums text-ink-primary">
                    {marginPercent != null ? `${marginPercent}%` : "—"}
                  </span>
                </div>
              </>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* SECTION D — Product Variants */}
      <Card>
        <CardHeader className="border-b border-border-subtle">
          <CardTitle>D. Product Variants</CardTitle>
          <CardDescription>
            Build options for any category (Clothing sizes &amp; colors, Electronics storage, or
            custom attributes). Editing preserves existing variant IDs and stock quantities.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6 pt-6">
          {/* Option Groups Builder */}
          {canMutate ? (
            <div className="space-y-4 rounded-lg border border-border-subtle bg-bg-secondary/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.05em] text-ink-secondary">
                  Quick Option Presets
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {OPTION_PRESETS.map((preset) => (
                    <Button
                      key={preset.label}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => applyPreset(preset.groups)}
                    >
                      {preset.label}
                    </Button>
                  ))}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={addOptionGroup}
                    leftIcon={<Plus className="h-3.5 w-3.5" />}
                  >
                    Custom Option
                  </Button>
                </div>
              </div>

              {optionGroups.length > 0 ? (
                <div className="space-y-3">
                  {optionGroups.map((group) => (
                    <div
                      key={group.clientKey}
                      className="rounded-md border border-border-subtle bg-bg-primary p-3"
                    >
                      <div className="grid gap-2 sm:grid-cols-[200px_1fr_auto]">
                        <Input
                          inputSize="sm"
                          placeholder="Option Name (e.g. Size)"
                          value={group.name}
                          onChange={(e) =>
                            setOptionGroups((prev) =>
                              prev.map((g) =>
                                g.clientKey === group.clientKey
                                  ? { ...g, name: e.target.value }
                                  : g
                              )
                            )
                          }
                        />
                        <div className="flex gap-2">
                          <Input
                            inputSize="sm"
                            placeholder="Add values (comma or Enter, e.g. S, M, L)"
                            value={group.draftValue}
                            onChange={(e) =>
                              setOptionGroups((prev) =>
                                prev.map((g) =>
                                  g.clientKey === group.clientKey
                                    ? { ...g, draftValue: e.target.value }
                                    : g
                                )
                              )
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === ",") {
                                e.preventDefault();
                                addOptionValue(group.clientKey);
                              }
                            }}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => addOptionValue(group.clientKey)}
                          >
                            Add
                          </Button>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-[#DC2626]"
                          onClick={() =>
                            setOptionGroups((prev) =>
                              prev.filter((g) => g.clientKey !== group.clientKey)
                            )
                          }
                          aria-label="Remove option group"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>

                      {group.values.length > 0 ? (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {group.values.map((val) => (
                            <Badge key={val} variant="accent" size="sm" className="pr-1">
                              <span>{val}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setOptionGroups((prev) =>
                                    prev.map((g) =>
                                      g.clientKey === group.clientKey
                                        ? { ...g, values: g.values.filter((v) => v !== val) }
                                        : g
                                    )
                                  )
                                }
                                className="ml-1 rounded-full p-0.5 hover:bg-black/10"
                                aria-label={`Remove ${val}`}
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </Badge>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={generateVariantMatrix}
                      leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                    >
                      Generate Variant Matrix
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Duplicate validation alert */}
          {duplicateCheck.duplicateSkus.length > 0 ||
          duplicateCheck.duplicateFingerprints.length > 0 ? (
            <Alert
              variant="error"
              icon={<AlertCircle className="h-4 w-4" />}
              title="Duplicate variant conflict detected"
              description={[
                duplicateCheck.duplicateSkus.length > 0
                  ? `Duplicate SKUs: ${duplicateCheck.duplicateSkus.join(", ")}`
                  : "",
                duplicateCheck.duplicateFingerprints.length > 0
                  ? `Duplicate option combinations: ${duplicateCheck.duplicateFingerprints.join(", ")}`
                  : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            />
          ) : null}

          {/* Variant Rows Table */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-ink-primary">
                Variants ({variants.length})
              </p>
              {canMutate ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addManualVariantRow}
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                >
                  Add Variant Row
                </Button>
              ) : null}
            </div>

            <div className="overflow-x-auto rounded-lg border border-border-subtle">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-border-subtle bg-bg-secondary text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-secondary">
                  <tr>
                    <th className="px-3 py-2.5">Variant Title &amp; Options</th>
                    <th className="px-3 py-2.5">SKU</th>
                    <th className="px-3 py-2.5">Price Override</th>
                    <th className="px-3 py-2.5">MRP Override</th>
                    <th className="px-3 py-2.5">Stock Qty</th>
                    <th className="px-3 py-2.5">Available</th>
                    {canMutate ? <th className="px-3 py-2.5 text-right">Remove</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle bg-bg-primary">
                  {variants.map((variant) => {
                    const attrEntries = Object.entries(variant.attributes);
                    const variantColor = getVariantColorValue(variant.attributes);
                    const variantColorKey = normalizeColorKey(variantColor);
                    const linkedPhotoUrl = variantColorKey
                      ? colorPreviewUrlMap.get(variantColorKey) ?? null
                      : null;

                    return (
                      <tr key={variant.clientKey} className="align-top">
                        <td className="min-w-[220px] px-3 py-3">
                          <div className="flex items-start gap-2.5">
                            {variantColor && linkedPhotoUrl ? (
                              <div
                                title={`Linked photo for ${variantColor}`}
                                className="h-10 w-8 shrink-0 overflow-hidden rounded border border-border-subtle bg-bg-secondary"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={linkedPhotoUrl}
                                  alt={`${variantColor} variant photo`}
                                  className="h-full w-full object-cover"
                                />
                              </div>
                            ) : null}
                            <div className="min-w-0 flex-1">
                              <Input
                                inputSize="sm"
                                value={variant.title}
                                disabled={!canMutate}
                                placeholder="e.g. Black / M"
                                onChange={(e) =>
                                  setVariants((prev) =>
                                    prev.map((v) =>
                                      v.clientKey === variant.clientKey
                                        ? { ...v, title: e.target.value }
                                        : v
                                    )
                                  )
                                }
                              />
                              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                {attrEntries.map(([k, val]) => (
                                  <Badge key={k} variant="outline" size="sm" className="pr-1">
                                    <span className="text-ink-secondary">{k}:</span>&nbsp;{val}
                                    {canMutate ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          removeAttributeFromVariant(variant.clientKey, k)
                                        }
                                        className="ml-1 hover:text-[#DC2626]"
                                        aria-label={`Remove attribute ${k}`}
                                      >
                                        <X className="h-2.5 w-2.5" />
                                      </button>
                                    ) : null}
                                  </Badge>
                                ))}
                                {variantColor && !linkedPhotoUrl && images.length > 0 ? (
                                  <span className="rounded bg-[#FFFBEB] px-1.5 py-0.5 text-[10.5px] font-medium text-[#B45309]">
                                    No colour photo
                                  </span>
                                ) : null}
                                {canMutate ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditingAttrRowKey(
                                        editingAttrRowKey === variant.clientKey
                                          ? null
                                          : variant.clientKey
                                      )
                                    }
                                    className="text-[11px] font-medium text-accent hover:underline"
                                  >
                                    + Option
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          </div>

                          {editingAttrRowKey === variant.clientKey ? (
                            <div className="mt-2 flex items-center gap-1.5">
                              <Input
                                inputSize="sm"
                                placeholder="Key (e.g. Size)"
                                value={newAttrKey}
                                onChange={(e) => setNewAttrKey(e.target.value)}
                              />
                              <Input
                                inputSize="sm"
                                placeholder="Value (e.g. XL)"
                                value={newAttrVal}
                                onChange={(e) => setNewAttrVal(e.target.value)}
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => addAttributeToVariant(variant.clientKey)}
                              >
                                Set
                              </Button>
                            </div>
                          ) : null}
                        </td>

                        <td className="min-w-[160px] px-3 py-3">
                          <Input
                            inputSize="sm"
                            className="font-mono uppercase"
                            value={variant.sku}
                            disabled={!canMutate}
                            onChange={(e) => {
                              defaultVariantSkuEditedRef.current = true;
                              setVariants((prev) =>
                                prev.map((v) =>
                                  v.clientKey === variant.clientKey
                                    ? { ...v, sku: e.target.value.toUpperCase() }
                                    : v
                                )
                              );
                            }}
                          />
                        </td>

                        <td className="min-w-[125px] px-3 py-3">
                          <Input
                            inputSize="sm"
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="Base price"
                            value={variant.price_override}
                            disabled={!canMutate}
                            onChange={(e) =>
                              setVariants((prev) =>
                                prev.map((v) =>
                                  v.clientKey === variant.clientKey
                                    ? { ...v, price_override: e.target.value }
                                    : v
                                )
                              )
                            }
                          />
                        </td>

                        <td className="min-w-[125px] px-3 py-3">
                          <Input
                            inputSize="sm"
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="Base MRP"
                            value={variant.original_price_override}
                            disabled={!canMutate}
                            onChange={(e) =>
                              setVariants((prev) =>
                                prev.map((v) =>
                                  v.clientKey === variant.clientKey
                                    ? { ...v, original_price_override: e.target.value }
                                    : v
                                )
                              )
                            }
                          />
                        </td>

                        <td className="w-[105px] px-3 py-3">
                          <Input
                            inputSize="sm"
                            type="number"
                            min="0"
                            step="1"
                            className="tabular-nums"
                            value={variant.stock_quantity}
                            disabled={!canMutate}
                            onChange={(e) =>
                              setVariants((prev) =>
                                prev.map((v) =>
                                  v.clientKey === variant.clientKey
                                    ? { ...v, stock_quantity: e.target.value }
                                    : v
                                )
                              )
                            }
                          />
                        </td>

                        <td className="px-3 py-4">
                          <Switch
                            size="sm"
                            checked={variant.is_available}
                            disabled={!canMutate}
                            onCheckedChange={(checked) =>
                              setVariants((prev) =>
                                prev.map((v) =>
                                  v.clientKey === variant.clientKey
                                    ? { ...v, is_available: checked }
                                    : v
                                )
                              )
                            }
                            aria-label={`Toggle availability for ${variant.title}`}
                          />
                        </td>

                        {canMutate ? (
                          <td className="px-3 py-3 text-right">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              disabled={variants.length <= 1}
                              onClick={() =>
                                setVariants((prev) =>
                                  prev.filter((v) => v.clientKey !== variant.clientKey)
                                )
                              }
                              className="h-8 w-8 text-[#DC2626] hover:bg-[#FEF2F2]"
                              aria-label={`Remove variant ${variant.title}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* SECTION E — Inventory & SECTION F — Shipping */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="border-b border-border-subtle">
            <CardTitle>E. Inventory</CardTitle>
            <CardDescription>
              SKU prefix, stock tracking rules, and low-stock alert threshold.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pt-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Base SKU" required>
                <Input
                  className="font-mono uppercase"
                  placeholder="FFH-OVERSHIRT"
                  value={baseSku}
                  disabled={!canMutate}
                  onChange={(e) => {
                    const nextBase = e.target.value.toUpperCase();
                    baseSkuManuallyEditedRef.current = true;
                    setBaseSku(nextBase);
                    if (mode === "create" && !defaultVariantSkuEditedRef.current && nextBase.trim()) {
                      setVariants((prev) => {
                        if (prev.length !== 1 || prev[0]!.id) return prev;
                        return [{ ...prev[0]!, sku: `${nextBase.trim()}-DEF` }];
                      });
                    }
                  }}
                />
              </FormField>

              <FormField label="Low-Stock Threshold" hint="Triggers alerts when stock ≤ value.">
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={lowStockThreshold}
                  disabled={!canMutate}
                  onChange={(e) => setLowStockThreshold(e.target.value)}
                />
              </FormField>
            </div>

            <div className="space-y-3 pt-1">
              <Switch
                checked={trackInventory}
                disabled={!canMutate}
                onCheckedChange={setTrackInventory}
                label="Track Inventory"
                description="Automatically deduct variant stock on checkout and restore on cancellation."
              />
              <Switch
                checked={continueSellingOutOfStock}
                disabled={!canMutate}
                onCheckedChange={setContinueSellingOutOfStock}
                label="Continue Selling When Out of Stock"
                description="Allow backorders when variant stock reaches 0 (default OFF)."
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-border-subtle">
            <CardTitle>F. Shipping Information</CardTitle>
            <CardDescription>
              Physical dimensions and delivery requirement for fulfillment planning.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pt-6">
            <Switch
              checked={requiresShipping}
              disabled={!canMutate}
              onCheckedChange={setRequiresShipping}
              label="This product requires physical shipping"
              description="Uncheck for digital items or in-store pickup only."
            />

            {requiresShipping ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Weight (kg)">
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.45"
                    value={weight}
                    disabled={!canMutate}
                    onChange={(e) => setWeight(e.target.value)}
                  />
                </FormField>
                <FormField label="Length (cm)">
                  <Input
                    type="number"
                    min="0"
                    step="0.1"
                    placeholder="32"
                    value={lengthCm}
                    disabled={!canMutate}
                    onChange={(e) => setLengthCm(e.target.value)}
                  />
                </FormField>
                <FormField label="Width (cm)">
                  <Input
                    type="number"
                    min="0"
                    step="0.1"
                    placeholder="24"
                    value={widthCm}
                    disabled={!canMutate}
                    onChange={(e) => setWidthCm(e.target.value)}
                  />
                </FormField>
                <FormField label="Height (cm)">
                  <Input
                    type="number"
                    min="0"
                    step="0.1"
                    placeholder="4"
                    value={heightCm}
                    disabled={!canMutate}
                    onChange={(e) => setHeightCm(e.target.value)}
                  />
                </FormField>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {/* SECTION G — Search Engine Information */}
      <Card>
        <CardHeader className="border-b border-border-subtle">
          <CardTitle>G. Search Engine Information (SEO)</CardTitle>
          <CardDescription>
            Customize how this product appears in search engine listings and social previews.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 pt-6 lg:grid-cols-2">
          <div className="space-y-4">
            <FormField label="SEO Title" hint={`${seoTitle.length}/160 characters`}>
              <Input
                maxLength={160}
                placeholder={name || "Product title"}
                value={seoTitle}
                disabled={!canMutate}
                onChange={(e) => setSeoTitle(e.target.value)}
              />
            </FormField>
            <FormField label="SEO Meta Description" hint={`${seoDescription.length}/320 characters`}>
              <Textarea
                rows={3}
                maxLength={320}
                placeholder={shortDescription || "Concise summary for search engines..."}
                value={seoDescription}
                disabled={!canMutate}
                onChange={(e) => setSeoDescription(e.target.value)}
              />
            </FormField>
          </div>

          <div className="rounded-lg border border-border-subtle bg-bg-secondary/60 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-secondary">
              Search Preview
            </p>
            <p className="mt-2 truncate text-xs text-[#15803D]">
              {storeUrl}/product/{slug || "product-slug"}
            </p>
            <p className="mt-1 truncate text-base font-medium text-[#1D4ED8]">
              {seoTitle.trim() || name.trim() || "Product Title"} — Famous Fashion Hub
            </p>
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-secondary">
              {seoDescription.trim() ||
                shortDescription.trim() ||
                description.trim() ||
                "Add a meta description to improve organic search click-through rates."}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* SECTION H — Publishing */}
      {canMutate ? (
        <Card>
          <CardHeader className="border-b border-border-subtle">
            <CardTitle>H. Publishing</CardTitle>
            <CardDescription>
              Save progress as a draft, publish live to the Famous Fashion Hub storefront, or archive to hide
              from customers.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              {mode === "edit" && initialProduct?.product_status !== "archived" ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={submittingAction !== null}
                  onClick={() => setArchiveConfirmOpen(true)}
                  leftIcon={<Archive className="h-4 w-4 text-[#B45309]" />}
                >
                  Archive Product
                </Button>
              ) : null}
              <Link
                href="/products"
                className="text-sm font-medium text-ink-secondary hover:text-ink-primary"
              >
                Cancel
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                loading={submittingAction === "draft"}
                disabled={submittingAction !== null || uploadingImages}
                onClick={() => void handleSubmitStatus("draft")}
              >
                Save as Draft
              </Button>
              <Button
                type="button"
                variant="primary"
                loading={submittingAction === "published"}
                disabled={submittingAction !== null || uploadingImages}
                onClick={() => void handleSubmitStatus("published")}
              >
                Publish Product
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <ConfirmDialog
        open={archiveConfirmOpen}
        onClose={() => setArchiveConfirmOpen(false)}
        onConfirm={() => handleSubmitStatus("archived")}
        tone="danger"
        loading={submittingAction === "archived"}
        title="Archive this product?"
        description="Archiving hides this product from the live Famous Fashion Hub storefront immediately while preserving order history."
        confirmLabel="Archive Product"
      />
    </div>
  );
}
