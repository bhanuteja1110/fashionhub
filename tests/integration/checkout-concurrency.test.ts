import { createHmac, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  calculateOrderTotals,
  normalizeCouponCode,
  shouldRestoreStockOnTransition,
  validateCoupon,
} from "@spread/shared/domain";
import { verifyRazorpayWebhookSignature } from "@spread/shared/payments";
import type {
  Coupon,
  InventoryAdjustment,
  Order,
  OrderStatus,
  OrderStatusHistory,
  Payment,
  PaymentMethod,
  ProductVariant,
  ShippingAddressSnapshot,
  TaxConfiguration,
} from "@spread/shared/types";

/**
 * Cooperative async mutex that mirrors PostgreSQL `SELECT ... FOR UPDATE` and
 * `pg_advisory_xact_lock(...)` serialization semantics in-process.
 * Locks acquired in ascending key order guarantee zero deadlocks across concurrent transactions.
 */
class AsyncLockManager {
  private queues = new Map<string, Promise<void>>();

  async acquire(key: string): Promise<() => void> {
    let releaseCurrent!: () => void;
    const currentLock = new Promise<void>((resolve) => {
      releaseCurrent = resolve;
    });

    const previous = this.queues.get(key) ?? Promise.resolve();
    const tail = previous.then(() => currentLock);
    this.queues.set(key, tail);

    await previous;

    return () => {
      releaseCurrent();
      if (this.queues.get(key) === tail) {
        this.queues.delete(key);
      }
    };
  }

  async withLocks<T>(keys: string[], fn: () => Promise<T>): Promise<T> {
    const uniqueSorted = Array.from(new Set(keys)).sort();
    const releases: (() => void)[] = [];
    try {
      for (const key of uniqueSorted) {
        releases.push(await this.acquire(key));
      }
      return await fn();
    } finally {
      for (let i = releases.length - 1; i >= 0; i--) {
        releases[i]!();
      }
    }
  }
}

interface SimulatedProduct {
  id: string;
  name: string;
  selling_price: number;
  product_status: "draft" | "published" | "archived";
  track_inventory: boolean;
  continue_selling_out_of_stock: boolean;
  requires_shipping: boolean;
}

interface SimulatedOrderItem {
  order_id: string;
  product_id: string;
  variant_id: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

/**
 * Deterministic in-memory transactional simulator mirroring the exact ACID logic
 * in `supabase/migrations/20261211000003_transactional_rpcs.sql`.
 */
class TransactionalCommerceSimulator {
  private locks = new AsyncLockManager();
  private orderSeq = 1000;

  products = new Map<string, SimulatedProduct>();
  variants = new Map<string, ProductVariant>();
  coupons = new Map<string, Coupon>();
  couponRedemptions: { coupon_id: string; user_id: string; order_id: string }[] = [];
  orders = new Map<string, Order>();
  ordersByIdempotencyKey = new Map<string, Order>();
  orderItems: SimulatedOrderItem[] = [];
  payments = new Map<string, Payment>();
  statusHistory: OrderStatusHistory[] = [];
  inventoryAdjustments: InventoryAdjustment[] = [];
  webhookEvents = new Map<string, { event_id: string; event_type: string }>();

  shippingCharge = 99;
  freeShippingThreshold = 999;
  taxConfig: TaxConfiguration = {
    enabled: true,
    rate_percent: 18,
    inclusive: true,
    label: "GST",
  };

  /** Artificial async yield to expose any unprotected read-modify-write race condition. */
  private async yieldTurn(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }

