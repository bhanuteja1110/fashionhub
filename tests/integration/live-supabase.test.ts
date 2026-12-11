import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PUBLIC_PRODUCT_COLUMNS,
  createAttributesFingerprint,
  getPublicEnv,
  getServerEnv,
  isSupabaseAdminConfigured,
  type Database,
  type PlaceOrderRpcResult,
  type RestoreOrderStockRpcResult,
  type TypedSupabaseClient,
  type UpdateOrderStatusRpcResult,
} from "@spread/shared";

const LIVE_TESTS_ENABLED =
  process.env.RUN_LIVE_SUPABASE_TESTS === "true" && isSupabaseAdminConfigured();

function createAnonSupabaseClient(): TypedSupabaseClient {
  const { supabaseUrl, supabaseAnonKey } = getPublicEnv();
  return createClient<Database>(supabaseUrl, supabaseAnonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function createServiceSupabaseClient(): TypedSupabaseClient {
  const { supabaseUrl, supabaseServiceRoleKey } = getServerEnv();
  return createClient<Database>(supabaseUrl, supabaseServiceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

describe("Live Supabase integration gate", () => {
  it("skips live PostgreSQL tests cleanly unless RUN_LIVE_SUPABASE_TESTS=true and real Supabase credentials are provided", () => {
    if (!LIVE_TESTS_ENABLED) {
      expect(
        process.env.RUN_LIVE_SUPABASE_TESTS !== "true" || !isSupabaseAdminConfigured()
      ).toBe(true);
    } else {
      expect(isSupabaseAdminConfigured()).toBe(true);
    }
  });
});

describe.skipIf(!LIVE_TESTS_ENABLED)(
  "Live Supabase PostgreSQL End-to-End Integration (Auth, RLS, Checkout, Concurrency, Lifecycle)",
  () => {
    const runTag = `qa-${Date.now()}-${randomUUID().slice(0, 6)}`;
    const testPassword = `SpreadQa!${randomUUID().slice(0, 12)}`;

    let admin: TypedSupabaseClient;
    let anon: TypedSupabaseClient;
    let ownerClient: TypedSupabaseClient;
    let customerAClient: TypedSupabaseClient;
    let customerBClient: TypedSupabaseClient;

    let ownerUserId = "";
    let customerAUserId = "";
    let customerBUserId = "";

    let createdCategoryId = "";
    let createdProductId = "";
    let createdVariantId = "";
    const createdOrderIds: string[] = [];

    const shippingAddress = {
      full_name: "SPREAD QA Customer",
      phone: "+919876543210",
      address_line_1: "42 Indiranagar 100 Feet Road",
      city: "Bengaluru",
      state: "Karnataka",
      postal_code: "560038",
      country: "India",
    };

    beforeAll(async () => {
      admin = createServiceSupabaseClient();
      anon = createAnonSupabaseClient();

      const ownerEmail = `${runTag}-owner@spread-qa.test`;
      const customerAEmail = `${runTag}-cust-a@spread-qa.test`;
      const customerBEmail = `${runTag}-cust-b@spread-qa.test`;

      // Create owner account via admin API & promote role
      const ownerCreate = await admin.auth.admin.createUser({
        email: ownerEmail,
        password: testPassword,
        email_confirm: true,
        user_metadata: { full_name: "QA Store Owner" },
      });
      if (ownerCreate.error || !ownerCreate.data.user) {
        throw new Error(`Failed creating owner user: ${ownerCreate.error?.message}`);
      }
      ownerUserId = ownerCreate.data.user.id;

      const { error: promoteErr } = await admin
        .from("profiles")
        .update({ role: "owner", full_name: "QA Store Owner" })
        .eq("id", ownerUserId);
      if (promoteErr) throw promoteErr;

      // Create Customer A while intentionally attempting role escalation via user_metadata
      const custACreate = await admin.auth.admin.createUser({
        email: customerAEmail,
        password: testPassword,
        email_confirm: true,
        user_metadata: { full_name: "QA Customer A", role: "owner" },
      });
      if (custACreate.error || !custACreate.data.user) {
        throw new Error(`Failed creating customer A: ${custACreate.error?.message}`);
      }
      customerAUserId = custACreate.data.user.id;

      // Create Customer B
      const custBCreate = await admin.auth.admin.createUser({
        email: customerBEmail,
        password: testPassword,
        email_confirm: true,
        user_metadata: { full_name: "QA Customer B" },
      });
      if (custBCreate.error || !custBCreate.data.user) {
        throw new Error(`Failed creating customer B: ${custBCreate.error?.message}`);
      }
      customerBUserId = custBCreate.data.user.id;

      // Sign in each user into isolated clients holding real JWT sessions
      ownerClient = createAnonSupabaseClient();
      customerAClient = createAnonSupabaseClient();
      customerBClient = createAnonSupabaseClient();

      const ownerLogin = await ownerClient.auth.signInWithPassword({
        email: ownerEmail,
        password: testPassword,
      });
      if (ownerLogin.error) throw ownerLogin.error;

      const custALogin = await customerAClient.auth.signInWithPassword({
        email: customerAEmail,
        password: testPassword,
      });
      if (custALogin.error) throw custALogin.error;

      const custBLogin = await customerBClient.auth.signInWithPassword({
        email: customerBEmail,
        password: testPassword,
      });
      if (custBLogin.error) throw custBLogin.error;
    }, 30_000);

    afterAll(async () => {
      if (!admin) return;
      for (const orderId of createdOrderIds) {
        await admin.from("orders").delete().eq("id", orderId);
      }
      if (createdProductId) {
        await admin.from("products").delete().eq("id", createdProductId);
      }
      if (createdCategoryId) {
        await admin.from("categories").delete().eq("id", createdCategoryId);
      }
      for (const uid of [customerBUserId, customerAUserId, ownerUserId]) {
        if (uid) {
          await admin.auth.admin.deleteUser(uid);
        }
      }
    }, 30_000);

    it("enforces handle_new_user role='customer', blocks role escalation, and enforces RLS isolation", async () => {
      // Customer A MUST have role='customer' even though signup metadata requested 'owner'
      const { data: profileA, error: profileAErr } = await customerAClient
        .from("profiles")
        .select("*")
        .eq("id", customerAUserId)
        .single();
      expect(profileAErr).toBeNull();
      expect(profileA?.role).toBe("customer");

      // Customer A cannot escalate own role
      const { error: escalateErr } = await customerAClient
        .from("profiles")
        .update({ role: "owner" })
        .eq("id", customerAUserId);
      expect(escalateErr).not.toBeNull();

      // Customer A cannot read Customer B's profile
      const { data: leakedProfileB } = await customerAClient
        .from("profiles")
        .select("*")
        .eq("id", customerBUserId);
      expect(leakedProfileB).toEqual([]);

      // Customer A cannot create categories or update store_settings
      const { error: custCatErr } = await customerAClient.from("categories").insert({
        name: "Unauthorized Cat",
        slug: `${runTag}-unauth-cat`,
      });
      expect(custCatErr).not.toBeNull();

      // Neither anon nor authenticated customers can select cost_price from products directly
      const { error: anonCostErr } = await anon.from("products").select("id, cost_price").limit(1);
      expect(anonCostErr).not.toBeNull();

      const { error: custCostErr } = await customerAClient
        .from("products")
        .select("id, cost_price")
        .limit(1);
      expect(custCostErr).not.toBeNull();

      const { error: custCostRpcErr } = await customerAClient.rpc("get_owner_product_costs", {});
      expect(custCostRpcErr).not.toBeNull();

      // store_settings rejects secret payment credentials via DB CHECK constraint
      const { error: secretSettingsErr } = await ownerClient
        .from("store_settings")
        .update({
          payment_settings: {
            cod_enabled: true,
            online_enabled: true,
            razorpay_enabled: true,
            razorpay_key_secret: "rzp_live_forbidden",
          } as never,
        })
        .eq("singleton_key", true);
      expect(secretSettingsErr).not.toBeNull();
    });

    it("allows owner to create category, published product, variant, and audited inventory adjustments while denying customers", async () => {
      const { data: cat, error: catErr } = await ownerClient
        .from("categories")
        .insert({
          name: `QA Apparel ${runTag}`,
          slug: `${runTag}-apparel`,
          is_active: true,
        })
        .select("*")
        .single();
      expect(catErr).toBeNull();
      createdCategoryId = cat!.id;

      const { data: prod, error: prodErr } = await ownerClient
        .from("products")
        .insert({
          category_id: createdCategoryId,
          name: `QA Supima Tee ${runTag}`,
          slug: `${runTag}-supima-tee`,
          selling_price: 1299,
          original_price: 1699,
          cost_price: 500,
          sku: `QA-SKU-${runTag.toUpperCase()}`,
          product_status: "published",
          track_inventory: true,
        })
        .select(PUBLIC_PRODUCT_COLUMNS)
        .single();
      expect(prodErr).toBeNull();
      createdProductId = prod!.id;

      // Owner can read cost_price exclusively via SECURITY DEFINER RPC
      const { data: costRows, error: ownerCostErr } = await ownerClient.rpc(
        "get_owner_product_costs",
        { p_product_ids: [createdProductId] }
      );
      expect(ownerCostErr).toBeNull();
      expect(costRows?.[0]?.cost_price).toBe(500);

      const attrs = { Color: "Obsidian Black", Size: "M" };
      const { data: variant, error: varErr } = await ownerClient
        .from("product_variants")
        .insert({
          product_id: createdProductId,
          title: "Obsidian Black / M",
          sku: `QA-VAR-${runTag.toUpperCase()}-M`,
          attributes: attrs,
          attributes_fingerprint: createAttributesFingerprint(attrs),
          stock_quantity: 5,
          is_available: true,
        })
        .select("*")
        .single();
      expect(varErr).toBeNull();
      createdVariantId = variant!.id;

      // Customer CANNOT adjust inventory
      const { error: custAdjErr } = await customerAClient.rpc("adjust_inventory_transactional", {
        p_variant_id: createdVariantId,
        p_adjustment: 5,
        p_reason: "Unauthorized attempt",
      });
      expect(custAdjErr).not.toBeNull();

      // Owner CAN restock (+2 -> 7) and CANNOT push stock negative (-100)
      const { data: restockData, error: restockErr } = await ownerClient.rpc(
        "adjust_inventory_transactional",
        {
          p_variant_id: createdVariantId,
          p_adjustment: 2,
          p_reason: "QA restock shipment",
        }
      );
      expect(restockErr).toBeNull();
      expect(restockData?.new_quantity).toBe(7);

      const { error: negErr } = await ownerClient.rpc("adjust_inventory_transactional", {
        p_variant_id: createdVariantId,
        p_adjustment: -100,
        p_reason: "Invalid negative stock",
      });
      expect(negErr).not.toBeNull();
    });

    it("executes cart upsert, idempotent COD checkout, customer RLS order isolation, and full owner fulfillment lifecycle", async () => {
      // Customer A adds 2 units to cart
      const { data: cartRes, error: cartErr } = await customerAClient.rpc(
        "upsert_cart_item_transactional",
        {
          p_user_id: customerAUserId,
          p_variant_id: createdVariantId,
          p_quantity: 2,
          p_mode: "add",
        }
      );
      expect(cartErr).toBeNull();
      expect(cartRes?.quantity).toBe(2);

      // Customer A places COD order with idempotency key
      const idemKey = `live-cod-${runTag}`;
      const { data: placed, error: placeErr } = await customerAClient.rpc(
        "place_order_transactional",
        {
          p_user_id: customerAUserId,
          p_shipping_address: shippingAddress,
          p_payment_method: "cod",
          p_idempotency_key: idemKey,
        }
      );
      expect(placeErr).toBeNull();
      const orderRes = placed as unknown as PlaceOrderRpcResult;
      expect(orderRes.idempotent_replay).toBe(false);
      expect(orderRes.order_status).toBe("pending");
      expect(orderRes.payment_status).toBe("unpaid");
      createdOrderIds.push(orderRes.order_id);

      // Replay with same idempotency_key returns same order without double stock deduction
      const { data: replay, error: replayErr } = await customerAClient.rpc(
        "place_order_transactional",
        {
          p_user_id: customerAUserId,
          p_shipping_address: shippingAddress,
          p_payment_method: "cod",
          p_idempotency_key: idemKey,
        }
      );
      expect(replayErr).toBeNull();
      expect((replay as unknown as PlaceOrderRpcResult).idempotent_replay).toBe(true);
      expect((replay as unknown as PlaceOrderRpcResult).order_id).toBe(orderRes.order_id);

      // Stock decremented ONCE: 7 -> 5
      const { data: varAfter } = await admin
        .from("product_variants")
        .select("stock_quantity")
        .eq("id", createdVariantId)
        .single();
      expect(varAfter?.stock_quantity).toBe(5);

      // Customer B CANNOT read Customer A's order via RLS
      const { data: leakedOrders } = await customerBClient
        .from("orders")
        .select("id")
        .eq("id", orderRes.order_id);
      expect(leakedOrders).toEqual([]);

      // Owner progresses lifecycle pending -> confirmed -> processing -> packed -> shipped -> delivered
      const steps = [
        { status: "confirmed" as const, note: "Confirmed by owner" },
        { status: "processing" as const, note: "Picking items" },
        { status: "packed" as const, note: "Packed safely" },
        {
          status: "shipped" as const,
          note: "Handed to BlueDart",
          courier: "BlueDart",
          tracking: `BD-${runTag}`,
        },
        { status: "delivered" as const, note: "Delivered & COD settled" },
      ];

      let lastUpdate: UpdateOrderStatusRpcResult | null = null;
      for (const step of steps) {
        const { data, error } = await ownerClient.rpc("update_order_status_transactional", {
          p_order_id: orderRes.order_id,
          p_new_status: step.status,
          p_note: step.note,
          p_courier_name: step.courier ?? null,
          p_tracking_number: step.tracking ?? null,
        });
        expect(error).toBeNull();
        lastUpdate = data as unknown as UpdateOrderStatusRpcResult;
      }

      expect(lastUpdate?.order_status).toBe("delivered");
      expect(lastUpdate?.payment_status).toBe("paid");

      // Terminal delivered state rejects any further transition
      const { error: invalidTransitionErr } = await ownerClient.rpc(
        "update_order_status_transactional",
        {
          p_order_id: orderRes.order_id,
          p_new_status: "cancelled",
          p_note: "Should fail",
        }
      );
      expect(invalidTransitionErr).not.toBeNull();

      // Customer A sees full 6-entry chronological timeline
      const { data: history } = await customerAClient
        .from("order_status_history")
        .select("new_status")
        .eq("order_id", orderRes.order_id)
        .order("created_at", { ascending: true });
      expect(history?.map((h) => h.new_status)).toEqual([
        "pending",
        "confirmed",
        "processing",
        "packed",
        "shipped",
        "delivered",
      ]);
    });

    it("Scenario 6 (Live PostgreSQL): serializes concurrent last-unit checkout so exactly 1 succeeds and stock ends at 0", async () => {
      // Bring stock from 5 -> 1 via owner adjustment
      const { error: adjErr } = await ownerClient.rpc("adjust_inventory_transactional", {
        p_variant_id: createdVariantId,
        p_adjustment: -4,
        p_reason: "Set exact 1 unit for concurrency test",
      });
      expect(adjErr).toBeNull();

      const [resA, resB] = await Promise.all([
        customerAClient.rpc("place_order_transactional", {
          p_user_id: customerAUserId,
          p_shipping_address: shippingAddress,
          p_payment_method: "cod",
          p_idempotency_key: `live-race-a-${runTag}`,
          p_items: [{ variant_id: createdVariantId, quantity: 1 }],
        }),
        customerBClient.rpc("place_order_transactional", {
          p_user_id: customerBUserId,
          p_shipping_address: shippingAddress,
          p_payment_method: "cod",
          p_idempotency_key: `live-race-b-${runTag}`,
          p_items: [{ variant_id: createdVariantId, quantity: 1 }],
        }),
      ]);

      const successes = [resA, resB].filter((r) => !r.error && r.data);
      const failures = [resA, resB].filter((r) => Boolean(r.error));

      for (const s of successes) {
        createdOrderIds.push((s.data as unknown as PlaceOrderRpcResult).order_id);
      }

      expect(successes).toHaveLength(1);
      expect(failures).toHaveLength(1);
      expect(failures[0]?.error?.message).toMatch(/Insufficient stock/i);

      const { data: varFinal } = await admin
        .from("product_variants")
        .select("stock_quantity")
        .eq("id", createdVariantId)
        .single();
      expect(varFinal?.stock_quantity).toBe(0);
    });

    it("Scenario 7 (Live PostgreSQL): restores stock exactly ONCE on failed online payment", async () => {
      // Restock to 3
      const { error: restockErr } = await ownerClient.rpc("adjust_inventory_transactional", {
        p_variant_id: createdVariantId,
        p_adjustment: 3,
        p_reason: "Restock for payment failure test",
      });
      expect(restockErr).toBeNull();

      // Place unpaid razorpay order for 2 units (stock 3 -> 1)
      const { data: placed, error: placeErr } = await customerAClient.rpc(
        "place_order_transactional",
        {
          p_user_id: customerAUserId,
          p_shipping_address: shippingAddress,
          p_payment_method: "razorpay",
          p_idempotency_key: `live-rzp-fail-${runTag}`,
          p_items: [{ variant_id: createdVariantId, quantity: 2 }],
        }
      );
      expect(placeErr).toBeNull();
      const orderId = (placed as unknown as PlaceOrderRpcResult).order_id;
      createdOrderIds.push(orderId);

      // Fail payment via privileged admin client -> restores stock 1 -> 3
      const { data: fail1, error: fail1Err } = await admin.rpc(
        "mark_payment_failed_transactional",
        {
          p_order_id: orderId,
          p_gateway_payment_id: `pay_fail_${runTag}`,
          p_reason: "Simulated gateway decline",
        }
      );
      expect(fail1Err).toBeNull();
      expect(fail1?.order_status).toBe("cancelled");
      expect(fail1?.payment_status).toBe("failed");
      expect(fail1?.stock_restored).toBe(true);

      // Second restoration call MUST be a no-op
      const { data: restore2, error: restore2Err } = await admin.rpc(
        "restore_order_stock_transactional",
        {
          p_order_id: orderId,
          p_reason: "Duplicate retry",
        }
      );
      expect(restore2Err).toBeNull();
      expect((restore2 as unknown as RestoreOrderStockRpcResult).restored).toBe(false);

      const { data: varFinal } = await admin
        .from("product_variants")
        .select("stock_quantity")
        .eq("id", createdVariantId)
        .single();
      expect(varFinal?.stock_quantity).toBe(3);
    });
  }
);
