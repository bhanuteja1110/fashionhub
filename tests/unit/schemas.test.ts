import { describe, expect, it } from "vitest";
import {
  composeStreetAddressLine1,
  DEFAULT_CHECKOUT_STATE,
  ensureE164Prefix,
  formatPhoneForDisplay,
  INDIAN_STATES_AND_UTS,
  isSendableCustomerEmail,
  normalizePhoneToE164,
  splitStreetAddressLine1,
  validateIndianMobileNumber,
  validateIndianPinCode,
  validatePhoneWithCountryCode,
} from "@spread/shared";
import {
  addToCartSchema,
  addressSchema,
  applyCouponSchema,
  cancelOrderSchema,
  categorySchema,
  checkoutContactStepSchema,
  checkoutDeliveryStepSchema,
  checkoutSchema,
  couponSchema,
  forgotPasswordSchema,
  inventoryAdjustmentSchema,
  loginSchema,
  newsletterSubscribeSchema,
  orderStatusUpdateSchema,
  paymentSettingsSchema,
  phoneOtpRequestSchema,
  phoneOtpVerifySchema,
  phoneSignupOtpRequestSchema,
  productSchema,
  productVariantInputSchema,
  profileUpdateSchema,
  resetPasswordSchema,
  signupSchema,
  storeSettingsSchema,
  taxConfigurationSchema,
  updateCartItemSchema,
  updateUserRoleSchema,
} from "@spread/shared/schemas";

const VALID_UUID = "10000000-0000-4000-8000-000000000001";
const VALID_UUID_2 = "40000000-0000-4000-8000-000000000001";

function validAddress() {
  return {
    full_name: "Asha Rao",
    phone: "+91 98765 43210",
    address_line_1: "42 Indiranagar 100 Feet Road",
    address_line_2: "Suite 4B",
    locality: "Indiranagar",
    city: "Bengaluru",
    state: "Karnataka",
    postal_code: "560038",
    country: "India",
  };
}

function validProduct() {
  return {
    category_id: VALID_UUID,
    name: "Heavyweight Supima Cotton Crew Tee",
    slug: "heavyweight-supima-cotton-crew-tee",
    short_description: "240 GSM combed Supima cotton.",
    description: "Structured collar and relaxed drape.",
    brand: "Famous Fashion Hub",
    tags: ["cotton", "tee"],
    selling_price: 1299,
    original_price: 1699,
    cost_price: 520,
    sku: "ffh-clo-tee-001",
    product_status: "published" as const,
    variants: [
      {
        title: "Obsidian Black / M",
        sku: "ffh-clo-tee-blk-m",
        attributes: { Color: "Obsidian Black", Size: "M" },
        stock_quantity: 12,
        is_available: true,
      },
    ],
  };
}

function validStoreSettings() {
  return {
    store_name: "Famous Fashion Hub",
    logo_url: "https://cdn.famousfashionhub.com/logo.png",
    description: "Everything you love. One place.",
    contact_email: "support@famousfashionhub.com",
    contact_phone: "+91 80 4123 9876",
    business_address: "Bengaluru, India",
    currency: "inr",
    country: "in",
    accent_color: "#2563EB",
    announcement_text: "Free shipping over ₹999",
    hero_title: "Everything you love. One place.",
    hero_description: "Minimalist curated goods.",
    hero_image_url: "https://images.unsplash.com/photo-1441986300917-64674bd600d8",
    hero_cta_label: "Shop Now",
    hero_cta_href: "/shop",
    shipping_charge: 99,
    free_shipping_threshold: 999,
    expected_delivery_text: "3-5 business days",
    tax_configuration: {
      enabled: true,
      rate_percent: 18,
      inclusive: true,
      label: "GST",
    },
    payment_settings: {
      cod_enabled: true,
      online_enabled: true,
      razorpay_enabled: true,
      cod_max_order_amount: 50000,
    },
  };
}

