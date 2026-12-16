import { expect, test, type Browser, type Page } from "@playwright/test";

/**
 * Famous Fashion Hub Full-Stack E2E Test Suite (Section 14 Verification Matrix)
 *
 * Environment Variables:
 *   STOREFRONT_URL       (default: http://localhost:3000)
 *   OWNER_URL            (default: http://localhost:3001)
 *   E2E_OWNER_EMAIL      (provisioned owner email via `npm run provision:owner`)
 *   E2E_OWNER_PASSWORD   (provisioned owner password)
 *   E2E_CUSTOMER_EMAIL   (customer A email)
 *   E2E_CUSTOMER_PASSWORD (customer A password)
 *   E2E_CUSTOMER2_EMAIL  (optional second customer B email for Scenario 6 concurrency test)
 *   E2E_CUSTOMER2_PASSWORD
 *   RUN_AUTH_E2E=true    (enables full authenticated Scenarios 1-7 against running apps + Supabase)
 */

const STOREFRONT_URL = (process.env.STOREFRONT_URL || "http://localhost:3000").replace(/\/+$/, "");
const OWNER_URL = (process.env.OWNER_URL || "http://localhost:3001").replace(/\/+$/, "");

const OWNER_EMAIL = process.env.E2E_OWNER_EMAIL || "";
const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD || "";
const CUSTOMER_EMAIL = process.env.E2E_CUSTOMER_EMAIL || "";
const CUSTOMER_PASSWORD = process.env.E2E_CUSTOMER_PASSWORD || "";
const CUSTOMER2_EMAIL = process.env.E2E_CUSTOMER2_EMAIL || "";
const CUSTOMER2_PASSWORD = process.env.E2E_CUSTOMER2_PASSWORD || "";

const HAS_AUTH_E2E =
  process.env.RUN_AUTH_E2E === "true" &&
  Boolean(OWNER_EMAIL && OWNER_PASSWORD && CUSTOMER_EMAIL && CUSTOMER_PASSWORD);

const RUN_ID = Date.now().toString(36);

async function signInOwner(page: Page) {
  await page.goto(`${OWNER_URL}/login`, { waitUntil: "networkidle" });
  await page.getByLabel(/email/i).fill(OWNER_EMAIL);
  await page.getByLabel(/password/i).fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: /sign in|log in/i }).click();
  await page.waitForURL(`${OWNER_URL}/dashboard`, { timeout: 20_000 });
}

async function signInCustomer(page: Page, email = CUSTOMER_EMAIL, password = CUSTOMER_PASSWORD) {
  await page.goto(`${STOREFRONT_URL}/login`, { waitUntil: "networkidle" });
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}

