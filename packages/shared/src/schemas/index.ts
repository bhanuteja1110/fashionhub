import { z } from "zod";
import {
  DEFAULT_COUNTRY_DIAL_CODE,
  validatePhoneWithCountryCode,
} from "../domain/phone";
import {
  CHECKOUT_EMAIL_REGEX,
  isIndiaCountry,
  validateIndianMobileNumber,
  validateIndianPinCode,
} from "../domain/checkout";

// -----------------------------------------------------------------------------
// Reusable Primitives
// -----------------------------------------------------------------------------

const uuidSchema = z.string().uuid("Invalid identifier.");

const optionalTrimmedString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null));

// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_REGEX = /[\u0000-\u001f\u007f]/;
const SINGLE_LEADING_SLASH_PATH_REGEX = /^\/(?![/\\])/;

/**
 * Returns true only for safe http(s) URLs or single-leading-slash relative paths.
 * Strictly rejects `javascript:`, `data:`, `vbscript:`, protocol-relative `//`,
 * backslash tricks (`/\evil.com`), and control characters.
 */
export function isSafeUrlOrPath(raw: string): boolean {
  const val = raw.trim();
  if (!val || CONTROL_CHAR_REGEX.test(val) || val.includes("\\")) {
    return false;
  }

  if (val.startsWith("/")) {
    if (!SINGLE_LEADING_SLASH_PATH_REGEX.test(val)) return false;
    if (/^\/(?:%2f|%5c)/i.test(val)) return false;
    return true;
  }

  try {
    const parsed = new URL(val);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Hardened open-redirect guard for auth callback `?next=` targets.
 * Permits only same-origin relative paths starting with a single `/` and
 * strictly blocks `//evil.com`, `/\evil.com`, encoded slashes, control chars,
 * and external origins.
 */
export function sanitizeRedirectPath(
  rawNext: string | null | undefined,
  fallback = "/"
): string {
  if (typeof rawNext !== "string" || rawNext.length === 0) {
    return fallback;
  }
  if (CONTROL_CHAR_REGEX.test(rawNext) || rawNext.includes("\\")) {
    return fallback;
  }
  if (!SINGLE_LEADING_SLASH_PATH_REGEX.test(rawNext)) {
    return fallback;
  }
  if (/^\/(?:%2f|%5c)/i.test(rawNext)) {
    return fallback;
  }

  try {
    const resolved = new URL(rawNext, "https://famousfashionhub.local");
    if (resolved.origin !== "https://famousfashionhub.local") {
      return fallback;
    }
    return rawNext;
  } catch {
    return fallback;
  }
}

export const safeHrefSchema = z
  .string()
  .trim()
  .min(1, "Link URL or path is required.")
  .max(200, "Link URL or path is too long.")
  .refine(isSafeUrlOrPath, {
    message: "Must be a valid http(s) URL or relative path starting with '/'.",
  });

export const optionalSafeHrefSchema = z
  .string()
  .trim()
  .max(200, "Link URL or path is too long.")
  .optional()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null))
  .refine((val) => val === null || isSafeUrlOrPath(val), {
    message: "Must be a valid http(s) URL or relative path starting with '/'.",
  });

export const safeImageUrlSchema = z
  .string()
  .trim()
  .min(1, "Image URL is required.")
  .max(2048, "Image URL is too long.")
  .refine(isSafeUrlOrPath, {
    message: "Image URL must be a valid http(s) URL or relative path starting with '/'.",
  });

const optionalUrlSchema = z
  .string()
  .trim()
  .max(2048, "URL is too long.")
  .optional()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null))
  .refine((val) => val === null || isSafeUrlOrPath(val), {
    message: "Must be a valid http(s) URL or relative path starting with '/'.",
  });

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const hexColorRegex = /^#[0-9A-Fa-f]{6}$/;
const phoneRegex = /^(?=([^\d]*\d){7,15}[^\d]*$)[+]?[\d\s\-()]{7,20}$/;

export const nonNegativeMoneySchema = z.coerce
  .number({ invalid_type_error: "Must be a valid number." })
  .finite("Must be a finite amount.")
  .min(0, "Amount cannot be negative.")
  .transform((val) => Math.round(val * 100) / 100);