describe("Auth & profile Zod schemas", () => {
  it("normalizes email and enforces password rules on login, signup, and reset", () => {
    const login = loginSchema.parse({ email: "  Asha@Example.COM ", password: "secret" });
    expect(login.email).toBe("asha@example.com");
    expect(loginSchema.safeParse({ email: "not-an-email", password: "secret" }).success).toBe(
      false
    );
    expect(loginSchema.safeParse({ email: "asha@example.com", password: "" }).success).toBe(false);

    const signup = signupSchema.safeParse({
      full_name: "Asha Rao",
      email: "asha@example.com",
      phone: "+919876543210",
      password: "Password123!",
      confirm_password: "Password123!",
    });
    expect(signup.success).toBe(true);

    // Password mismatch rejected
    expect(
      signupSchema.safeParse({
        full_name: "Asha Rao",
        email: "asha@example.com",
        password: "Password123!",
        confirm_password: "DifferentPassword!",
      }).success
    ).toBe(false);

    // Short password rejected
    expect(
      signupSchema.safeParse({
        full_name: "Asha Rao",
        email: "asha@example.com",
        password: "short",
      }).success
    ).toBe(false);

    // Forgot & reset password
    expect(forgotPasswordSchema.safeParse({ email: "Asha@Example.com" }).success).toBe(true);
    expect(
      resetPasswordSchema.safeParse({
        password: "NewPassword123",
        confirm_password: "Mismatch123",
      }).success
    ).toBe(false);
    expect(
      resetPasswordSchema.safeParse({
        password: "NewPassword123",
        confirm_password: "NewPassword123",
      }).success
    ).toBe(true);

    // Profile & role schemas
    expect(
      profileUpdateSchema.safeParse({
        full_name: "Asha Rao",
        phone: "abc-invalid",
      }).success
    ).toBe(false);
    expect(
      updateUserRoleSchema.safeParse({ user_id: VALID_UUID, role: "owner" }).success
    ).toBe(true);
    expect(
      updateUserRoleSchema.safeParse({ user_id: VALID_UUID, role: "superadmin" }).success
    ).toBe(false);
  });

  it("normalizes and validates mobile phone OTP auth schemas with +91 default and international codes", () => {
    // E.164 phone normalization
    expect(normalizePhoneToE164("98765 43210", "+91")).toBe("+919876543210");
    expect(normalizePhoneToE164("09876543210", "+91")).toBe("+919876543210");
    expect(normalizePhoneToE164("919876543210", "+91")).toBe("+919876543210");
    expect(normalizePhoneToE164("+91 98765-43210", "+91")).toBe("+919876543210");
    expect(normalizePhoneToE164("415 555 2671", "+1")).toBe("+14155552671");
    expect(normalizePhoneToE164("+44 7700 900077", "")).toBe("+447700900077");

    expect(ensureE164Prefix("919876543210")).toBe("+919876543210");
    expect(formatPhoneForDisplay("919876543210")).toBe("+91 98765 43210");
    expect(formatPhoneForDisplay("+14155552671")).toBe("+1 (415) 555-2671");

    expect(validatePhoneWithCountryCode("9876543210", "+91")).toEqual({
      valid: true,
      e164: "+919876543210",
    });
    expect(validatePhoneWithCountryCode("98765", "+91").valid).toBe(false);
    expect(validatePhoneWithCountryCode("1234567890", "").valid).toBe(false);
    expect(validatePhoneWithCountryCode("+60123456789", "").valid).toBe(true);

    // Storefront phone OTP login schema
    expect(
      phoneOtpRequestSchema.safeParse({ country_code: "+91", phone: "9876543210" }).success
    ).toBe(true);
    expect(
      phoneOtpRequestSchema.safeParse({ country_code: "+91", phone: "98765" }).success
    ).toBe(false);
    expect(
      phoneOtpRequestSchema.safeParse({ country_code: "+1", phone: "4155552671" }).success
    ).toBe(true);

    // Storefront phone OTP signup schema (email optional)
    expect(
      phoneSignupOtpRequestSchema.safeParse({
        full_name: "Asha Rao",
        country_code: "+91",
        phone: "9876543210",
        email: "",
      }).success
    ).toBe(true);
    expect(
      phoneSignupOtpRequestSchema.safeParse({
        full_name: "Asha Rao",
        country_code: "+91",
        phone: "9876543210",
        email: "Asha@Example.com",
      }).success
    ).toBe(true);
    expect(
      phoneSignupOtpRequestSchema.safeParse({
        full_name: "Asha Rao",
        country_code: "+91",
        phone: "9876543210",
        email: "invalid-email",
      }).success
    ).toBe(false);

    // 6-digit OTP verification schema
    expect(phoneOtpVerifySchema.safeParse({ token: "123456" }).success).toBe(true);
    expect(phoneOtpVerifySchema.safeParse({ token: "12345" }).success).toBe(false);
    expect(phoneOtpVerifySchema.safeParse({ token: "12ab56" }).success).toBe(false);

    // Profile update with optional email
    const validProfile = profileUpdateSchema.safeParse({
      full_name: "Asha Rao",
      email: "  Asha@Example.COM ",
    });
    expect(validProfile.success).toBe(true);
    if (validProfile.success) {
      expect(validProfile.data.email).toBe("asha@example.com");
    }
    expect(
      profileUpdateSchema.safeParse({
        full_name: "Asha Rao",
        email: "not-an-email",
      }).success
    ).toBe(false);
  });
});