  async placeOrderTransactional(params: {
    userId: string;
    shippingAddress: ShippingAddressSnapshot;
    paymentMethod: PaymentMethod;
    idempotencyKey: string;
    items: { variant_id: string; quantity: number }[];
    couponCode?: string | null;
  }) {
    const cleanIdemKey = params.idempotencyKey.trim();

    // Step 1: pg_advisory_xact_lock on idempotency key
    return this.locks.withLocks([`idem:${cleanIdemKey}`], async () => {
      const existing = this.ordersByIdempotencyKey.get(cleanIdemKey);
      if (existing) {
        if (existing.user_id !== params.userId) {
          throw new Error("Idempotency key conflict");
        }
        return {
          order_id: existing.id,
          order_number: existing.order_number,
          order_status: existing.order_status,
          payment_method: existing.payment_method,
          payment_status: existing.payment_status,
          total_amount: existing.total_amount,
          idempotent_replay: true,
        };
      }

      // Aggregate & deduplicate requested items by variant_id
      const aggregated = new Map<string, number>();
      for (const item of params.items) {
        if (item.quantity <= 0) {
          throw new Error("Item quantity must be greater than zero");
        }
        aggregated.set(item.variant_id, (aggregated.get(item.variant_id) ?? 0) + item.quantity);
      }

      const lockKeys = Array.from(aggregated.keys()).map((id) => `variant:${id}`);
      const normalizedCoupon = params.couponCode ? normalizeCouponCode(params.couponCode) : null;
      if (normalizedCoupon) {
        lockKeys.push(`coupon:${normalizedCoupon}`);
      }

      // Step 2: Acquire FOR UPDATE row locks in deterministic ascending key order (deadlock-free)
      return this.locks.withLocks(lockKeys, async () => {
        const lineSnapshots: {
          product: SimulatedProduct;
          variant: ProductVariant;
          quantity: number;
          unitPrice: number;
        }[] = [];

        const sortedVariantIds = Array.from(aggregated.keys()).sort();
        for (const variantId of sortedVariantIds) {
          const quantity = aggregated.get(variantId)!;
          const variant = this.variants.get(variantId);
          if (!variant) {
            throw new Error(`Product variant not found: ${variantId}`);
          }
          const product = this.products.get(variant.product_id);
          if (!product || product.product_status !== "published" || !variant.is_available) {
            throw new Error(`Product "${product?.name ?? variantId}" is currently unavailable`);
          }

          // Simulate I/O latency between stock check and decrement to prove locking prevents races
          await this.yieldTurn();

          if (
            product.track_inventory &&
            !product.continue_selling_out_of_stock &&
            variant.stock_quantity < quantity
          ) {
            throw new Error(
              `Insufficient stock for "${product.name}" (${variant.title}): requested ${quantity}, available ${variant.stock_quantity}`
            );
          }

          // Server-side price lookup ONLY
          const unitPrice = variant.price_override ?? product.selling_price;
          lineSnapshots.push({ product, variant, quantity, unitPrice });
        }

        // Coupon validation under FOR UPDATE lock
        const preDiscountSubtotal = lineSnapshots.reduce(
          (sum, line) => sum + line.unitPrice * line.quantity,
          0
        );
        let discountAmount = 0;
        let appliedCoupon: Coupon | null = null;
        if (normalizedCoupon) {
          const coupon = this.coupons.get(normalizedCoupon) ?? null;
          const customerCount = coupon
            ? this.couponRedemptions.filter(
                (r) => r.coupon_id === coupon.id && r.user_id === params.userId
              ).length
            : 0;
          const validation = validateCoupon({
            coupon,
            subtotal: preDiscountSubtotal,
            customerRedemptionCount: customerCount,
          });
          if (!validation.valid) {
            throw new Error(validation.reason);
          }
          appliedCoupon = validation.coupon;
          discountAmount = validation.discountAmount;
        }

        const totals = calculateOrderTotals({
          items: lineSnapshots.map((line) => ({
            unitPrice: line.unitPrice,
            quantity: line.quantity,
            requiresShipping: line.product.requires_shipping,
          })),
          discountAmount,
          shippingCharge: this.shippingCharge,
          freeShippingThreshold: this.freeShippingThreshold,
          taxConfig: this.taxConfig,
        });

        // Commit order, items, atomic stock decrement, payment, and history
        this.orderSeq += 1;
        const now = new Date().toISOString();
        const orderId = randomUUID();
        const orderNumber = `FFH-20261211-${String(this.orderSeq).padStart(5, "0")}`;
        const initialPaymentStatus = params.paymentMethod === "razorpay" ? "pending" : "unpaid";

        const order: Order = {
          id: orderId,
          order_number: orderNumber,
          user_id: params.userId,
          idempotency_key: cleanIdemKey,
          order_status: "pending",
          payment_method: params.paymentMethod,
          payment_status: initialPaymentStatus,
          subtotal: totals.subtotal,
          shipping_charge: totals.shippingCharge,
          discount_amount: totals.discountAmount,
          tax_amount: totals.taxAmount,
          total_amount: totals.totalAmount,
          cod_advance_amount: 0,
          cod_balance_amount: params.paymentMethod === "cod" ? totals.totalAmount : 0,
          coupon_code: normalizedCoupon,
          shipping_address_snapshot: params.shippingAddress,
          customer_name_snapshot: params.shippingAddress.full_name,
          customer_email_snapshot: `${params.userId}@example.com`,
          customer_phone_snapshot: params.shippingAddress.phone,
          courier_name: null,
          tracking_number: null,
          shipped_at: null,
          delivered_at: null,
          cancelled_at: null,
          stock_restored_at: null,
          notes: null,
          created_at: now,
          updated_at: now,
        };

        this.orders.set(orderId, order);
        this.ordersByIdempotencyKey.set(cleanIdemKey, order);

        for (const line of lineSnapshots) {
          this.orderItems.push({
            order_id: orderId,
            product_id: line.product.id,
            variant_id: line.variant.id,
            quantity: line.quantity,
            unit_price: line.unitPrice,
            total_price: line.unitPrice * line.quantity,
          });

          if (line.product.track_inventory) {
            const prev = line.variant.stock_quantity;
            const next = Math.max(0, prev - line.quantity);
            line.variant.stock_quantity = next;
            this.inventoryAdjustments.push({
              id: randomUUID(),
              product_id: line.product.id,
              variant_id: line.variant.id,
              previous_quantity: prev,
              adjustment_quantity: next - prev,
              new_quantity: next,
              reason: `Order placed: ${orderNumber}`,
              adjusted_by: params.userId,
              created_at: now,
            });
          }
        }

        this.payments.set(orderId, {
          id: randomUUID(),
          order_id: orderId,
          payment_gateway: params.paymentMethod,
          gateway_order_id: params.paymentMethod === "razorpay" ? `order_rzp_${this.orderSeq}` : null,
          gateway_payment_id: null,
          amount: totals.totalAmount,
          payment_status: initialPaymentStatus,
          transaction_reference: null,
          webhook_event_id: null,
          verified_at: null,
          created_at: now,
          updated_at: now,
        });

        this.statusHistory.push({
          id: randomUUID(),
          order_id: orderId,
          previous_status: null,
          new_status: "pending",
          note:
            params.paymentMethod === "cod"
              ? "Order placed with Cash on Delivery"
              : "Order created awaiting online payment verification",
          changed_by: params.userId,
          created_at: now,
        });

        if (appliedCoupon) {
          appliedCoupon.usage_count += 1;
          this.couponRedemptions.push({
            coupon_id: appliedCoupon.id,
            user_id: params.userId,
            order_id: orderId,
          });
        }

        return {
          order_id: order.id,
          order_number: order.order_number,
          order_status: order.order_status,
          payment_method: order.payment_method,
          payment_status: order.payment_status,
          total_amount: order.total_amount,
          idempotent_replay: false,
        };
      });
    });
  }