export const positiveMoneySchema = z.coerce
  .number({ invalid_type_error: "Must be a valid number." })
  .finite("Must be a finite amount.")
  .positive("Amount must be greater than zero.")
  .transform((val) => Math.round(val * 100) / 100);

export const userRoleSchema = z.enum(["customer", "owner", "staff"]);
export const productStatusSchema = z.enum(["draft", "published", "archived"]);
export const orderStatusSchema = z.enum([
  "pending",
  "confirmed",
  "processing",
  "packed",
  "shipped",
  "delivered",
  "cancelled",
]);
export const paymentMethodSchema = z.enum(["cod", "razorpay"]);
export const paymentStatusSchema = z.enum([
  "unpaid",
  "pending",
  "partially_paid",
  "paid",
  "failed",
  "refunded",
]);
export const discountTypeSchema = z.enum(["percentage", "fixed"]);

// -----------------------------------------------------------------------------
// Authentication & Profile Schemas
// -----------------------------------------------------------------------------

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

export const signupSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters.")
      .max(120, "Full name is too long."),
    email: z.string().trim().toLowerCase().email("Enter a valid email address."),
    phone: z
      .string()
      .trim()
      .optional()
      .nullable()
      .transform((val) => (val && val.length > 0 ? val : null))
      .refine((val) => val === null || phoneRegex.test(val), {
        message: "Enter a valid phone number.",
      }),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(128, "Password is too long."),
    confirm_password: z.string().optional(),
  })
  .refine(
    (data) =>
      data.confirm_password === undefined ||
      data.password === data.confirm_password,
    {
      message: "Passwords do not match.",
      path: ["confirm_password"],
    }
  );

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
});

export const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(128, "Password is too long."),
    confirm_password: z.string(),
  })
  .refine((data) => data.password === data.confirm_password, {
    message: "Passwords do not match.",
    path: ["confirm_password"],
  });

export const phoneOtpRequestSchema = z
  .object({
    country_code: z.string().trim().default(DEFAULT_COUNTRY_DIAL_CODE),
    phone: z.string().trim().min(1, "Mobile number is required."),
  })
  .superRefine((data, ctx) => {
    const result = validatePhoneWithCountryCode(data.phone, data.country_code);
    if (!result.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["phone"],
        message: result.message,
      });
    }
  });

const optionalContactEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .optional()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null))
  .refine((val) => val === null || z.string().email().safeParse(val).success, {
    message: "Enter a valid email address.",
  });

export const phoneSignupOtpRequestSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters.")
      .max(120, "Full name is too long."),
    country_code: z.string().trim().default(DEFAULT_COUNTRY_DIAL_CODE),
    phone: z.string().trim().min(1, "Mobile number is required."),
    email: optionalContactEmailSchema,
  })
  .superRefine((data, ctx) => {
    const result = validatePhoneWithCountryCode(data.phone, data.country_code);
    if (!result.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["phone"],
        message: result.message,
      });
    }
  });

export const phoneOtpVerifySchema = z.object({
  token: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit verification code."),
});

export const profileUpdateSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(120, "Full name is too long."),
  email: optionalContactEmailSchema,
  phone: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null))
    .refine((val) => val === null || phoneRegex.test(val), {
      message: "Enter a valid phone number.",
    }),
  avatar_url: optionalUrlSchema,
});

export const updateUserRoleSchema = z.object({
  user_id: uuidSchema,
  role: userRoleSchema,
});

// -----------------------------------------------------------------------------
// Address Schemas
// -----------------------------------------------------------------------------

const baseAddressObjectSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Recipient name is required.")
    .max(120),
  phone: z
    .string()
    .trim()
    .regex(phoneRegex, "Enter a valid contact phone number."),
  address_line_1: z
    .string()
    .trim()
    .min(3, "Address line 1 is required.")
    .max(200),
  address_line_2: optionalTrimmedString(200),
  locality: optionalTrimmedString(120),
  city: z.string().trim().min(2, "City is required.").max(100),
  state: z.string().trim().min(2, "State is required.").max(100),
  postal_code: z
    .string()
    .trim()
    .min(4, "Postal / PIN code is required.")
    .max(16),
  country: z.string().trim().min(2).max(80).default("India"),
  is_default: z.boolean().optional().default(false),
});

function applyIndiaAddressRefinements<
  T extends { phone: string; postal_code: string; country?: string | null },