describe("Address & Category Zod schemas", () => {
  it("validates shipping addresses and rejects incomplete or malformed fields", () => {
    const parsed = addressSchema.parse(validAddress());
    expect(parsed.country).toBe("India");
    expect(parsed.is_default).toBe(false);

    expect(
      addressSchema.safeParse({ ...validAddress(), phone: "123" }).success
    ).toBe(false);
    expect(
      addressSchema.safeParse({ ...validAddress(), postal_code: "12" }).success
    ).toBe(false);
    expect(
      addressSchema.safeParse({ ...validAddress(), address_line_1: "ab" }).success
    ).toBe(false);
  });

  it("validates category slug regex and rejects negative display order", () => {
    expect(
      categorySchema.safeParse({
        name: "Home & Living",
        slug: "home-and-living",
        display_order: 1,
      }).success
    ).toBe(true);

    expect(
      categorySchema.safeParse({
        name: "Home & Living",
        slug: "home & living!",
      }).success
    ).toBe(false);

    expect(
      categorySchema.safeParse({
        name: "Clothing",
        slug: "clothing",
        display_order: -1,
      }).success
    ).toBe(false);
  });
});

describe("Product & Variant Zod schemas", () => {
  it("accepts valid products, uppercases SKUs, normalizes image colours, and rounds currency values", () => {
    const parsed = productSchema.parse({
      ...validProduct(),
      images: [
        {
          image_url: "https://cdn.example.com/black.jpg",
          alt_text: "Black Tee",
          color: "  Obsidian Black  ",
          display_order: 0,
          is_primary: true,
        },
        {
          image_url: "https://cdn.example.com/general.jpg",
          alt_text: "Fabric Detail",
          color: "   ",
          display_order: 1,
          is_primary: false,
        },
      ],
    });
    expect(parsed.sku).toBe("FFH-CLO-TEE-001");
    expect(parsed.variants[0]?.sku).toBe("FFH-CLO-TEE-BLK-M");
    expect(parsed.images[0]?.color).toBe("Obsidian Black");
    expect(parsed.images[1]?.color).toBeNull();
  });

  it("rejects negative prices, negative stock quantities, and invalid MRP relationships", () => {
    // Negative selling_price
    expect(
      productSchema.safeParse({ ...validProduct(), selling_price: -10 }).success
    ).toBe(false);

    // Negative original_price
    expect(
      productSchema.safeParse({ ...validProduct(), original_price: -1 }).success
    ).toBe(false);

    // Negative cost_price
    expect(
      productSchema.safeParse({ ...validProduct(), cost_price: -50 }).success
    ).toBe(false);

    // MRP less than selling price
    expect(
      productSchema.safeParse({
        ...validProduct(),
        selling_price: 2000,
        original_price: 1500,
      }).success
    ).toBe(false);

    // Missing variants array (must have at least 1)
    expect(
      productSchema.safeParse({ ...validProduct(), variants: [] }).success
    ).toBe(false);

    // Variant negative price_override
    expect(
      productVariantInputSchema.safeParse({
        title: "M",
        sku: "FFH-1",
        price_override: -100,
        stock_quantity: 5,
      }).success
    ).toBe(false);

    // Variant negative stock_quantity
    expect(
      productVariantInputSchema.safeParse({
        title: "M",
        sku: "FFH-1",
        stock_quantity: -1,
      }).success
    ).toBe(false);

    // Variant fractional stock_quantity
    expect(
      productVariantInputSchema.safeParse({
        title: "M",
        sku: "FFH-1",
        stock_quantity: 2.5,
      }).success
    ).toBe(false);

    // Variant original_price_override < price_override
    expect(
      productVariantInputSchema.safeParse({
        title: "M",
        sku: "FFH-1",
        price_override: 2500,
        original_price_override: 2000,
        stock_quantity: 5,
      }).success
    ).toBe(false);
  });
});