  async restoreOrderStockTransactional(orderId: string, reason: string) {
    return this.locks.withLocks([`order:${orderId}`], async () => {
      const order = this.orders.get(orderId);
      if (!order) throw new Error("Order not found");

      // Idempotency guard: stock can NEVER be restored twice
      if (order.stock_restored_at !== null) {
        return {
          order_id: order.id,
          restored: false,
          already_restored_at: order.stock_restored_at,
          items_restored: 0,
        };
      }

      const items = this.orderItems.filter((i) => i.order_id === orderId);
      const lockKeys = items.map((i) => `variant:${i.variant_id}`);

      return this.locks.withLocks(lockKeys, async () => {
        await this.yieldTurn();
        const now = new Date().toISOString();
        let restoredCount = 0;

        for (const item of items) {
          const variant = this.variants.get(item.variant_id);
          const product = variant ? this.products.get(variant.product_id) : undefined;
          if (variant && product?.track_inventory) {
            const prev = variant.stock_quantity;
            const next = prev + item.quantity;
            variant.stock_quantity = next;
            this.inventoryAdjustments.push({
              id: randomUUID(),
              product_id: product.id,
              variant_id: variant.id,
              previous_quantity: prev,
              adjustment_quantity: item.quantity,
              new_quantity: next,
              reason,
              adjusted_by: null,
              created_at: now,
            });
            restoredCount += 1;
          }
        }

        order.stock_restored_at = now;
        order.updated_at = now;

        return {
          order_id: order.id,
          restored: true,
          stock_restored_at: now,
          items_restored: restoredCount,
        };
      });
    });
  }