>(data: T, ctx: z.RefinementCtx): void {
  if (!isIndiaCountry(data.country)) {
    return;
  }

  const pinResult = validateIndianPinCode(data.postal_code);
  if (!pinResult.valid) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["postal_code"],
      message: pinResult.message,
    });
  }

  const trimmedPhone = data.phone.trim();
  const isIndiaPhone =
    !trimmedPhone.startsWith("+") || trimmedPhone.startsWith("+91");
  if (isIndiaPhone) {
    const phoneResult = validateIndianMobileNumber(trimmedPhone);
    if (!phoneResult.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["phone"],
        message: phoneResult.message,
      });
    }
  }
}

export const addressSchema = baseAddressObjectSchema.superRefine(
  applyIndiaAddressRefinements
);

export const shippingAddressSnapshotSchema = baseAddressObjectSchema
  .omit({ is_default: true })
  .superRefine(applyIndiaAddressRefinements);

export const checkoutContactStepSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Enter your full name.")
    .max(120, "Full name must be 120 characters or fewer."),
  phone: z
    .string()
    .trim()
    .superRefine((value, ctx) => {
      const result = validateIndianMobileNumber(value);
      if (!result.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: result.message,
        });
      }
    }),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Enter your email address.")
    .max(254, "Email address is too long.")
    .refine((value) => CHECKOUT_EMAIL_REGEX.test(value), {
      message: "Enter a valid email address.",
    }),
});

export const checkoutDeliveryStepSchema = z
  .object({
    house_number: z
      .string()
      .trim()
      .min(1, "Enter your house, flat, or building number.")
      .max(100, "House / flat details must be 100 characters or fewer."),
    street_area: z
      .string()
      .trim()
      .min(3, "Enter your street, road, or area.")
      .max(150, "Street / area must be 150 characters or fewer."),
    landmark: z
      .string()
      .trim()
      .max(150, "Landmark must be 150 characters or fewer.")
      .optional()
      .default(""),
    city: z
      .string()
      .trim()
      .min(2, "Enter your city.")
      .max(100, "City must be 100 characters or fewer."),
    state: z
      .string()
      .trim()
      .min(2, "Enter your state.")
      .max(100, "State must be 100 characters or fewer."),
    postal_code: z
      .string()
      .trim()
      .min(4, "Enter your PIN / postal code.")
      .max(16, "PIN / postal code is too long."),
    country: z
      .string()
      .trim()
      .min(2, "Enter your country.")
      .max(80)
      .default("India"),
  })
  .superRefine((data, ctx) => {
    if (isIndiaCountry(data.country)) {
      const pinResult = validateIndianPinCode(data.postal_code);
      if (!pinResult.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["postal_code"],
          message: pinResult.message,
        });
      }
    }
  });

// -----------------------------------------------------------------------------
// Category Schemas
// -----------------------------------------------------------------------------

export const categorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Category name must be at least 2 characters.")
    .max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(slugRegex, "Slug must use lowercase letters, numbers, and hyphens."),
  description: optionalTrimmedString(600),
  image_url: optionalUrlSchema,
  banner_url: optionalUrlSchema,
  is_active: z.boolean().default(true),
  display_order: z.coerce.number().int().min(0).max(10000).default(0),
});

export const categoryUpdateSchema = categorySchema.partial();

// -----------------------------------------------------------------------------
// Product, Image & Variant Schemas
// -----------------------------------------------------------------------------

export const sizeGuideSchema = z.object({
  unit: z.string().trim().min(1).max(30),
  headers: z.array(z.string().trim().min(1)).min(1),
  rows: z.array(z.array(z.string().trim())),
});

export const productImageInputSchema = z.object({
  id: uuidSchema.optional(),
  image_url: safeImageUrlSchema,
  alt_text: optionalTrimmedString(200),
  color: optionalTrimmedString(80),
  display_order: z.coerce.number().int().min(0).default(0),
  is_primary: z.boolean().default(false),
});

