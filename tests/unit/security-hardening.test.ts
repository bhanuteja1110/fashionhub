import { describe, expect, it } from "vitest";
import {
  buildRateLimitHeaders,
  createRateLimiter,
  getClientIp,
  isSafeUrlOrPath,
  optionalSafeHrefSchema,
  productImageInputSchema,
  safeHrefSchema,
  safeImageUrlSchema,
  sanitizeRedirectPath,
  storeSettingsSchema,
} from "@spread/shared";

function baseStoreSettings() {
  return {
    store_name: "Famous Fashion Hub",
    logo_url: "https://cdn.famousfashionhub.com/logo.png",
    description: "Everything you love. One place.",
    contact_email: "support@famousfashionhub.com",
    contact_phone: "+91 80 4123 9876",
    business_address: "Bengaluru, India",
    currency: "INR",
    country: "IN",
    accent_color: "#2563EB",
    announcement_text: "Free shipping over ₹999",
    hero_title: "Everything you love. One place.",
    hero_description: "Minimalist curated goods.",
    hero_image_url: "https://images.unsplash.com/photo-1441986300917-64674bd600d8",
    hero_cta_label: "Shop Now",
    hero_cta_href: "/shop",
    hero_secondary_label: "Explore",
    hero_secondary_href: "/shop?sort=bestseller",
    promo_banner_cta_href: "/category/clothing",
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
    social_links: {
      instagram: "https://instagram.com/famousfashionhub",
    },
  };
}

describe("Safe URL / HREF / Redirect Hardening", () => {
  const maliciousUrls = [
    "javascript:alert(1)",
    "JAVASCRIPT:alert(document.cookie)",
    "  javascript:void(0) ",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "//evil.com/phish",
    "/\\evil.com",
    "/%2fevil.com",
    "/%5cevil.com",
    "https://evil.com\\redirect",
    "/shop\nSet-Cookie: hacked=1",
    "ftp://example.com/file.png",
  ];

  const validUrls = [
    "/shop",
    "/product/supima-tee?color=black#details",
    "https://cdn.famousfashionhub.com/assets/banner.webp",
    "http://localhost:3000/product/test",
  ];

  it("accepts valid http(s) URLs and single-leading-slash paths", () => {
    for (const url of validUrls) {
      expect(isSafeUrlOrPath(url), `Expected valid: ${url}`).toBe(true);
      expect(safeHrefSchema.safeParse(url).success, `safeHrefSchema valid: ${url}`).toBe(true);
      expect(safeImageUrlSchema.safeParse(url).success, `safeImageUrlSchema valid: ${url}`).toBe(
        true
      );
      expect(
        optionalSafeHrefSchema.safeParse(url).success,
        `optionalSafeHrefSchema valid: ${url}`
      ).toBe(true);
    }
  });

  it("strictly rejects javascript:, data:, vbscript:, protocol-relative //, and backslash URLs", () => {
    for (const bad of maliciousUrls) {
      expect(isSafeUrlOrPath(bad), `Expected rejection: ${bad}`).toBe(false);
      expect(safeHrefSchema.safeParse(bad).success, `safeHrefSchema reject: ${bad}`).toBe(false);
      expect(safeImageUrlSchema.safeParse(bad).success, `safeImageUrlSchema reject: ${bad}`).toBe(
        false
      );
      expect(
        productImageInputSchema.safeParse({ image_url: bad }).success,
        `productImageInputSchema reject: ${bad}`
      ).toBe(false);
    }
  });

  it("blocks malicious URLs across storeSettingsSchema link and social fields", () => {
    expect(storeSettingsSchema.safeParse(baseStoreSettings()).success).toBe(true);

    expect(
      storeSettingsSchema.safeParse({
        ...baseStoreSettings(),
        hero_cta_href: "javascript:alert(1)",
      }).success
    ).toBe(false);

    expect(
      storeSettingsSchema.safeParse({
        ...baseStoreSettings(),
        hero_secondary_href: "//evil.com/steal",
      }).success
    ).toBe(false);

    expect(
      storeSettingsSchema.safeParse({
        ...baseStoreSettings(),
        promo_banner_cta_href: "data:text/html,<svg onload=alert(1)>",
      }).success
    ).toBe(false);

    expect(
      storeSettingsSchema.safeParse({
        ...baseStoreSettings(),
        social_links: {
          instagram: "javascript:alert('xss')",
        },
      }).success
    ).toBe(false);

    expect(
      storeSettingsSchema.safeParse({
        ...baseStoreSettings(),
        logo_url: "//evil.com/logo.png",
      }).success
    ).toBe(false);
  });

  it("sanitizes auth callback redirect paths against open-redirect payloads", () => {
    expect(sanitizeRedirectPath("/account/orders", "/")).toBe("/account/orders");
    expect(sanitizeRedirectPath("/reset-password?from=email", "/dashboard")).toBe(
      "/reset-password?from=email"
    );

    expect(sanitizeRedirectPath("//evil.com", "/dashboard")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/\\evil.com", "/dashboard")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/%2fevil.com", "/")).toBe("/");
    expect(sanitizeRedirectPath("/%5cevil.com", "/")).toBe("/");
    expect(sanitizeRedirectPath("https://evil.com/phish", "/")).toBe("/");
    expect(sanitizeRedirectPath("javascript:alert(1)", "/")).toBe("/");
    expect(sanitizeRedirectPath("/reset\r\nX-Injected: 1", "/")).toBe("/");
    expect(sanitizeRedirectPath(null, "/dashboard")).toBe("/dashboard");
    expect(sanitizeRedirectPath("", "/dashboard")).toBe("/dashboard");
  });
});