  async markPaymentFailedTransactional(params: {
    orderId: string;
    gatewayPaymentId?: string;
    webhookEventId?: string;
    reason?: string;
  }) {
    const orderResult = await this.locks.withLocks([`order:${params.orderId}`], async () => {
      const order = this.orders.get(params.orderId);
      if (!order) throw new Error("Order not found");

      if (order.payment_status === "paid") {
        return {
          order_id: order.id,
          order_status: order.order_status,
          payment_status: order.payment_status,
          ignored_already_paid: true,
          needsRestore: false,
        };
      }

      const now = new Date().toISOString();
      const payment = this.payments.get(order.id);
      if (payment) {
        payment.payment_status = "failed";
        if (params.gatewayPaymentId) payment.gateway_payment_id = params.gatewayPaymentId;
        if (params.webhookEventId) payment.webhook_event_id = params.webhookEventId;
        payment.updated_at = now;
      }

      const shouldRestore = shouldRestoreStockOnTransition(
        order.order_status,
        "cancelled",
        order.stock_restored_at
      );

      if (order.order_status !== "cancelled") {
        const prevStatus: OrderStatus = order.order_status;
        order.order_status = "cancelled";
        order.payment_status = "failed";
        order.cancelled_at = now;
        order.updated_at = now;
        this.statusHistory.push({
          id: randomUUID(),
          order_id: order.id,
          previous_status: prevStatus,
          new_status: "cancelled",
          note: params.reason ?? "Online payment failed",
          changed_by: null,
          created_at: now,
        });
      } else {
        order.payment_status = "failed";
        order.updated_at = now;
      }

      return {
        order_id: order.id,
        order_status: order.order_status,
        payment_status: order.payment_status,
        ignored_already_paid: false,
        needsRestore: shouldRestore || order.stock_restored_at === null,
      };
    });

    if (orderResult.ignored_already_paid) {
      return { ...orderResult, stock_restored: false };
    }

    const restore = await this.restoreOrderStockTransactional(
      params.orderId,
      params.reason ?? "Online payment failed"
    );
    return {
      order_id: orderResult.order_id,
      order_status: orderResult.order_status,
      payment_status: orderResult.payment_status,
      ignored_already_paid: false,
      stock_restored: restore.restored,
    };
  }

  async verifyPaymentAndConfirmOrder(params: {
    orderId: string;
    gatewayOrderId: string;
    gatewayPaymentId: string;
    webhookEventId?: string;
  }) {
    return this.locks.withLocks([`order:${params.orderId}`], async () => {
      const order = this.orders.get(params.orderId);
      if (!order) throw new Error("Order not found");

      if (order.payment_status === "paid") {
        return {
          order_id: order.id,
          order_status: order.order_status,
          payment_status: order.payment_status,
          already_verified: true,
        };
      }

      const now = new Date().toISOString();
      const payment = this.payments.get(order.id);
      if (payment) {
        payment.gateway_order_id = params.gatewayOrderId;
        payment.gateway_payment_id = params.gatewayPaymentId;
        payment.payment_status = "paid";
        payment.verified_at = now;
        if (params.webhookEventId) payment.webhook_event_id = params.webhookEventId;
      }

      const prevStatus = order.order_status;
      order.payment_status = "paid";
      if (order.order_status === "pending") {
        order.order_status = "confirmed";
        this.statusHistory.push({
          id: randomUUID(),
          order_id: order.id,
          previous_status: prevStatus,
          new_status: "confirmed",
          note: `Payment verified (${params.gatewayPaymentId})`,
          changed_by: null,
          created_at: now,
        });
      }

      return {
        order_id: order.id,
        order_status: order.order_status,
        payment_status: "paid" as const,
        already_verified: false,
      };
    });
  }