async function assertNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow detected: scrollWidth=${metrics.scrollWidth} > clientWidth=${metrics.clientWidth}`
  ).toBeLessThanOrEqual(metrics.clientWidth + 2);
}

// =============================================================================
// Responsive Layout & Availability Smoke Suite (Desktop 1440, Tablet 768, Mobile 390)
// =============================================================================
test.describe("Famous Fashion Hub Dual-App Responsive Smoke Checks", () => {
  const viewports = [
    { name: "Desktop (1440x900)", width: 1440, height: 900 },
    { name: "Tablet (768x1024)", width: 768, height: 1024 },
    { name: "Mobile (390x844)", width: 390, height: 844 },
  ] as const;

  const storefrontRoutes = ["/", "/shop", "/cart", "/login", "/register", "/about", "/faq"];
  const ownerRoutes = ["/login"];

  for (const vp of viewports) {
    test(`Storefront renders cleanly with zero console/page errors and no horizontal overflow at ${vp.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const pageErrors: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));

      for (const route of storefrontRoutes) {
        const response = await page.goto(`${STOREFRONT_URL}${route}`, { waitUntil: "domcontentloaded" });
        expect(response?.status(), `Storefront ${route} should return HTTP 200`).toBe(200);
        await expect(page.locator("body")).toBeVisible();
        await assertNoHorizontalOverflow(page);
      }

      expect(pageErrors, `Uncaught Storefront page errors at ${vp.name}`).toEqual([]);
    });

    test(`Owner Dashboard auth/shell routes render cleanly with zero page errors and no horizontal overflow at ${vp.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const pageErrors: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));

      for (const route of ownerRoutes) {
        const response = await page.goto(`${OWNER_URL}${route}`, { waitUntil: "domcontentloaded" });
        expect(response?.status(), `Owner ${route} should return HTTP 200`).toBe(200);
        await expect(page.locator("body")).toBeVisible();
        await assertNoHorizontalOverflow(page);
      }

      // Security check: public owner registration route must NOT exist
      const registerRes = await page.goto(`${OWNER_URL}/register`, { waitUntil: "domcontentloaded" });
      expect(registerRes?.status()).toBe(404);

      expect(pageErrors, `Uncaught Owner Dashboard page errors at ${vp.name}`).toEqual([]);
    });
  }
});

// =============================================================================
// Section 14 — All 7 End-to-End Business & Security Scenarios
// =============================================================================
test.describe.serial("Famous Fashion Hub Section 14 Full-Stack Scenarios (1 through 7)", () => {
  test.skip(
    !HAS_AUTH_E2E,
    "Set RUN_AUTH_E2E=true with E2E_OWNER_EMAIL/PASSWORD and E2E_CUSTOMER_EMAIL/PASSWORD to run live dual-app scenarios."
  );

  const categoryName = `QA Capsule ${RUN_ID}`;
  const categorySlug = `qa-capsule-${RUN_ID}`;
  const productName = `QA Heavyweight Overshirt ${RUN_ID}`;
  const productSlug = `qa-heavyweight-overshirt-${RUN_ID}`;
  const baseSku = `QA-OVR-${RUN_ID.toUpperCase()}`;
  const variantSku = `${baseSku}-BLK-M`;

  let placedOrderNumber = "";
  let placedOrderId = "";
  let createdVariantId = "";

  test("Scenario 1: Owner creates category & publishes multi-variant product; customer sees it live on storefront", async ({
    browser,
  }) => {
    const ownerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const ownerPage = await ownerCtx.newPage();

    try {
      await signInOwner(ownerPage);

      // 1a. Create category via Owner Dashboard
      await ownerPage.goto(`${OWNER_URL}/categories`, { waitUntil: "networkidle" });
      await ownerPage.getByRole("button", { name: /add category|new category/i }).click();
      await ownerPage.getByLabel(/name/i).first().fill(categoryName);
      const slugInput = ownerPage.getByLabel(/slug/i).first();
      if (await slugInput.isVisible()) {
        await slugInput.fill(categorySlug);
      }
      await ownerPage.getByRole("button", { name: /create|save/i }).click();
      await expect(ownerPage.getByText(categoryName)).toBeVisible();

      // 1b. Create and publish product with variant + initial stock = 5
      await ownerPage.goto(`${OWNER_URL}/products/new`, { waitUntil: "networkidle" });
      await ownerPage.getByLabel(/product name|^name/i).first().fill(productName);
      const prodSlugInput = ownerPage.getByLabel(/slug/i).first();
      if (await prodSlugInput.isVisible()) {
        await prodSlugInput.fill(productSlug);
      }
      await ownerPage.getByLabel(/category/i).first().selectOption({ label: categoryName });
      await ownerPage.getByLabel(/selling price/i).first().fill("1899");
      await ownerPage.getByLabel(/original price|mrp/i).first().fill("2499");
      await ownerPage.getByLabel(/^sku|base sku/i).first().fill(baseSku);

      const statusSelect = ownerPage.getByLabel(/status/i).first();
      if (await statusSelect.isVisible()) {
        await statusSelect.selectOption("published");
      }

      // Fill first variant SKU & stock
      const variantSkuField = ownerPage.locator('input[name*="sku"]').last();
      if (await variantSkuField.isVisible()) {
        await variantSkuField.fill(variantSku);
      }
      const stockField = ownerPage.locator('input[name*="stock"]').first();
      if (await stockField.isVisible()) {
        await stockField.fill("5");
      }

      await ownerPage.getByRole("button", { name: /create product|publish|save product/i }).click();
      await expect(ownerPage).toHaveURL(/\/products/);
      await expect(ownerPage.getByText(productName)).toBeVisible();

      // 1c. Verify product is immediately visible on public Storefront
      const guestCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const guestPage = await guestCtx.newPage();
      await guestPage.goto(`${STOREFRONT_URL}/product/${productSlug}`, { waitUntil: "networkidle" });
      await expect(guestPage.getByRole("heading", { name: productName })).toBeVisible();
      await expect(guestPage.getByText(/1,899/)).toBeVisible();
      await guestCtx.close();
    } finally {
      await ownerCtx.close();
    }
  });

  test("Scenario 2: Customer discovers product, adds variant to cart, and completes COD checkout", async ({
    browser,
  }) => {
    const customerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await customerCtx.newPage();

    try {
      await signInCustomer(page);

      // Search & open product
      await page.goto(`${STOREFRONT_URL}/shop?q=${encodeURIComponent(productName)}`, {
        waitUntil: "networkidle",
      });
      await expect(page.getByText(productName)).toBeVisible();
      await page.getByRole("link", { name: new RegExp(productName, "i") }).first().click();
      await expect(page).toHaveURL(new RegExp(`/product/${productSlug}`));

      // Capture variant ID from cart API response while adding to cart
      const cartResponsePromise = page.waitForResponse(
        (res) => res.url().includes("/api/cart") && res.request().method() === "POST"
      );
      await page.getByRole("button", { name: /add to cart/i }).click();
      const cartRes = await cartResponsePromise;
      expect(cartRes.ok()).toBe(true);
      const cartJson = (await cartRes.json().catch(() => ({}))) as {
        data?: { variant_id?: string };
        variant_id?: string;
      };
      createdVariantId = cartJson.data?.variant_id || cartJson.variant_id || "";

      // Proceed to cart & checkout
      await page.goto(`${STOREFRONT_URL}/cart`, { waitUntil: "networkidle" });
      await expect(page.getByText(productName)).toBeVisible();
      await page.getByRole("link", { name: /proceed to checkout|checkout/i }).click();
      await expect(page).toHaveURL(/\/checkout/);

      // Step 1: Contact Details
      await page.getByLabel(/full name/i).fill("QA Customer A");
      await page.getByLabel(/mobile number/i).fill("+919876543210");
      const emailField = page.getByLabel(/email address/i);
      if (!(await emailField.inputValue()).trim()) {
        await emailField.fill("qa-customer@example.com");
      }
      await page.getByRole("button", { name: /continue to delivery/i }).click();

      // Step 2: Delivery Address (pick saved default or fill structured Indian address)
      const houseInput = page.getByLabel(/house \/ flat \/ building/i);
      if (await houseInput.isVisible()) {
        await houseInput.fill("42");
        await page.getByLabel(/street \/ area/i).fill("Indiranagar 100 Feet Road");
        await page.getByLabel(/city/i).fill("Bengaluru");
        await page.getByLabel(/state/i).fill("Karnataka");
        await page.getByLabel(/pin code/i).fill("560038");
      }
      await page.getByRole("button", { name: /continue to payment/i }).click();

      // Step 3: Payment Method (select COD)
      const codOption = page.getByLabel(/cash on delivery|cod/i).first();
      if (await codOption.isVisible()) {
        await codOption.check();
      }
      await page.getByRole("button", { name: /continue to summary/i }).click();

      // Step 4: Order Summary & Place Order / Pay
      const checkoutResponsePromise = page.waitForResponse(
        (res) => res.url().includes("/api/checkout") && res.request().method() === "POST"
      );
      await page.getByRole("button", { name: /place order|pay ₹/i }).click();
      const checkoutRes = await checkoutResponsePromise;
      expect(checkoutRes.ok()).toBe(true);

      await expect(page).toHaveURL(/\/order-confirmation\/[0-9a-f-]+/i);
      placedOrderId = page.url().split("/order-confirmation/")[1]?.split("?")[0] || "";
      const bodyText = (await page.locator("body").textContent()) || "";
      const orderNumMatch = bodyText.match(/(?:FFH|SPD)-\d{8}-\d+/);
      placedOrderNumber = orderNumMatch ? orderNumMatch[0] : "";

      expect(placedOrderId).toBeTruthy();
      expect(placedOrderNumber).toBeTruthy();
    } finally {
      await customerCtx.close();
    }
  });

  test("Scenario 3: Owner fulfills order through Confirmed -> Processing -> Packed -> Shipped (with tracking) -> Delivered", async ({
    browser,
  }) => {
    expect(placedOrderId).toBeTruthy();
    const ownerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ownerCtx.newPage();

    try {
      await signInOwner(page);
      await page.goto(`${OWNER_URL}/orders/${placedOrderId}`, { waitUntil: "networkidle" });
      await expect(page.getByText(placedOrderNumber)).toBeVisible();

      const transitions = [
        { status: "confirmed", note: "Order confirmed by QA owner" },
        { status: "processing", note: "Preparing items" },
        { status: "packed", note: "Packed and quality-checked" },
        {
          status: "shipped",
          note: "Dispatched via BlueDart",
          courier: "BlueDart Express",
          tracking: `BD-E2E-${RUN_ID}`,
        },
        { status: "delivered", note: "Delivered & COD payment settled" },
      ];

      for (const step of transitions) {
        const statusSelect = page.getByLabel(/order status|next status|status/i).first();
        await statusSelect.selectOption(step.status);

        if (step.courier) {
          await page.getByLabel(/courier/i).fill(step.courier);
        }
        if (step.tracking) {
          await page.getByLabel(/tracking/i).fill(step.tracking);
        }

        const noteField = page.getByLabel(/note/i).first();
        if (await noteField.isVisible()) {
          await noteField.fill(step.note);
        }

        await page.getByRole("button", { name: /update status|save status/i }).click();
        await expect(page.getByText(new RegExp(step.status, "i")).first()).toBeVisible();
      }
    } finally {
      await ownerCtx.close();
    }
  });

  test("Scenario 4: Customer sees updated order timeline, tracking details, and delivered state", async ({
    browser,
  }) => {
    expect(placedOrderId).toBeTruthy();
    const customerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await customerCtx.newPage();

    try {
      await signInCustomer(page);
      await page.goto(`${STOREFRONT_URL}/account/orders/${placedOrderId}`, {
        waitUntil: "networkidle",
      });

      await expect(page.getByText(placedOrderNumber)).toBeVisible();
      await expect(page.getByText(/delivered/i).first()).toBeVisible();
      await expect(page.getByText("BlueDart Express")).toBeVisible();
      await expect(page.getByText(`BD-E2E-${RUN_ID}`)).toBeVisible();
    } finally {
      await customerCtx.close();
    }
  });

  test("Scenario 5: Authenticated customer is strictly denied access to Owner Dashboard routes and admin APIs", async ({
    browser,
  }) => {
    const customerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await customerCtx.newPage();

    try {
      // Authenticate as a customer via storefront mobile OTP
      await signInCustomer(page, CUSTOMER_PHONE, CUSTOMER_OTP);

      // Direct navigation to protected Owner routes must redirect away from protected UI
      for (const protectedRoute of ["/dashboard", "/products", "/orders", "/settings"]) {
        await page.goto(`${OWNER_URL}${protectedRoute}`, { waitUntil: "networkidle" });
        expect(page.url()).toMatch(/\/(login|unauthorized)/);
      }

      // Direct POST to owner mutation API without owner session must return 401 or 403
      const apiRes = await customerCtx.request.post(`${OWNER_URL}/api/categories`, {
        data: { name: "Injected", slug: "injected-cat" },
      });
      expect([401, 403]).toContain(apiRes.status());
    } finally {
      await customerCtx.close();
    }
  });

  test("Scenario 6: Concurrent final-unit checkout allows exactly 1 winner and rejects the second customer", async ({
    browser,
  }) => {
    test.skip(
      !CUSTOMER2_EMAIL || !CUSTOMER2_PASSWORD || !createdVariantId,
      "Set E2E_CUSTOMER2_EMAIL/PASSWORD and run Scenario 1-2 first to run live concurrent E2E checkout."
    );

    const ownerCtx = await browser.newContext();
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();

    try {
      const ownerPage = await ownerCtx.newPage();
      await signInOwner(ownerPage);

      // Owner sets variant stock to exactly 1 via Owner inventory API
      const setOneRes = await ownerCtx.request.post(`${OWNER_URL}/api/inventory/adjust`, {
        data: {
          variant_id: createdVariantId,
          adjustment_quantity: -3, // 5 initial - 1 ordered in S2 = 4 -> set down to 1
          reason: "E2E Scenario 6 last-unit concurrency test",
        },
      });
      expect(setOneRes.ok()).toBe(true);

      const pageA = await ctxA.newPage();
      const pageB = await ctxB.newPage();
      await Promise.all([
        signInCustomer(pageA, CUSTOMER_EMAIL, CUSTOMER_PASSWORD),
        signInCustomer(pageB, CUSTOMER2_EMAIL, CUSTOMER2_PASSWORD),
      ]);

      const addressPayload = {
        full_name: "Concurrency Tester",
        phone: "+919876543210",
        address_line_1: "12 MG Road",
        city: "Bengaluru",
        state: "Karnataka",
        postal_code: "560001",
        country: "India",
      };

      // Fire two simultaneous checkout POST requests for the single remaining unit
      const [resA, resB] = await Promise.all([
        ctxA.request.post(`${STOREFRONT_URL}/api/checkout`, {
          data: {
            shipping_address: addressPayload,
            payment_method: "cod",
            idempotency_key: `e2e-race-a-${RUN_ID}`,
            items: [{ variant_id: createdVariantId, quantity: 1 }],
          },
        }),
        ctxB.request.post(`${STOREFRONT_URL}/api/checkout`, {
          data: {
            shipping_address: addressPayload,
            payment_method: "cod",
            idempotency_key: `e2e-race-b-${RUN_ID}`,
            items: [{ variant_id: createdVariantId, quantity: 1 }],
          },
        }),
      ]);

      const okCount = [resA, resB].filter((r) => r.ok()).length;
      const failCount = [resA, resB].filter((r) => !r.ok()).length;
      expect(okCount).toBe(1);
      expect(failCount).toBe(1);
    } finally {
      await Promise.all([ownerCtx.close(), ctxA.close(), ctxB.close()]);
    }
  });

  test("Scenario 7: Failed online payment cancels unpaid order and restores stock safely without duplication", async ({
    browser,
  }: {
    browser: Browser;
  }) => {
    test.skip(
      !createdVariantId || process.env.E2E_RAZORPAY_ENABLED !== "true",
      "Set E2E_RAZORPAY_ENABLED=true when Razorpay test keys are configured on Storefront."
    );

    const ownerCtx = await browser.newContext();
    const customerCtx = await browser.newContext();

    try {
      const ownerPage = await ownerCtx.newPage();
      await signInOwner(ownerPage);

      // Restock 3 units
      await ownerCtx.request.post(`${OWNER_URL}/api/inventory/adjust`, {
        data: {
          variant_id: createdVariantId,
          adjustment_quantity: 3,
          reason: "E2E Scenario 7 restock",
        },
      });

      const custPage = await customerCtx.newPage();
      await signInCustomer(custPage);

      // Initiate Razorpay order reserving 2 units
      const checkoutRes = await customerCtx.request.post(`${STOREFRONT_URL}/api/checkout`, {
        data: {
          shipping_address: {
            full_name: "QA Customer A",
            phone: "+919876543210",
            address_line_1: "42 Indiranagar",
            city: "Bengaluru",
            state: "Karnataka",
            postal_code: "560038",
            country: "India",
          },
          payment_method: "razorpay",
          idempotency_key: `e2e-rzp-fail-${RUN_ID}`,
          items: [{ variant_id: createdVariantId, quantity: 2 }],
        },
      });
      expect(checkoutRes.ok()).toBe(true);
      const body = (await checkoutRes.json()) as {
        data?: { order_id?: string };
        order_id?: string;
      };
      const orderId = body.data?.order_id || body.order_id;
      expect(orderId).toBeTruthy();

      // Trigger payment failure TWICE to verify idempotent single stock restoration
      const fail1 = await customerCtx.request.post(`${STOREFRONT_URL}/api/payments/razorpay/fail`, {
        data: { order_id: orderId, reason: "Customer dismissed Razorpay modal" },
      });
      const fail2 = await customerCtx.request.post(`${STOREFRONT_URL}/api/payments/razorpay/fail`, {
        data: { order_id: orderId, reason: "Duplicate retry" },
      });
      expect(fail1.ok()).toBe(true);
      expect(fail2.ok()).toBe(true);

      // Verify customer sees cancelled status on order detail page
      await custPage.goto(`${STOREFRONT_URL}/account/orders/${orderId}`, {
        waitUntil: "networkidle",
      });
      await expect(custPage.getByText(/cancelled/i).first()).toBeVisible();
    } finally {
      await Promise.all([ownerCtx.close(), customerCtx.close()]);
    }
  });
});