describe("Sliding-Window Rate Limiter", () => {
  it("enforces maxRequests per sliding window, returns Retry-After, and recovers after window expiry", () => {
    let now = 1_000_000;
    const limiter = createRateLimiter({
      windowMs: 60_000,
      maxRequests: 3,
      now: () => now,
    });

    const r1 = limiter.check("ip:1.2.3.4");
    expect(r1.allowed).toBe(true);
    expect(r1.remaining).toBe(2);
    expect(r1.retryAfterSeconds).toBe(0);

    now += 10_000;
    const r2 = limiter.check("ip:1.2.3.4");
    expect(r2.allowed).toBe(true);
    expect(r2.remaining).toBe(1);

    now += 10_000;
    const r3 = limiter.check("ip:1.2.3.4");
    expect(r3.allowed).toBe(true);
    expect(r3.remaining).toBe(0);

    // 4th request inside the 60s window must be rejected
    now += 5_000;
    const r4 = limiter.check("ip:1.2.3.4");
    expect(r4.allowed).toBe(false);
    expect(r4.remaining).toBe(0);
    expect(r4.retryAfterSeconds).toBe(35);

    const headers = buildRateLimitHeaders(r4);
    expect(headers["Retry-After"]).toBe("35");
    expect(headers["X-RateLimit-Limit"]).toBe("3");
    expect(headers["X-RateLimit-Remaining"]).toBe("0");

    // Different key is unaffected
    expect(limiter.check("ip:5.6.7.8").allowed).toBe(true);

    // Advance past oldest timestamp (1_000_000 + 60_000 = 1_060_000)
    now = 1_060_001;
    const r5 = limiter.check("ip:1.2.3.4");
    expect(r5.allowed).toBe(true);
    expect(r5.remaining).toBe(0);
  });

  it("caps bucket memory under burst key floods and extracts client IP headers", () => {
    let now = 2_000_000;
    const limiter = createRateLimiter({
      windowMs: 60_000,
      maxRequests: 5,
      maxBuckets: 100,
      now: () => now,
    });

    for (let i = 0; i < 150; i += 1) {
      now += 1;
      limiter.check(`flood:${i}`);
    }

    expect(limiter.size()).toBeLessThanOrEqual(100);

    const makeReq = (map: Record<string, string>) => ({
      headers: { get: (name: string) => map[name.toLowerCase()] ?? null },
    });

    expect(getClientIp(makeReq({ "x-forwarded-for": "203.0.113.10, 10.0.0.1" }))).toBe(
      "203.0.113.10"
    );
    expect(getClientIp(makeReq({ "cf-connecting-ip": "198.51.100.4" }))).toBe("198.51.100.4");
    expect(getClientIp(makeReq({ "x-real-ip": "192.0.2.9" }))).toBe("192.0.2.9");
    expect(getClientIp(makeReq({}))).toBe("unknown");
  });
});