  /**
   * Simulates `/api/webhooks/razorpay` with HMAC-SHA256 verification and
   * `webhook_events.event_id` unique deduplication.
   */
  async processRazorpayWebhook(params: {
    rawBody: string;
    signature: string;
    webhookSecret: string;
    eventId: string;
  }): Promise<{ status: number; duplicate?: boolean; processed?: boolean; error?: string }> {
    const validSig = verifyRazorpayWebhookSignature({
      rawBody: params.rawBody,
      signature: params.signature,
      secret: params.webhookSecret,
    });
    if (!validSig) {
      return { status: 401, error: "Invalid webhook signature" };
    }

    const payload = JSON.parse(params.rawBody) as {
      event: "payment.captured" | "payment.failed";
      order_id: string;
      gateway_order_id: string;
      gateway_payment_id: string;
    };

    // Atomic webhook_events unique event_id lock
    const claimed = await this.locks.withLocks([`webhook:${params.eventId}`], async () => {
      if (this.webhookEvents.has(params.eventId)) {
        return false;
      }
      await this.yieldTurn();
      this.webhookEvents.set(params.eventId, {
        event_id: params.eventId,
        event_type: payload.event,
      });
      return true;
    });

    if (!claimed) {
      return { status: 200, duplicate: true, processed: false };
    }

    if (payload.event === "payment.captured") {
      await this.verifyPaymentAndConfirmOrder({
        orderId: payload.order_id,
        gatewayOrderId: payload.gateway_order_id,
        gatewayPaymentId: payload.gateway_payment_id,
        webhookEventId: params.eventId,
      });
    } else if (payload.event === "payment.failed") {
      await this.markPaymentFailedTransactional({
        orderId: payload.order_id,
        gatewayPaymentId: payload.gateway_payment_id,
        webhookEventId: params.eventId,
        reason: "Razorpay webhook payment.failed",
      });
    }

    return { status: 200, duplicate: false, processed: true };
  }
}

const SAMPLE_ADDRESS: ShippingAddressSnapshot = {
  full_name: "Asha Rao",
  phone: "+919876543210",
  address_line_1: "42 Indiranagar",
  city: "Bengaluru",
  state: "Karnataka",
  postal_code: "560038",
  country: "India",
};

function createTestSimulator(initialStock: number) {
  const sim = new TransactionalCommerceSimulator();
  const productId = "20000000-0000-4000-8000-000000000001";
  const variantId = "40000000-0000-4000-8000-000000000001";

  sim.products.set(productId, {
    id: productId,
    name: "Heavyweight Supima Cotton Crew Tee",
    selling_price: 1299,
    product_status: "published",
    track_inventory: true,
    continue_selling_out_of_stock: false,
    requires_shipping: true,
  });

  sim.variants.set(variantId, {
    id: variantId,
    product_id: productId,
    title: "Obsidian Black / M",
    sku: "FFH-CLO-TEE-BLK-M",
    attributes: { Color: "Obsidian Black", Size: "M" },
    attributes_fingerprint: "color=obsidian black|size=m",
    price_override: null,
    original_price_override: null,
    stock_quantity: initialStock,
    is_available: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });

  return { sim, productId, variantId };
}

describe("Scenario 6 — Concurrent last-unit checkout race condition", () => {
  it("serializes two concurrent customers racing for the final 1 unit so exactly 1 succeeds and stock ends at 0 (never -1)", async () => {
    const { sim, variantId } = createTestSimulator(1);

    const results = await Promise.allSettled([
      sim.placeOrderTransactional({
        userId: "customer-a",
        shippingAddress: { ...SAMPLE_ADDRESS, full_name: "Customer A" },
        paymentMethod: "cod",
        idempotencyKey: "race-idem-customer-a-001",
        items: [{ variant_id: variantId, quantity: 1 }],
      }),
      sim.placeOrderTransactional({
        userId: "customer-b",
        shippingAddress: { ...SAMPLE_ADDRESS, full_name: "Customer B" },
        paymentMethod: "cod",
        idempotencyKey: "race-idem-customer-b-002",
        items: [{ variant_id: variantId, quantity: 1 }],
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason.message).toMatch(/Insufficient stock/i);

    // Stock MUST end at 0 — never negative!
    expect(sim.variants.get(variantId)!.stock_quantity).toBe(0);
    expect(sim.orders.size).toBe(1);
    expect(sim.inventoryAdjustments).toHaveLength(1);
    expect(sim.inventoryAdjustments[0]!.adjustment_quantity).toBe(-1);
  });

  it("handles 10 concurrent checkouts competing for 3 remaining units without overselling", async () => {
    const { sim, variantId } = createTestSimulator(3);

    const attempts = Array.from({ length: 10 }, (_, idx) =>
      sim.placeOrderTransactional({
        userId: `customer-${idx}`,
        shippingAddress: SAMPLE_ADDRESS,
        paymentMethod: "cod",
        idempotencyKey: `burst-idem-key-${idx}-0000`,
        items: [{ variant_id: variantId, quantity: 1 }],
      })
    );

    const settled = await Promise.allSettled(attempts);
    const successes = settled.filter((r) => r.status === "fulfilled");
    const failures = settled.filter((r) => r.status === "rejected");

    expect(successes).toHaveLength(3);
    expect(failures).toHaveLength(7);
    expect(sim.variants.get(variantId)!.stock_quantity).toBe(0);
    expect(sim.orders.size).toBe(3);
  });

  it("avoids deadlocks when concurrent multi-item checkouts request the same two variants in opposite orders", async () => {
    const { sim, productId, variantId: variantA } = createTestSimulator(2);
    const variantB = "40000000-0000-4000-8000-000000000099";
    sim.variants.set(variantB, {
      id: variantB,
      product_id: productId,
      title: "Cloud White / L",
      sku: "FFH-CLO-TEE-WHT-L",
      attributes: { Color: "Cloud White", Size: "L" },
      attributes_fingerprint: "color=cloud white|size=l",
      price_override: null,
      original_price_override: null,
      stock_quantity: 2,
      is_available: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const [resA, resB] = await Promise.all([
      sim.placeOrderTransactional({
        userId: "customer-a",
        shippingAddress: SAMPLE_ADDRESS,
        paymentMethod: "cod",
        idempotencyKey: "deadlock-test-a-001",
        items: [
          { variant_id: variantB, quantity: 1 },
          { variant_id: variantA, quantity: 1 },
        ],
      }),
      sim.placeOrderTransactional({
        userId: "customer-b",
        shippingAddress: SAMPLE_ADDRESS,
        paymentMethod: "cod",
        idempotencyKey: "deadlock-test-b-002",
        items: [
          { variant_id: variantA, quantity: 1 },
          { variant_id: variantB, quantity: 1 },
        ],
      }),
    ]);

    expect(resA.order_id).not.toBe(resB.order_id);
    expect(sim.variants.get(variantA)!.stock_quantity).toBe(0);
    expect(sim.variants.get(variantB)!.stock_quantity).toBe(0);
  });
});

describe("Checkout idempotency & concurrent coupon limit enforcement", () => {
  it("returns the same order on sequential and concurrent duplicate idempotency_key submissions without double-decrementing stock", async () => {
    const { sim, variantId } = createTestSimulator(5);
    const sharedKey = "idem-duplicate-submit-12345";

    // Fire 3 concurrent retries with identical idempotency key (e.g., impatient double-clicks)
    const [first, second, third] = await Promise.all([
      sim.placeOrderTransactional({
        userId: "customer-a",
        shippingAddress: SAMPLE_ADDRESS,
        paymentMethod: "cod",
        idempotencyKey: sharedKey,
        items: [{ variant_id: variantId, quantity: 2 }],
      }),
      sim.placeOrderTransactional({
        userId: "customer-a",
        shippingAddress: SAMPLE_ADDRESS,
        paymentMethod: "cod",
        idempotencyKey: sharedKey,
        items: [{ variant_id: variantId, quantity: 2 }],
      }),
      sim.placeOrderTransactional({
        userId: "customer-a",
        shippingAddress: SAMPLE_ADDRESS,
        paymentMethod: "cod",
        idempotencyKey: sharedKey,
        items: [{ variant_id: variantId, quantity: 2 }],
      }),
    ]);

    expect(first.order_id).toBe(second.order_id);
    expect(second.order_id).toBe(third.order_id);
    expect([first, second, third].filter((r) => !r.idempotent_replay)).toHaveLength(1);
    expect([first, second, third].filter((r) => r.idempotent_replay)).toHaveLength(2);

    // Stock decremented ONCE (5 -> 3), only 1 order & 1 payment created
    expect(sim.variants.get(variantId)!.stock_quantity).toBe(3);
    expect(sim.orders.size).toBe(1);
    expect(sim.payments.size).toBe(1);

    // Different user reusing the same idempotency key is rejected
    await expect(
      sim.placeOrderTransactional({
        userId: "customer-evil",
        shippingAddress: SAMPLE_ADDRESS,
        paymentMethod: "cod",
        idempotencyKey: sharedKey,
        items: [{ variant_id: variantId, quantity: 1 }],
      })
    ).rejects.toThrow(/Idempotency key conflict/i);
  });

  it("serializes concurrent redemptions against a coupon with usage_limit = 1", async () => {
    const { sim, variantId } = createTestSimulator(10);
    sim.coupons.set("FLASH1", {
      id: "50000000-0000-4000-8000-000000000099",
      code: "FLASH1",
      discount_type: "fixed",
      discount_value: 200,
      minimum_purchase: 500,
      maximum_discount: null,
      start_at: null,
      expires_at: null,
      usage_limit: 1,
      usage_count: 0,
      per_customer_limit: 1,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const settled = await Promise.allSettled([
      sim.placeOrderTransactional({
        userId: "customer-a",
        shippingAddress: SAMPLE_ADDRESS,
        paymentMethod: "cod",
        idempotencyKey: "coupon-race-a-001",
        items: [{ variant_id: variantId, quantity: 1 }],
        couponCode: "flash1",
      }),
      sim.placeOrderTransactional({
        userId: "customer-b",
        shippingAddress: SAMPLE_ADDRESS,
        paymentMethod: "cod",
        idempotencyKey: "coupon-race-b-002",
        items: [{ variant_id: variantId, quantity: 1 }],
        couponCode: "FLASH1",
      }),
    ]);

    expect(settled.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(settled.filter((r) => r.status === "rejected")).toHaveLength(1);
    expect(sim.coupons.get("FLASH1")!.usage_count).toBe(1);
    expect(sim.variants.get(variantId)!.stock_quantity).toBe(9);
  });
});

describe("Scenario 7 — Failed online payment safe stock restoration & duplicate webhook prevention", () => {
  const webhookSecret = "whsec_concurrency_test_secret";

  function signWebhook(body: string): string {
    return createHmac("sha256", webhookSecret).update(body, "utf8").digest("hex");
  }

  it("restores stock ONCE on failed online payment and prevents double restoration across repeated calls and concurrent webhooks", async () => {
    const { sim, variantId } = createTestSimulator(5);

    const placed = await sim.placeOrderTransactional({
      userId: "customer-online",
      shippingAddress: SAMPLE_ADDRESS,
      paymentMethod: "razorpay",
      idempotencyKey: "razorpay-fail-test-001",
      items: [{ variant_id: variantId, quantity: 2 }],
    });

    expect(placed.order_status).toBe("pending");
    expect(placed.payment_status).toBe("pending");
    expect(sim.variants.get(variantId)!.stock_quantity).toBe(3);

    // Payment fails -> order cancelled, payment failed, stock restored 3 -> 5
    const firstFail = await sim.markPaymentFailedTransactional({
      orderId: placed.order_id,
      gatewayPaymentId: "pay_fail_001",
      reason: "Bank declined authorization",
    });

    expect(firstFail.order_status).toBe("cancelled");
    expect(firstFail.payment_status).toBe("failed");
    expect(firstFail.stock_restored).toBe(true);
    expect(sim.variants.get(variantId)!.stock_quantity).toBe(5);
    expect(sim.orders.get(placed.order_id)!.stock_restored_at).not.toBeNull();

    // Repeated failure callback AND direct stock restoration attempt MUST NOT restore stock twice!
    const [secondFail, directRestore] = await Promise.all([
      sim.markPaymentFailedTransactional({
        orderId: placed.order_id,
        gatewayPaymentId: "pay_fail_001",
        reason: "Duplicate client dismiss",
      }),
      sim.restoreOrderStockTransactional(placed.order_id, "Manual retry"),
    ]);

    expect(secondFail.stock_restored).toBe(false);
    expect(directRestore.restored).toBe(false);
    // Stock MUST remain 5 — NEVER 7 or 9!
    expect(sim.variants.get(variantId)!.stock_quantity).toBe(5);

    // Exactly 2 audit entries: -2 on order placement, +2 on first restoration
    const deltas = sim.inventoryAdjustments.map((a) => a.adjustment_quantity);
    expect(deltas).toEqual([-2, 2]);
  });

  it("deduplicates duplicate Razorpay webhook_event_id deliveries and rejects forged webhook signatures", async () => {
    const { sim, variantId } = createTestSimulator(4);

    const placed = await sim.placeOrderTransactional({
      userId: "customer-webhook",
      shippingAddress: SAMPLE_ADDRESS,
      paymentMethod: "razorpay",
      idempotencyKey: "razorpay-webhook-test-001",
      items: [{ variant_id: variantId, quantity: 1 }],
    });

    const rawBody = JSON.stringify({
      event: "payment.captured",
      order_id: placed.order_id,
      gateway_order_id: "order_rzp_1001",
      gateway_payment_id: "pay_verified_999",
    });
    const validSig = signWebhook(rawBody);

    // Forged signature rejected before mutating state or storing event_id
    const forged = await sim.processRazorpayWebhook({
      rawBody,
      signature: "0".repeat(64),
      webhookSecret,
      eventId: "evt_captured_001",
    });
    expect(forged.status).toBe(401);
    expect(sim.webhookEvents.size).toBe(0);
    expect(sim.orders.get(placed.order_id)!.payment_status).toBe("pending");

    // Two concurrent deliveries with the SAME webhook_event_id -> processed once, second ignored as duplicate
    const [delivery1, delivery2] = await Promise.all([
      sim.processRazorpayWebhook({
        rawBody,
        signature: validSig,
        webhookSecret,
        eventId: "evt_captured_001",
      }),
      sim.processRazorpayWebhook({
        rawBody,
        signature: validSig,
        webhookSecret,
        eventId: "evt_captured_001",
      }),
    ]);

    expect(delivery1.status).toBe(200);
    expect(delivery2.status).toBe(200);
    expect([delivery1, delivery2].filter((d) => d.processed)).toHaveLength(1);
    expect([delivery1, delivery2].filter((d) => d.duplicate)).toHaveLength(1);
    expect(sim.webhookEvents.size).toBe(1);

    const order = sim.orders.get(placed.order_id)!;
    expect(order.payment_status).toBe("paid");
    expect(order.order_status).toBe("confirmed");

    // Late/spurious payment.failed event MUST NEVER cancel or restore stock of an already-paid order
    const lateFailure = await sim.markPaymentFailedTransactional({
      orderId: placed.order_id,
      gatewayPaymentId: "pay_late_fail",
    });
    expect(lateFailure.ignored_already_paid).toBe(true);
    expect(lateFailure.stock_restored).toBe(false);
    expect(sim.orders.get(placed.order_id)!.order_status).toBe("confirmed");
    expect(sim.orders.get(placed.order_id)!.payment_status).toBe("paid");
    expect(sim.variants.get(variantId)!.stock_quantity).toBe(3);
  });
});
