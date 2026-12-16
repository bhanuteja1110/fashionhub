import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(__dirname, "../..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "supabase", "migrations");

const ALL_20_TABLES = [
  "profiles",
  "store_settings",
  "categories",
  "products",
  "product_images",
  "product_variants",
  "addresses",
  "carts",
  "cart_items",
  "wishlists",
  "wishlist_items",
  "orders",
  "order_items",
  "payments",
  "order_status_history",
  "coupons",
  "coupon_redemptions",
  "inventory_adjustments",
  "newsletter_subscribers",
  "webhook_events",
] as const;

function readMigrations(): {
  files: string[];
  schemaSql: string;
  rlsSql: string;
  rpcsSql: string;
  hardeningSql: string;
  mobileAuthSql: string;
  partialCodSql: string;
  productImageColorSql: string;
  realtimeSyncSql: string;
  productionHardeningV2Sql: string;
  combinedSql: string;
} {
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const byName = new Map<string, string>();
  for (const file of files) {
    byName.set(file, fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }

  const schemaSql = byName.get("20261211000001_initial_schema.sql") ?? "";
  const rlsSql = byName.get("20261211000002_rls_and_storage.sql") ?? "";
  const rpcsSql = byName.get("20261211000003_transactional_rpcs.sql") ?? "";
  const hardeningSql = byName.get("20261211000005_production_hardening.sql") ?? "";
  const mobileAuthSql = byName.get("20261211184103_mobile_phone_auth.sql") ?? "";
  const partialCodSql = byName.get("20261212182244_partial_cod_advance.sql") ?? "";
  const productImageColorSql = byName.get("20261213084425_product_image_color.sql") ?? "";
  const realtimeSyncSql =
    byName.get("20261213090712_realtime_catalog_sync_and_cart_consistency.sql") ?? "";
  const productionHardeningV2Sql =
    byName.get("20261216000001_production_hardening_v2.sql") ?? "";
  const combinedSql = files.map((f) => byName.get(f) ?? "").join("\n\n");

  return {
    files,
    schemaSql,
    rlsSql,
    rpcsSql,
    hardeningSql,
    mobileAuthSql,
    partialCodSql,
    productImageColorSql,
    realtimeSyncSql,
    productionHardeningV2Sql,
    combinedSql,
  };
}

function extractFunctionSql(sql: string, functionName: string): string {
  const pattern = new RegExp(
    `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${functionName}\\s*\\([\\s\\S]*?\\$\\$\\s*;`,
    "i"
  );
  const match = sql.match(pattern);
  if (!match) {
    throw new Error(`SQL function public.${functionName} not found in migrations.`);
  }
  return match[0];
}

function collectSourceFiles(rootDir: string): string[] {
  if (!fs.existsSync(rootDir)) return [];
  const results: string[] = [];
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  for (const entry of entries) {
    if (
      entry.name === "node_modules" ||
      entry.name === ".next" ||
      entry.name === ".git" ||
      entry.name === "__tests__"
    ) {
      continue;
    }
    const fullPath = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (entry.isFile() && /\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

function isUseClientFile(content: string): boolean {
  // Strip leading single-line/multi-line comments and whitespace before checking directive
  const stripped = content
    .replace(/^\uFEFF/, "")
    .replace(/^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)+/, "");
  return /^["']use client["']\s*;?/.test(stripped);
}

describe("Famous Fashion Hub Supabase SQL Schema & RLS Security Audit", () => {
  const {
    files,
    schemaSql,
    rlsSql,
    rpcsSql,
    hardeningSql,
    mobileAuthSql,
    partialCodSql,
    productImageColorSql,
    realtimeSyncSql,
    productionHardeningV2Sql,
    combinedSql,
  } = readMigrations();

  it("includes all three core migration files and defines all 20 required tables", () => {
    expect(files).toContain("20261211000001_initial_schema.sql");
    expect(files).toContain("20261211000002_rls_and_storage.sql");
    expect(files).toContain("20261211000003_transactional_rpcs.sql");

    for (const table of ALL_20_TABLES) {
      const createTableRegex = new RegExp(`CREATE\\s+TABLE\\s+public\\.${table}\\b`, "i");
      expect(schemaSql, `Missing CREATE TABLE public.${table}`).toMatch(createTableRegex);
    }
  });

  it("enables Row Level Security AND defines explicit policies on ALL 20 tables", () => {
    for (const table of ALL_20_TABLES) {
      const enableRlsRegex = new RegExp(
        `ALTER\\s+TABLE\\s+public\\.${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY\\s*;`,
        "i"
      );
      expect(rlsSql, `RLS is NOT enabled on public.${table}`).toMatch(enableRlsRegex);

      const policyRegex = new RegExp(`CREATE\\s+POLICY\\s+"[^"]+"\\s+ON\\s+public\\.${table}\\b`, "i");
      expect(rlsSql, `No RLS policy defined for public.${table}`).toMatch(policyRegex);
    }
  });

  it("uses fixed-precision numeric(12,2) for monetary columns and never floating-point types", () => {
    expect(schemaSql).toMatch(/selling_price\s+numeric\(12,2\)/i);
    expect(schemaSql).toMatch(/original_price\s+numeric\(12,2\)/i);
    expect(schemaSql).toMatch(/cost_price\s+numeric\(12,2\)/i);
    expect(schemaSql).toMatch(/subtotal\s+numeric\(12,2\)/i);
    expect(schemaSql).toMatch(/total_amount\s+numeric\(12,2\)/i);
    expect(schemaSql).not.toMatch(/\b(float4|float8|double precision|real)\b/i);
  });

  it("verifies handle_new_user() hardcodes role = 'customer' and never trusts signup metadata for role", () => {
    const fnSql = extractFunctionSql(schemaSql, "handle_new_user");

    expect(fnSql).toMatch(/SECURITY\s+DEFINER/i);
    expect(fnSql).toMatch(/INSERT\s+INTO\s+public\.profiles\s*\([^)]*\brole\b[^)]*\)/i);
    // Hardcoded literal 'customer' in VALUES clause
    expect(fnSql).toMatch(/VALUES\s*\([\s\S]*?'customer'[\s\S]*?\)/i);
    // Must NEVER read 'role' from raw_user_meta_data or raw_app_meta_data
    expect(fnSql).not.toMatch(/meta_data\s*->>?\s*'role'/i);
    // Trigger attached to auth.users
    expect(schemaSql).toMatch(
      /CREATE\s+TRIGGER\s+on_auth_user_created[\s\S]*?AFTER\s+INSERT\s+ON\s+auth\.users[\s\S]*?EXECUTE\s+FUNCTION\s+public\.handle_new_user\(\)/i
    );
  });

  it("verifies prevent_profile_role_escalation trigger blocks non-owner role assignment or modification", () => {
    const fnSql = extractFunctionSql(schemaSql, "prevent_profile_role_escalation");

    expect(fnSql).toMatch(/SECURITY\s+DEFINER/i);
    expect(fnSql).toMatch(/NEW\.role\s+IS\s+DISTINCT\s+FROM\s+OLD\.role/i);
    expect(fnSql).toMatch(/role\s*=\s*'owner'/i);
    expect(fnSql).toMatch(/RAISE\s+EXCEPTION[\s\S]*?ERRCODE\s*=\s*'42501'/i);

    expect(schemaSql).toMatch(
      /CREATE\s+TRIGGER\s+trg_profiles_prevent_role_escalation[\s\S]*?BEFORE\s+INSERT\s+OR\s+UPDATE\s+ON\s+public\.profiles[\s\S]*?EXECUTE\s+FUNCTION\s+public\.prevent_profile_role_escalation\(\)/i
    );

    // SECURITY REGRESSION: Never check current_user inside SECURITY DEFINER (always resolves to owner 'postgres')
    expect(combinedSql).not.toMatch(/current_user\s+IN\s*\(\s*'postgres'/i);
    expect(fnSql).toMatch(/session_user\s+IN\s*\(/i);
    expect(extractFunctionSql(rpcsSql, "_is_privileged_context")).toMatch(/session_user\s+IN\s*\(/i);
  });

  it("verifies public_products view excludes cost_price and anon column grants exclude cost_price", () => {
    const viewMatch = schemaSql.match(
      /CREATE\s+VIEW\s+public\.public_products[\s\S]*?FROM\s+public\.products\s*;/i
    );
    expect(viewMatch, "public.public_products view missing").not.toBeNull();
    const viewSql = viewMatch![0];

    expect(viewSql).toMatch(/security_invoker\s*=\s*true/i);
    expect(viewSql).not.toMatch(/\bcost_price\b/i);

    // Column-level protection on public.products for anon
    expect(rlsSql).toMatch(/REVOKE\s+SELECT\s+ON\s+public\.products\s+FROM\s+anon\s*;/i);
    const anonGrantMatch = rlsSql.match(
      /GRANT\s+SELECT\s*\(([\s\S]*?)\)\s*ON\s+public\.products\s+TO\s+anon\s*;/i
    );
    expect(anonGrantMatch, "Column-level GRANT SELECT on public.products TO anon missing").not.toBeNull();
    expect(anonGrantMatch![1]).not.toMatch(/\bcost_price\b/i);
  });

  it("verifies store_settings enforces singleton row and rejects secret payment keys via CHECK constraint", () => {
    const tableMatch = schemaSql.match(/CREATE\s+TABLE\s+public\.store_settings\s*\([\s\S]*?\);/i);
    expect(tableMatch).not.toBeNull();
    const tableSql = tableMatch![0];

    expect(tableSql).toMatch(/singleton_key\s+boolean\s+NOT\s+NULL\s+DEFAULT\s+true\s+UNIQUE\s+CHECK\s*\(\s*singleton_key\s*=\s*true\s*\)/i);
    expect(tableSql).toMatch(/payment_settings\s*\?\s*'key_secret'/i);
    expect(tableSql).toMatch(/payment_settings\s*\?\s*'razorpay_key_secret'/i);
    expect(tableSql).toMatch(/payment_settings\s*\?\s*'webhook_secret'/i);
    expect(tableSql).toMatch(/payment_settings\s*\?\s*'razorpay_webhook_secret'/i);
    expect(tableSql).toMatch(/payment_settings\s*\?\s*'secret'/i);
  });

  it("verifies place_order_transactional enforces sorted FOR UPDATE locking, idempotency, and server-side pricing", () => {
    const fnSql = extractFunctionSql(rpcsSql, "place_order_transactional");

    // Advisory lock + idempotency replay check
    expect(fnSql).toMatch(/pg_advisory_xact_lock/i);
    expect(fnSql).toMatch(/WHERE\s+idempotency_key\s*=\s*trim\(p_idempotency_key\)/i);
    expect(fnSql).toMatch(/'idempotent_replay',\s*true/i);

    // Deadlock-free sorted FOR UPDATE lock on product_variants
    expect(fnSql).toMatch(
      /FROM\s+public\.product_variants\s+pv[\s\S]*?ORDER\s+BY\s+pv\.id\s+ASC[\s\S]*?FOR\s+UPDATE/i
    );

    // Server-side price lookup from product_variants / products (never trusts client price params)
    const signatureMatch = fnSql.match(/CREATE\s+OR\s+REPLACE\s+FUNCTION[\s\S]*?\)\s*RETURNS/i);
    expect(signatureMatch![0]).not.toMatch(/\bp_total\b|\bp_subtotal\b|\bp_price\b/i);
    expect(fnSql).toMatch(/COALESCE\(v_variant\.price_override,\s*v_variant\.selling_price\)/i);

    // Coupon row lock + stock check + stock decrement + order_items + payments + status history
    expect(fnSql).toMatch(/FROM\s+public\.coupons[\s\S]*?FOR\s+UPDATE/i);
    expect(fnSql).toMatch(/Insufficient\s+stock/i);
    expect(fnSql).toMatch(/UPDATE\s+public\.product_variants[\s\S]*?SET\s+stock_quantity\s*=/i);
    expect(fnSql).toMatch(/INSERT\s+INTO\s+public\.order_items/i);
    expect(fnSql).toMatch(/INSERT\s+INTO\s+public\.payments/i);
    expect(fnSql).toMatch(/INSERT\s+INTO\s+public\.order_status_history/i);
  });

  it("verifies restore_order_stock_transactional guards against double restoration with stock_restored_at", () => {
    const fnSql = extractFunctionSql(rpcsSql, "restore_order_stock_transactional");

    expect(fnSql).toMatch(/FROM\s+public\.orders[\s\S]*?FOR\s+UPDATE/i);
    expect(fnSql).toMatch(/IF\s+v_order\.stock_restored_at\s+IS\s+NOT\s+NULL\s+THEN/i);
    expect(fnSql).toMatch(/'restored',\s*false/i);
    expect(fnSql).toMatch(/ORDER\s+BY\s+pv\.id\s+ASC[\s\S]*?FOR\s+UPDATE/i);
    expect(fnSql).toMatch(/INSERT\s+INTO\s+public\.inventory_adjustments/i);
    expect(fnSql).toMatch(/UPDATE\s+public\.orders[\s\S]*?SET\s+stock_restored_at\s*=\s*v_now/i);
  });

  it("verifies adjust_inventory_transactional checks owner role, blocks negative stock, and writes audit rows", () => {
    const fnSql = extractFunctionSql(rpcsSql, "adjust_inventory_transactional");

    expect(fnSql).toMatch(/public\.is_owner\(\)/i);
    expect(fnSql).toMatch(/FROM\s+public\.product_variants[\s\S]*?FOR\s+UPDATE/i);
    expect(fnSql).toMatch(/IF\s+v_new_qty\s*<\s*0\s+THEN/i);
    expect(fnSql).toMatch(/p_reason\s+IS\s+NULL\s+OR\s+length\(trim\(p_reason\)\)\s*=\s*0/i);
    expect(fnSql).toMatch(/INSERT\s+INTO\s+public\.inventory_adjustments/i);
  });

  it("verifies update_order_status_transactional validates strict state machine, logs history, and restores stock on cancel", () => {
    const fnSql = extractFunctionSql(rpcsSql, "update_order_status_transactional");

    expect(fnSql).toMatch(/WHEN\s+'pending'\s+THEN\s+p_new_status\s+IN\s*\('confirmed',\s*'cancelled'\)/i);
    expect(fnSql).toMatch(/WHEN\s+'confirmed'\s+THEN\s+p_new_status\s+IN\s*\('processing',\s*'cancelled'\)/i);
    expect(fnSql).toMatch(/WHEN\s+'processing'\s+THEN\s+p_new_status\s+IN\s*\('packed',\s*'cancelled'\)/i);
    expect(fnSql).toMatch(/WHEN\s+'packed'\s+THEN\s+p_new_status\s+IN\s*\('shipped',\s*'cancelled'\)/i);
    expect(fnSql).toMatch(/WHEN\s+'shipped'\s+THEN\s+p_new_status\s+IN\s*\('delivered'\)/i);
    expect(fnSql).toMatch(/WHEN\s+'delivered'\s+THEN\s+false/i);
    expect(fnSql).toMatch(/WHEN\s+'cancelled'\s+THEN\s+false/i);
    expect(fnSql).toMatch(/INSERT\s+INTO\s+public\.order_status_history/i);
    expect(fnSql).toMatch(/public\.restore_order_stock_transactional\(/i);
  });

  it("verifies payment verification/failure RPCs, storage buckets, and PUBLIC execute revocations", () => {
    const verifyFn = extractFunctionSql(rpcsSql, "verify_payment_and_confirm_order");
    expect(verifyFn).toMatch(/v_order\.payment_status\s*=\s*'paid'/i);
    expect(verifyFn).toMatch(/'already_verified',\s*true/i);

    const failFn = extractFunctionSql(rpcsSql, "mark_payment_failed_transactional");
    expect(failFn).toMatch(/v_order\.payment_status\s*=\s*'paid'/i);
    expect(failFn).toMatch(/'ignored_already_paid',\s*true/i);
    expect(failFn).toMatch(/public\.restore_order_stock_transactional\(/i);

    for (const bucket of ["product-images", "category-images", "store-assets", "avatars"]) {
      expect(rlsSql).toContain(`'${bucket}'`);
    }
    expect(rlsSql).toMatch(/ON\s+storage\.objects/i);

    for (const rpcName of [
      "restore_order_stock_transactional",
      "place_order_transactional",
      "adjust_inventory_transactional",
      "update_order_status_transactional",
      "verify_payment_and_confirm_order",
      "mark_payment_failed_transactional",
      "upsert_cart_item_transactional",
      "get_owner_product_costs",
    ]) {
      expect(combinedSql).toMatch(new RegExp(`REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+public\\.${rpcName}`, "i"));
    }
  });

  it("verifies 20261211000005_production_hardening.sql enforces payment guards, coupon rollback, and authenticated cost_price protection", () => {
    expect(files).toContain("20261211000005_production_hardening.sql");

    // 1. mark_payment_failed_transactional blocks COD cancel exploit and fulfilled statuses
    const failFn = extractFunctionSql(hardeningSql, "mark_payment_failed_transactional");
    expect(failFn).toMatch(/v_order\.payment_method\s*<>\s*'razorpay'/i);
    expect(failFn).toMatch(/v_order\.order_status\s+IN\s*\([\s\S]*?'processing'[\s\S]*?'packed'[\s\S]*?'shipped'[\s\S]*?'delivered'/i);

    // 2. verify_payment_and_confirm_order blocks already-cancelled orders and cross-order mismatch
    const verifyFn = extractFunctionSql(hardeningSql, "verify_payment_and_confirm_order");
    expect(verifyFn).toMatch(/v_order\.order_status\s*=\s*'cancelled'/i);
    expect(verifyFn).toMatch(/v_order\.payment_method\s*<>\s*'razorpay'/i);
    expect(verifyFn).toMatch(/v_payment\.gateway_order_id\s*<>\s*trim\(p_gateway_order_id\)/i);

    // 3. restore_order_stock_transactional releases coupon redemptions & decrements usage_count atomically
    const restoreFn = extractFunctionSql(hardeningSql, "restore_order_stock_transactional");
    expect(restoreFn).toMatch(/DELETE\s+FROM\s+public\.coupon_redemptions/i);
    expect(restoreFn).toMatch(/UPDATE\s+public\.coupons[\s\S]*?usage_count\s*=\s*GREATEST\(0,\s*usage_count\s*-\s*1\)/i);

    // 4. authenticated role loses direct SELECT on cost_price; owner-only RPC guards cost reads
    expect(hardeningSql).toMatch(/REVOKE\s+SELECT\s+ON\s+public\.products\s+FROM\s+authenticated\s*;/i);
    const authGrantMatch = hardeningSql.match(
      /GRANT\s+SELECT\s*\(([\s\S]*?)\)\s*ON\s+public\.products\s+TO\s+authenticated\s*;/i
    );
    expect(authGrantMatch, "Column-level GRANT SELECT on public.products TO authenticated missing").not.toBeNull();
    expect(authGrantMatch![1]).not.toMatch(/\bcost_price\b/i);

    const costRpc = extractFunctionSql(hardeningSql, "get_owner_product_costs");
    expect(costRpc).toMatch(/SECURITY\s+DEFINER/i);
    expect(costRpc).toMatch(/public\.is_owner\(\)/i);

    // 5. store-assets bucket removes SVG MIME type
    const bucketUpdateMatch = hardeningSql.match(
      /UPDATE\s+storage\.buckets[\s\S]*?WHERE\s+id\s*=\s*'store-assets'\s*;/i
    );
    expect(bucketUpdateMatch, "store-assets bucket MIME hardening update missing").not.toBeNull();
    expect(bucketUpdateMatch![0]).not.toMatch(/image\/svg\+xml/i);
  });

  it("verifies 20261211184103_mobile_phone_auth.sql normalizes phone auth profiles safely without weakening role security", () => {
    expect(files).toContain("20261211184103_mobile_phone_auth.sql");

    // Partial index on public.profiles(phone)
    expect(mobileAuthSql).toMatch(
      /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+idx_profiles_phone[\s\S]*?ON\s+public\.profiles\s*\(phone\)[\s\S]*?WHERE\s+phone\s+IS\s+NOT\s+NULL/i
    );

    // Updated handle_new_user still hardcodes 'customer' and never reads role from metadata
    const handleNewUserFn = extractFunctionSql(mobileAuthSql, "handle_new_user");
    expect(handleNewUserFn).toMatch(/SECURITY\s+DEFINER/i);
    expect(handleNewUserFn).toMatch(/VALUES\s*\([\s\S]*?'customer'[\s\S]*?\)/i);
    expect(handleNewUserFn).not.toMatch(/meta_data\s*->>?\s*'role'/i);
    expect(handleNewUserFn).toMatch(/v_phone\s*:=\s*'\+'\s*\|\|\s*v_phone/i);

    // Sync trigger for auth.users phone/email changes & PUBLIC execute revocations
    const handleUpdatedFn = extractFunctionSql(mobileAuthSql, "handle_auth_user_updated");
    expect(handleUpdatedFn).toMatch(/SECURITY\s+DEFINER/i);
    expect(handleUpdatedFn).not.toMatch(/\brole\s*=/i);
    expect(mobileAuthSql).toMatch(/REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.handle_new_user\(\)\s+FROM\s+PUBLIC/i);
    expect(mobileAuthSql).toMatch(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.handle_auth_user_updated\(\)\s+FROM\s+PUBLIC/i
    );
  });

  it("verifies 20261212182244_partial_cod_advance.sql enforces ₹150 minimum COD advance safely without weakening guards", () => {
    expect(files).toContain("20261212182244_partial_cod_advance.sql");

    // Uses numeric(12,2) and sets default cod_min_advance_amount = 150
    expect(partialCodSql).toMatch(/cod_advance_amount\s+numeric\(12,2\)/i);
    expect(partialCodSql).toMatch(/cod_balance_amount\s+numeric\(12,2\)/i);
    expect(partialCodSql).toMatch(/"cod_min_advance_amount":\s*150/);
    expect(partialCodSql).toMatch(/'partially_paid'/);

    // Drops 7-arg signature before creating 8-arg signature (prevents Postgres overload ambiguity)
    expect(partialCodSql).toMatch(
      /DROP\s+FUNCTION\s+IF\s+EXISTS\s+public\.place_order_transactional\(uuid,\s*jsonb,\s*text,\s*text,\s*text,\s*text,\s*jsonb\)/i
    );

    const placeFn = extractFunctionSql(partialCodSql, "place_order_transactional");
    expect(placeFn).toMatch(/Cash on Delivery requires a minimum advance payment/i);
    expect(placeFn).toMatch(/COD advance payment cannot exceed the order total/i);

    const verifyFn = extractFunctionSql(partialCodSql, "verify_payment_and_confirm_order");
    expect(verifyFn).toMatch(/v_is_partial_cod/i);
    expect(verifyFn).toMatch(/'partially_paid'/i);

    const failFn = extractFunctionSql(partialCodSql, "mark_payment_failed_transactional");
    expect(failFn).toMatch(/v_order\.payment_status\s+IN\s*\(\s*'paid',\s*'partially_paid'\s*\)/i);
    expect(failFn).toMatch(/v_order\.payment_method\s*<>\s*'razorpay'\s+AND\s+NOT\s+v_is_partial_cod/i);

    expect(partialCodSql).toMatch(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.place_order_transactional\(uuid,\s*jsonb,\s*text,\s*text,\s*text,\s*text,\s*jsonb,\s*numeric\)\s+FROM\s+PUBLIC/i
    );
  });

  it("verifies 20261213084425_product_image_color.sql adds color column, partial index, and snapshots colour-linked image safely", () => {
    expect(files).toContain("20261213084425_product_image_color.sql");

    expect(productImageColorSql).toMatch(
      /ALTER\s+TABLE\s+public\.product_images[\s\S]*?ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+color\s+text/i
    );
    expect(productImageColorSql).toMatch(
      /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+idx_product_images_product_color[\s\S]*?ON\s+public\.product_images[\s\S]*?WHERE\s+color\s+IS\s+NOT\s+NULL/i
    );

    const placeFn = extractFunctionSql(productImageColorSql, "place_order_transactional");
    expect(placeFn).toMatch(/COALESCE\(v_variant_image,\s*v_variant\.main_image_url\)/i);
    expect(productImageColorSql).toMatch(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.place_order_transactional\(uuid,\s*jsonb,\s*text,\s*text,\s*text,\s*text,\s*jsonb,\s*numeric\)\s+FROM\s+PUBLIC/i
    );
  });

  it("verifies 20261213090712_realtime_catalog_sync_and_cart_consistency.sql excludes cost_price from Realtime publication and hardens cart clamping", () => {
    expect(files).toContain("20261213090712_realtime_catalog_sync_and_cart_consistency.sql");

    const pubBlock = realtimeSyncSql.match(
      /ALTER\s+PUBLICATION\s+supabase_realtime\s+ADD\s+TABLE\s+public\.products\s*\(([\s\S]*?)\)\s*;/i
    );
    expect(pubBlock, "Explicit column list on supabase_realtime publication for products missing").not.toBeNull();
    expect(pubBlock![1]).not.toMatch(/\bcost_price\b/i);
    expect(pubBlock![1]).not.toMatch(/\bsearch_vector\b/i);

    const cartFn = extractFunctionSql(realtimeSyncSql, "upsert_cart_item_transactional");
    expect(cartFn).toMatch(/v_target_qty\s*:=\s*v_variant\.stock_quantity/i);
    expect(realtimeSyncSql).toMatch(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.upsert_cart_item_transactional\(uuid,\s*uuid,\s*integer,\s*text\)\s+FROM\s+PUBLIC/i
    );
  });

  it("verifies 20261216000001_production_hardening_v2.sql hardens webhook retry state, cart preservation, and payment/COD RBAC", () => {
    expect(files).toContain("20261216000001_production_hardening_v2.sql");

    expect(productionHardeningV2Sql).toMatch(
      /ALTER\s+TABLE\s+public\.webhook_events[\s\S]*?ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+status\s+text/i
    );
    expect(productionHardeningV2Sql).toMatch(
      /ALTER\s+COLUMN\s+processed_at\s+DROP\s+NOT\s+NULL/i
    );

    const placeFn = extractFunctionSql(productionHardeningV2Sql, "place_order_transactional");
    expect(placeFn).toMatch(/v_razorpay_enabled/i);
    expect(placeFn).toMatch(/v_item\.quantity\s*>\s*50/i);
    expect(placeFn).toMatch(/v_initial_payment_status\s*<>\s*'pending'/i);
    expect(placeFn).toMatch(/IF\s+v_total_amount\s*=\s*0\.00/i);

    const verifyFn = extractFunctionSql(
      productionHardeningV2Sql,
      "verify_payment_and_confirm_order"
    );
    expect(verifyFn).toMatch(/IF\s+NOT\s+public\._is_privileged_context\(\)/i);
    expect(verifyFn).toMatch(/DELETE\s+FROM\s+public\.cart_items/i);
    expect(verifyFn).toMatch(/Payment verified after cancellation/i);

    const failFn = extractFunctionSql(
      productionHardeningV2Sql,
      "mark_payment_failed_transactional"
    );
    expect(failFn).toMatch(/IF\s+NOT\s+public\._is_privileged_context\(\)/i);

    const updateStatusFn = extractFunctionSql(
      productionHardeningV2Sql,
      "update_order_status_transactional"
    );
    expect(updateStatusFn).toMatch(/until online payment is verified/i);
    expect(updateStatusFn).toMatch(/only the store owner may settle COD collection/i);

    expect(productionHardeningV2Sql).toMatch(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.verify_payment_and_confirm_order\(uuid,\s*text,\s*text,\s*text,\s*text\)\s+TO\s+service_role\s*;/i
    );
    expect(productionHardeningV2Sql).toMatch(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.mark_payment_failed_transactional\(uuid,\s*text,\s*text,\s*text\)\s+TO\s+service_role\s*;/i
    );
    expect(productionHardeningV2Sql).toMatch(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.settle_cod_payment_transactional\(uuid,\s*text,\s*uuid\)\s+TO\s+authenticated,\s*service_role\s*;/i
    );
  });
});

describe("Client-bundle secret leakage static security scan", () => {
  it(
    "ensures no 'use client' file in packages/ or apps/ references server-only secrets or admin clients",
    () => {
    const filesToScan = [
      ...collectSourceFiles(path.join(REPO_ROOT, "packages")),
      ...collectSourceFiles(path.join(REPO_ROOT, "apps")),
    ];

    const forbiddenPatterns: { label: string; regex: RegExp }[] = [
      { label: "SUPABASE_SERVICE_ROLE_KEY", regex: /\bSUPABASE_SERVICE_ROLE_KEY\b/ },
      { label: "createSupabaseAdminClient", regex: /\bcreateSupabaseAdminClient\b/ },
      { label: "RAZORPAY_KEY_SECRET", regex: /\bRAZORPAY_KEY_SECRET\b/ },
      { label: "RAZORPAY_WEBHOOK_SECRET", regex: /\bRAZORPAY_WEBHOOK_SECRET\b/ },
      { label: "EMAIL_PROVIDER_API_KEY", regex: /\bEMAIL_PROVIDER_API_KEY\b/ },
      { label: "@spread/shared/payments import", regex: /["']@spread\/shared\/payments["']/ },
    ];

    const violations: string[] = [];

    for (const filePath of filesToScan) {
      const content = fs.readFileSync(filePath, "utf8");
      if (!isUseClientFile(content)) continue;

      for (const { label, regex } of forbiddenPatterns) {
        if (regex.test(content)) {
          const rel = path.relative(REPO_ROOT, filePath).replace(/\\/g, "/");
          violations.push(`${rel} references forbidden server-only symbol: ${label}`);
        }
      }
    }

    expect(violations).toEqual([]);
  }, 20_000);

  it("verifies @spread/shared root barrel keeps Node crypto payment functions server-isolated", () => {
    const rootIndex = fs.readFileSync(
      path.join(REPO_ROOT, "packages", "shared", "src", "index.ts"),
      "utf8"
    );
    // Must only export types from ./payments, never runtime functions
    expect(rootIndex).not.toMatch(/export\s+\*\s+from\s+["']\.\/payments["']/);
    expect(rootIndex).toMatch(/export\s+type\s+\{[\s\S]*?\}\s+from\s+["']\.\/payments["']/);
  });
});