export const productVariantInputSchema = z
  .object({
    id: uuidSchema.optional(),
    title: z.string().trim().min(1, "Variant title is required.").max(120),
    sku: z
      .string()
      .trim()
      .min(2, "Variant SKU is required.")
      .max(80)
      .transform((v) => v.toUpperCase()),
    attributes: z.record(z.string().trim().min(1), z.string().trim().min(1)).default({}),
    price_override: nonNegativeMoneySchema.optional().nullable(),
    original_price_override: nonNegativeMoneySchema.optional().nullable(),
    stock_quantity: z.coerce
      .number()
      .int("Stock quantity must be a whole number.")
      .min(0, "Stock quantity cannot be negative.")
      .default(0),
    initial_stock_quantity: z.coerce
      .number()
      .int("Initial stock quantity must be a whole number.")
      .min(0, "Initial stock quantity cannot be negative.")
      .optional(),
    is_available: z.boolean().default(true),
  })
  .refine(
    (data) =>
      data.original_price_override == null ||
      data.price_override == null ||
      data.original_price_override >= data.price_override,
    {
      message: "Original price override must be greater than or equal to price override.",
      path: ["original_price_override"],
    }
  );

export const productSchema = z
  .object({
    category_id: uuidSchema,
    name: z
      .string()
      .trim()
      .min(2, "Product name must be at least 2 characters.")
      .max(200),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(slugRegex, "Slug must use lowercase letters, numbers, and hyphens."),
    short_description: optionalTrimmedString(400),
    description: z.string().trim().max(15000).default(""),
    brand: optionalTrimmedString(100),
    tags: z
      .array(z.string().trim().min(1).max(50))
      .max(25)
      .default([]),
    specifications: z.record(z.string().trim().min(1), z.string().trim()).default({}),
    materials: optionalTrimmedString(500),
    size_guide: sizeGuideSchema.optional().nullable(),
    selling_price: nonNegativeMoneySchema,
    original_price: nonNegativeMoneySchema.optional().nullable(),
    cost_price: nonNegativeMoneySchema.optional().nullable(),
    main_image_url: optionalUrlSchema,
    product_status: productStatusSchema.default("draft"),
    is_featured: z.boolean().default(false),
    is_bestseller: z.boolean().default(false),
    sku: z
      .string()
      .trim()
      .min(2, "SKU is required.")
      .max(80)
      .transform((v) => v.toUpperCase()),
    track_inventory: z.boolean().default(true),
    continue_selling_out_of_stock: z.boolean().default(false),
    low_stock_threshold: z.coerce.number().int().min(0).max(10000).default(5),
    weight: z.coerce.number().min(0).optional().nullable(),
    length_cm: z.coerce.number().min(0).optional().nullable(),
    width_cm: z.coerce.number().min(0).optional().nullable(),
    height_cm: z.coerce.number().min(0).optional().nullable(),
    requires_shipping: z.boolean().default(true),
    seo_title: optionalTrimmedString(160),
    seo_description: optionalTrimmedString(320),
    images: z.array(productImageInputSchema).default([]),
    variants: z
      .array(productVariantInputSchema)
      .min(1, "At least one product variant is required."),
  })
  .refine(
    (data) =>
      data.original_price == null || data.original_price >= data.selling_price,
    {
      message: "Original (MRP) price must be greater than or equal to selling price.",
      path: ["original_price"],
    }
  );

export const productUpdateSchema = productSchema.innerType().partial();

export const productFilterSchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  inStock: z.coerce.boolean().optional(),
  featured: z.coerce.boolean().optional(),
  bestseller: z.coerce.boolean().optional(),
  sort: z
    .enum(["newest", "price_asc", "price_desc", "bestseller", "featured"])
    .default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(12),
});

// -----------------------------------------------------------------------------
// Cart & Checkout Schemas
// -----------------------------------------------------------------------------

export const addToCartSchema = z.object({
  variant_id: uuidSchema,
  quantity: z.coerce.number().int().min(1, "Quantity must be at least 1.").max(50),
});

export const updateCartItemSchema = z.object({
  variant_id: uuidSchema,
  quantity: z.coerce.number().int().min(0).max(50),
});

export const applyCouponSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Enter a valid coupon code.")
    .max(40)
    .transform((val) => val.toUpperCase()),
});