describe("Cart, Checkout, Coupon, Inventory Adjustment & Order Status Zod schemas", () => {
  it("validates cart and checkout payloads and rejects negative or zero item quantities", () => {
    expect(addToCartSchema.safeParse({ variant_id: VALID_UUID_2, quantity: 2 }).success).toBe(true);
    expect(addToCartSchema.safeParse({ variant_id: VALID_UUID_2, quantity: 0 }).success).toBe(
      false
    );
    expect(addToCartSchema.safeParse({ variant_id: VALID_UUID_2, quantity: -3 }).success).toBe(
      false
    );
    expect(addToCartSchema.safeParse({ variant_id: VALID_UUID_2, quantity: 51 }).success).toBe(
      false
    );

    // updateCartItem allows 0 (delete item) but rejects negative
    expect(updateCartItemSchema.safeParse({ variant_id: VALID_UUID_2, quantity: 0 }).success).toBe(
      true
    );
    expect(updateCartItemSchema.safeParse({ variant_id: VALID_UUID_2, quantity: -1 }).success).toBe(
      false
    );

    expect(applyCouponSchema.parse({ code: "  welcome10 " }).code).toBe("WELCOME10");

    const validCheckout = checkoutSchema.parse({
      shipping_address: validAddress(),
      payment_method: "cod",
      cod_advance_amount: 150,
      coupon_code: " welcome10 ",
      idempotency_key: "checkout-idem-key-123456",
      items: [{ variant_id: VALID_UUID_2, quantity: 1 }],
    });
    expect(validCheckout.coupon_code).toBe("WELCOME10");
    expect(validCheckout.cod_advance_amount).toBe(150);

    expect(
      checkoutSchema.safeParse({
        shipping_address: validAddress(),
        payment_method: "cod",
        cod_advance_amount: -50,
        idempotency_key: "checkout-idem-key-123456",
      }).success
    ).toBe(false);

    // Rejects short idempotency key, unsupported payment method, and negative item qty
    expect(
      checkoutSchema.safeParse({
        shipping_address: validAddress(),
        payment_method: "cod",
        idempotency_key: "short",
      }).success
    ).toBe(false);
    expect(
      checkoutSchema.safeParse({
        shipping_address: validAddress(),
        payment_method: "crypto",
        idempotency_key: "checkout-idem-key-123456",
      }).success
    ).toBe(false);
    expect(
      checkoutSchema.safeParse({
        shipping_address: validAddress(),
        payment_method: "cod",
        idempotency_key: "checkout-idem-key-123456",
        items: [{ variant_id: VALID_UUID_2, quantity: -2 }],
      }).success
    ).toBe(false);
  });

  it("validates coupon definitions and blocks invalid discount values or inverted date windows", () => {
    const valid = couponSchema.parse({
      code: "ffh_250",
      discount_type: "fixed",
      discount_value: 250,
      minimum_purchase: 1999,
      start_at: "2026-01-01T00:00:00.000Z",
      expires_at: "2026-12-31T23:59:59.000Z",
      usage_limit: 500,
      per_customer_limit: 2,
    });
    expect(valid.code).toBe("FFH_250");

    // Rejects percentage > 100
    expect(
      couponSchema.safeParse({
        code: "TOO_BIG",
        discount_type: "percentage",
        discount_value: 110,
      }).success
    ).toBe(false);

    // Rejects zero or negative discount_value and negative minimum_purchase
    expect(
      couponSchema.safeParse({
        code: "ZERO",
        discount_type: "fixed",
        discount_value: 0,
      }).success
    ).toBe(false);
    expect(
      couponSchema.safeParse({
        code: "NEGMIN",
        discount_type: "fixed",
        discount_value: 100,
        minimum_purchase: -50,
      }).success
    ).toBe(false);

    // Rejects expires_at <= start_at
    expect(
      couponSchema.safeParse({
        code: "BADWINDOW",
        discount_type: "percentage",
        discount_value: 10,
        start_at: "2026-06-01T00:00:00.000Z",
        expires_at: "2026-05-01T00:00:00.000Z",
      }).success
    ).toBe(false);
  });

  it("validates inventory adjustments and order status / cancel payloads", () => {
    expect(
      inventoryAdjustmentSchema.safeParse({
        variant_id: VALID_UUID_2,
        adjustment_quantity: -3,
        reason: "Damaged units in warehouse",
      }).success
    ).toBe(true);

    expect(
      inventoryAdjustmentSchema.safeParse({
        variant_id: VALID_UUID_2,
        adjustment_quantity: 0,
        reason: "No change",
      }).success
    ).toBe(false);

    expect(
      inventoryAdjustmentSchema.safeParse({
        variant_id: VALID_UUID_2,
        adjustment_quantity: 5,
        reason: "  ",
      }).success
    ).toBe(false);

    expect(
      orderStatusUpdateSchema.safeParse({
        order_id: VALID_UUID,
        new_status: "shipped",
        courier_name: "BlueDart",
        tracking_number: "BD123456789",
      }).success
    ).toBe(true);

    expect(
      orderStatusUpdateSchema.safeParse({
        order_id: VALID_UUID,
        new_status: "lost_in_transit",
      }).success
    ).toBe(false);

    expect(cancelOrderSchema.parse({ order_id: VALID_UUID }).reason).toBe(
      "Cancelled by customer"
    );
    expect(
      cancelOrderSchema.safeParse({ order_id: VALID_UUID, reason: "no" }).success
    ).toBe(false);
  });
});