export const checkoutSchema = z.object({
  shipping_address: shippingAddressSnapshotSchema,
  guest_email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid email address.")
    .max(254)
    .optional()
    .nullable(),
  payment_method: paymentMethodSchema,
  cod_advance_amount: nonNegativeMoneySchema.optional().nullable(),
  coupon_code: z
    .string()
    .trim()
    .max(40)
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val.toUpperCase() : null)),
  notes: optionalTrimmedString(500),
  idempotency_key: z
    .string()
    .trim()
    .min(8, "Invalid checkout idempotency token.")
    .max(120),
  items: z
    .array(
      z.object({
        variant_id: uuidSchema,
        quantity: z.coerce.number().int().min(1).max(50),
      })
    )
    .optional(),
});

// -----------------------------------------------------------------------------
// Coupon Management Schemas
// -----------------------------------------------------------------------------

export const couponSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2, "Coupon code must be at least 2 characters.")
      .max(40)
      .regex(/^[A-Za-z0-9_-]+$/, "Coupon code may only contain letters, numbers, hyphens, and underscores.")
      .transform((v) => v.toUpperCase()),
    discount_type: discountTypeSchema,
    discount_value: positiveMoneySchema,
    minimum_purchase: nonNegativeMoneySchema.default(0),
    maximum_discount: nonNegativeMoneySchema.optional().nullable(),
    start_at: z.string().datetime().optional().nullable(),
    expires_at: z.string().datetime().optional().nullable(),
    usage_limit: z.coerce.number().int().positive().optional().nullable(),
    per_customer_limit: z.coerce.number().int().positive().default(1),
    is_active: z.boolean().default(true),
  })
  .refine(
    (data) => data.discount_type !== "percentage" || data.discount_value <= 100,
    {
      message: "Percentage discount cannot exceed 100%.",
      path: ["discount_value"],
    }
  )
  .refine(
    (data) =>
      !data.start_at ||
      !data.expires_at ||
      new Date(data.expires_at).getTime() > new Date(data.start_at).getTime(),
    {
      message: "Expiration date must be after start date.",
      path: ["expires_at"],
    }
  );

export const couponUpdateSchema = couponSchema.innerType().innerType().partial();

// -----------------------------------------------------------------------------
// Inventory & Order Operations Schemas
// -----------------------------------------------------------------------------

export const inventoryAdjustmentSchema = z.object({
  variant_id: uuidSchema,
  adjustment_quantity: z.coerce
    .number()
    .int("Adjustment must be a whole number.")
    .refine((n) => n !== 0, "Adjustment cannot be zero."),
  reason: z
    .string()
    .trim()
    .min(3, "Please provide a clear reason for the stock adjustment.")
    .max(300),
});

export const orderStatusUpdateSchema = z.object({
  order_id: uuidSchema,
  new_status: orderStatusSchema,
  note: optionalTrimmedString(500),
  courier_name: optionalTrimmedString(120),
  tracking_number: optionalTrimmedString(120),
});

export const cancelOrderSchema = z.object({
  order_id: uuidSchema,
  reason: z
    .string()
    .trim()
    .min(3, "Please provide a brief cancellation reason.")
    .max(300)
    .default("Cancelled by customer"),
});

// -----------------------------------------------------------------------------
// Store Settings & Newsletter Schemas
// -----------------------------------------------------------------------------

export const taxConfigurationSchema = z.object({
  enabled: z.boolean().default(true),
  rate_percent: z.coerce.number().min(0).max(50).default(0),
  inclusive: z.boolean().default(true),
  label: z.string().trim().min(1).max(40).default("GST"),
});

export const paymentSettingsSchema = z
  .object({
    cod_enabled: z.boolean().default(true),
    online_enabled: z.boolean().default(true),
    razorpay_enabled: z.boolean().default(true),
    cod_max_order_amount: nonNegativeMoneySchema.optional().nullable(),
    cod_min_advance_amount: nonNegativeMoneySchema.optional().nullable(),
  })
  .refine(
    (data) =>
      data.cod_max_order_amount == null ||
      data.cod_min_advance_amount == null ||
      data.cod_max_order_amount === 0 ||
      data.cod_min_advance_amount <= data.cod_max_order_amount,
    {
      message: "COD minimum advance cannot exceed COD maximum order amount.",
      path: ["cod_min_advance_amount"],
    }
  );

export const faqItemSchema = z.object({
  question: z.string().trim().min(3, "Question is required.").max(300),
  answer: z.string().trim().min(3, "Answer is required.").max(2000),
});

export const socialLinksSchema = z.object({
  instagram: optionalUrlSchema.transform((v) => v ?? undefined),
  twitter: optionalUrlSchema.transform((v) => v ?? undefined),
  facebook: optionalUrlSchema.transform((v) => v ?? undefined),
  youtube: optionalUrlSchema.transform((v) => v ?? undefined),
  linkedin: optionalUrlSchema.transform((v) => v ?? undefined),
  pinterest: optionalUrlSchema.transform((v) => v ?? undefined),
});

export const storeSettingsSchema = z.object({
  store_name: z.string().trim().min(1, "Store name is required.").max(80),
  logo_url: optionalUrlSchema,
  description: z.string().trim().max(400).default(""),
  contact_email: z.string().trim().email("Enter a valid contact email."),
  contact_phone: z.string().trim().min(5).max(30),
  business_address: z.string().trim().max(400).default(""),
  currency: z.string().trim().length(3).toUpperCase().default("INR"),
  country: z.string().trim().min(2).max(10).toUpperCase().default("IN"),
  accent_color: z
    .string()
    .trim()
    .regex(hexColorRegex, "Accent color must be a 6-digit hex code (e.g. #2563EB)."),
  announcement_text: optionalTrimmedString(240),
  hero_title: z.string().trim().min(2).max(160),
  hero_description: z.string().trim().max(500).default(""),
  hero_image_url: optionalUrlSchema,
  hero_cta_label: z.string().trim().min(1).max(60),
  hero_cta_href: safeHrefSchema,
  hero_secondary_label: optionalTrimmedString(60),
  hero_secondary_href: optionalSafeHrefSchema,
  promo_banner_title: optionalTrimmedString(160),
  promo_banner_description: optionalTrimmedString(400),
  promo_banner_image_url: optionalUrlSchema,
  promo_banner_cta_label: optionalTrimmedString(60),
  promo_banner_cta_href: optionalSafeHrefSchema,
  shipping_charge: nonNegativeMoneySchema,
  free_shipping_threshold: nonNegativeMoneySchema,
  expected_delivery_text: z.string().trim().min(2).max(120),
  tax_configuration: taxConfigurationSchema,
  payment_settings: paymentSettingsSchema,
  return_policy: z.string().trim().max(10000).default(""),
  cancellation_policy: z.string().trim().max(10000).default(""),
  shipping_policy: z.string().trim().max(10000).default(""),
  privacy_policy: z.string().trim().max(10000).default(""),
  terms_and_conditions: z.string().trim().max(10000).default(""),
  about_us: z.string().trim().max(10000).default(""),
  faq_items: z.array(faqItemSchema).max(30).default([]),
  social_links: socialLinksSchema.default({}),
});

export const newsletterSubscribeSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Please enter a valid email address."),
});

// -----------------------------------------------------------------------------
// Inferred Input Types
// -----------------------------------------------------------------------------

export type LoginInput = z.infer<typeof loginSchema>;
export type SignupInput = z.infer<typeof signupSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type PhoneOtpRequestInput = z.infer<typeof phoneOtpRequestSchema>;
export type PhoneSignupOtpRequestInput = z.infer<typeof phoneSignupOtpRequestSchema>;
export type PhoneOtpVerifyInput = z.infer<typeof phoneOtpVerifySchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type AddressInput = z.infer<typeof addressSchema>;
export type CategoryInput = z.infer<typeof categorySchema>;
export type ProductImageInput = z.infer<typeof productImageInputSchema>;
export type ProductVariantInput = z.infer<typeof productVariantInputSchema>;
export type ProductInput = z.infer<typeof productSchema>;
export type ProductFilterInput = z.infer<typeof productFilterSchema>;
export type AddToCartInput = z.infer<typeof addToCartSchema>;
export type UpdateCartItemInput = z.infer<typeof updateCartItemSchema>;
export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type CouponInput = z.infer<typeof couponSchema>;
export type InventoryAdjustmentInput = z.infer<typeof inventoryAdjustmentSchema>;
export type OrderStatusUpdateInput = z.infer<typeof orderStatusUpdateSchema>;
export type CancelOrderInput = z.infer<typeof cancelOrderSchema>;
export type StoreSettingsInput = z.infer<typeof storeSettingsSchema>;
export type NewsletterSubscribeInput = z.infer<typeof newsletterSubscribeSchema>;