describe("Store Settings & Newsletter Zod schemas", () => {
  it("rejects negative shipping/tax/COD limits and malformed accent hex color", () => {
    expect(storeSettingsSchema.safeParse(validStoreSettings()).success).toBe(true);

    expect(
      storeSettingsSchema.safeParse({ ...validStoreSettings(), shipping_charge: -10 }).success
    ).toBe(false);

    expect(
      storeSettingsSchema.safeParse({
        ...validStoreSettings(),
        free_shipping_threshold: -100,
      }).success
    ).toBe(false);

    expect(
      storeSettingsSchema.safeParse({ ...validStoreSettings(), accent_color: "blue" }).success
    ).toBe(false);

    expect(
      taxConfigurationSchema.safeParse({ enabled: true, rate_percent: 60 }).success
    ).toBe(false);

    expect(
      paymentSettingsSchema.safeParse({
        cod_enabled: true,
        online_enabled: true,
        razorpay_enabled: true,
        cod_max_order_amount: -500,
      }).success
    ).toBe(false);

    expect(
      paymentSettingsSchema.safeParse({
        cod_enabled: true,
        online_enabled: true,
        razorpay_enabled: true,
        cod_min_advance_amount: -150,
      }).success
    ).toBe(false);

    expect(
      paymentSettingsSchema.safeParse({
        cod_enabled: true,
        online_enabled: true,
        razorpay_enabled: true,
        cod_max_order_amount: 100,
        cod_min_advance_amount: 150,
      }).success
    ).toBe(false);

    expect(
      paymentSettingsSchema.safeParse({
        cod_enabled: true,
        online_enabled: true,
        razorpay_enabled: true,
        cod_max_order_amount: 50000,
        cod_min_advance_amount: 150,
      }).success
    ).toBe(true);

    expect(newsletterSubscribeSchema.parse({ email: "  User@FamousFashionHub.Com " }).email).toBe(
      "user@famousfashionhub.com"
    );
    expect(newsletterSubscribeSchema.safeParse({ email: "invalid" }).success).toBe(false);
  });

  it("never allows secret payment credentials to survive storeSettingsSchema validation", () => {
    // Zod strips unknown fields from paymentSettingsSchema and storeSettingsSchema,
    // ensuring secret keys can never pass through validated API inputs into PostgreSQL.
    const dirtyInput = {
      ...validStoreSettings(),
      razorpay_key_secret: "rzp_live_SECRET_SHOULD_NOT_PASS",
      supabase_service_role_key: "eyJ_SERVICE_ROLE_SECRET",
      payment_settings: {
        cod_enabled: true,
        online_enabled: true,
        razorpay_enabled: true,
        cod_max_order_amount: 50000,
        cod_min_advance_amount: 150,
        key_secret: "secret_1",
        razorpay_key_secret: "secret_2",
        webhook_secret: "secret_3",
        razorpay_webhook_secret: "secret_4",
        secret: "secret_5",
      },
    };

    const parsed = storeSettingsSchema.parse(dirtyInput) as Record<string, unknown>;
    const parsedPayment = parsed.payment_settings as Record<string, unknown>;

    expect(parsed).not.toHaveProperty("razorpay_key_secret");
    expect(parsed).not.toHaveProperty("supabase_service_role_key");
    expect(parsedPayment).not.toHaveProperty("key_secret");
    expect(parsedPayment).not.toHaveProperty("razorpay_key_secret");
    expect(parsedPayment).not.toHaveProperty("webhook_secret");
    expect(parsedPayment).not.toHaveProperty("razorpay_webhook_secret");
    expect(parsedPayment).not.toHaveProperty("secret");

    expect(Object.keys(parsedPayment).sort()).toEqual([
      "cod_enabled",
      "cod_max_order_amount",
      "cod_min_advance_amount",
      "online_enabled",
      "razorpay_enabled",
    ]);
  });

  it("validates Indian mobile numbers, Indian PIN codes, and 4-step checkout contact/delivery schemas", () => {
    expect(validateIndianMobileNumber("9876543210")).toEqual({
      valid: true,
      normalized: "+919876543210",
      display: "+91 98765 43210",
    });
    expect(validateIndianMobileNumber("098765 43210").valid).toBe(true);
    expect(validateIndianMobileNumber("+91-81234-56789").valid).toBe(true);
    expect(validateIndianMobileNumber("5123456789").valid).toBe(false);
    expect(validateIndianMobileNumber("987654321").valid).toBe(false);
    expect(validateIndianMobileNumber("+1 415 555 2671").valid).toBe(false);

    expect(validateIndianPinCode("560038")).toEqual({
      valid: true,
      normalized: "560038",
    });
    expect(validateIndianPinCode("060038").valid).toBe(false);
    expect(validateIndianPinCode("56003").valid).toBe(false);
    expect(validateIndianPinCode("56003A").valid).toBe(false);

    expect(composeStreetAddressLine1("Flat 4B", "100 Feet Road")).toBe(
      "Flat 4B, 100 Feet Road"
    );
    expect(splitStreetAddressLine1("Flat 4B, 100 Feet Road, Indiranagar")).toEqual({
      houseNumber: "Flat 4B",
      streetArea: "100 Feet Road, Indiranagar",
    });
    expect(splitStreetAddressLine1("100 Feet Road")).toEqual({
      houseNumber: "",
      streetArea: "100 Feet Road",
    });

    expect(DEFAULT_CHECKOUT_STATE).toBe("Telangana");
    expect(INDIAN_STATES_AND_UTS).toHaveLength(36);
    expect(INDIAN_STATES_AND_UTS).toContain("Telangana");
    expect(INDIAN_STATES_AND_UTS).toContain("Andhra Pradesh");
    expect(INDIAN_STATES_AND_UTS).toContain("Delhi");

    expect(isSendableCustomerEmail("asha@example.com")).toBe(true);
    expect(isSendableCustomerEmail("")).toBe(false);
    expect(isSendableCustomerEmail("guest+919876543210@guest.internal")).toBe(false);

    expect(
      checkoutContactStepSchema.safeParse({
        full_name: "Asha Rao",
        phone: "9876543210",
      }).success
    ).toBe(true);
    expect(
      checkoutContactStepSchema.safeParse({
        full_name: "Asha Rao",
        phone: "4123456789",
      }).success
    ).toBe(false);
    expect(
      checkoutSchema.safeParse({
        shipping_address: validAddress(),
        payment_method: "razorpay",
        idempotency_key: "chk_guest_no_email_123",
        items: [{ variant_id: VALID_UUID_2, quantity: 1 }],
      }).success
    ).toBe(true);

    expect(
      checkoutDeliveryStepSchema.safeParse({
        house_number: "42B",
        street_area: "100 Feet Road, Indiranagar",
        landmark: "Near Metro Station",
        city: "Bengaluru",
        state: "Karnataka",
        postal_code: "560038",
        country: "India",
      }).success
    ).toBe(true);
    expect(
      checkoutDeliveryStepSchema.safeParse({
        house_number: "42B",
        street_area: "100 Feet Road",
        city: "Bengaluru",
        state: "Karnataka",
        postal_code: "000123",
        country: "India",
      }).success
    ).toBe(false);
    expect(
      addressSchema.safeParse({
        ...validAddress(),
        postal_code: "5600",
        country: "India",
      }).success
    ).toBe(false);
  });
});
