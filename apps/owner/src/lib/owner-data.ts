import {
  PUBLIC_PRODUCT_COLUMNS,
  addMoney,
  calculateAverageOrderValue,
  calculateRealizedRevenue,
  formatPhoneForDisplay,
  getProductStockStatus,
  getProductTotalStock,
  getVariantStockStatus,
  isEmailConfigured,
  isOrderRevenueEligible,
  isRazorpayConfigured,
  isRazorpayWebhookConfigured,
  type Category,
  type Coupon,
  type InventoryAdjustment,
  type Order,
  type OrderItem,
  type OrderStatus,
  type OrderStatusHistory,
  type Payment,
  type Product,
  type ProductImage,
  type ProductVariant,
  type Profile,
  type PublicProduct,
  type StockStatus,
  type StoreSettings,
  type TypedSupabaseClient,
} from "@spread/shared";

// -----------------------------------------------------------------------------
// Query Helpers (Pagination beyond PostgREST 1,000-row default + Error Logging)
// -----------------------------------------------------------------------------

const FETCH_PAGE_SIZE = 1000;
const FETCH_MAX_ROWS = 10000;
const COST_RPC_CHUNK_SIZE = 500;

interface QueryErrorLike {
  message?: string;
  code?: string;
}

function logQueryError(context: string, error: QueryErrorLike | null | undefined): void {
  if (!error) return;
  const detail = error.code ? `${error.code}: ${error.message ?? "Unknown error"}` : error.message;
  console.error(`[owner-data] ${context} failed:`, detail);
}

/**
 * Fetches all rows for analytics/list queries by paginating through PostgREST
 * `.range(from, to)` slices (preventing silent truncation at the 1,000-row cap)
 * up to a safe ceiling (`maxRows`).
 */
async function fetchAllRows<T>(
  context: string,
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{
    data: T[] | null;
    error: QueryErrorLike | null;
  }>,
  maxRows = FETCH_MAX_ROWS
): Promise<T[]> {
  const rows: T[] = [];

  for (let from = 0; from < maxRows; from += FETCH_PAGE_SIZE) {
    const to = Math.min(from + FETCH_PAGE_SIZE - 1, maxRows - 1);
    const expectedCount = to - from + 1;
    const { data, error } = await fetchPage(from, to);

    if (error) {
      logQueryError(`${context} (range ${from}-${to})`, error);
      break;
    }

    if (!data || data.length === 0) {
      break;
    }

    rows.push(...data);

    if (data.length < expectedCount) {
      break;
    }
  }

  return rows;
}

/**
 * Hydrates wholesale `cost_price` strictly for authenticated owners via the
 * SECURITY DEFINER RPC `get_owner_product_costs`.
 *
 * Safely falls back to an empty map (`cost_price: null`) if migration 000005
 * has not yet been applied on a remote database instead of crashing the page.
 * NEVER invoke this for `staff` users.
 */
async function fetchOwnerProductCosts(
  supabase: TypedSupabaseClient,
  productIds: string[]
): Promise<Map<string, number | null>> {
  const costMap = new Map<string, number | null>();
  if (productIds.length === 0) return costMap;

  const chunks: string[][] = [];
  for (let i = 0; i < productIds.length; i += COST_RPC_CHUNK_SIZE) {
    chunks.push(productIds.slice(i, i + COST_RPC_CHUNK_SIZE));
  }

  const results = await Promise.all(
    chunks.map((chunk) =>
      supabase.rpc("get_owner_product_costs", { p_product_ids: chunk })
    )
  );

  for (const { data, error } of results) {
    if (error) {
      logQueryError("get_owner_product_costs RPC", error);
      continue;
    }
    if (Array.isArray(data)) {
      for (const row of data) {
        costMap.set(row.product_id, row.cost_price ?? null);
      }
    }
  }

  return costMap;
}

// -----------------------------------------------------------------------------
// Shared Store Settings & Integration Status
// -----------------------------------------------------------------------------

export interface StoreMeta {
  storeName: string;
  currency: string;
  settings: StoreSettings | null;
}

export async function getStoreMeta(supabase: TypedSupabaseClient): Promise<StoreMeta> {
  const { data, error } = await supabase.from("store_settings").select("*").limit(1).maybeSingle();
  logQueryError("getStoreMeta(store_settings)", error);

  return {
    storeName: data?.store_name || "Famous Fashion Hub",
    currency: data?.currency || "INR",
    settings: data ?? null,
  };
}

export interface ServerIntegrationStatus {
  razorpayConfigured: boolean;
  razorpayWebhookConfigured: boolean;
  emailConfigured: boolean;
}

export function getServerIntegrationStatus(): ServerIntegrationStatus {
  return {
    razorpayConfigured: isRazorpayConfigured(),
    razorpayWebhookConfigured: isRazorpayWebhookConfigured(),
    emailConfigured: isEmailConfigured(),
  };
}

// -----------------------------------------------------------------------------
// Dashboard Analytics Data (100% Real PostgreSQL Records)
// -----------------------------------------------------------------------------

export interface RevenueOrderPoint {
  id: string;
  created_at: string;
  total_amount: number;
  order_status: OrderStatus;
  payment_method: Order["payment_method"];
  payment_status: Order["payment_status"];
}

export interface CategorySalesBreakdown {
  categoryId: string;
  categoryName: string;
  revenue: number;
  unitsSold: number;
}

export interface PaymentMethodBreakdown {
  method: "cod" | "razorpay";
  label: string;
  orderCount: number;
  revenue: number;
}

export interface BestSellingProductItem {
  productId: string | null;
  name: string;
  sku: string;
  imageUrl: string | null;
  unitsSold: number;
  revenue: number;
}

export interface LowStockAlertItem {
  variantId: string;
  productId: string;
  productName: string;
  variantTitle: string;
  sku: string;
  stockQuantity: number;
  lowStockThreshold: number;
  status: StockStatus;
  imageUrl: string | null;
}

export interface RecentCustomerItem {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  created_at: string;
  orderCount: number;
  totalSpend: number;
}

export interface DashboardData {
  currency: string;
  kpis: {
    totalRevenue: number;
    averageOrderValue: number;
    totalOrders: number;
    pendingOrders: number;
    totalProducts: number;
    publishedProducts: number;
    lowStockProducts: number;
    lowStockVariants: number;
    registeredCustomers: number;
  };
  revenueOrders: RevenueOrderPoint[];
  orderStatusCounts: Record<OrderStatus, number>;
  categorySales: CategorySalesBreakdown[];
  paymentMethodSales: PaymentMethodBreakdown[];
  recentOrders: Order[];
  bestSellingProducts: BestSellingProductItem[];
  lowStockAlerts: LowStockAlertItem[];
  recentCustomers: RecentCustomerItem[];
}

export async function getDashboardData(supabase: TypedSupabaseClient): Promise<DashboardData> {
  const [storeMeta, orders, orderItems, products, variants, categories, customers] =
    await Promise.all([
      getStoreMeta(supabase),
      fetchAllRows<Order>("getDashboardData(orders)", (from, to) =>
        supabase
          .from("orders")
          .select("*")
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to)
      ),
      fetchAllRows<OrderItem>("getDashboardData(order_items)", (from, to) =>
        supabase
          .from("order_items")
          .select("*")
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to)
      ),
      fetchAllRows<PublicProduct>("getDashboardData(products)", (from, to) =>
        supabase
          .from("products")
          .select(PUBLIC_PRODUCT_COLUMNS)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to)
      ),
      fetchAllRows<ProductVariant>("getDashboardData(product_variants)", (from, to) =>
        supabase
          .from("product_variants")
          .select("*")
          .order("id", { ascending: true })
          .range(from, to)
      ),
      fetchAllRows<Category>("getDashboardData(categories)", (from, to) =>
        supabase
          .from("categories")
          .select("*")
          .order("display_order", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to)
      ),
      fetchAllRows<Profile>("getDashboardData(customers)", (from, to) =>
        supabase
          .from("profiles")
          .select("*")
          .eq("role", "customer")
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to)
      ),
    ]);

  const categoryMap = new Map<string, Category>();
  for (const cat of categories) {
    categoryMap.set(cat.id, cat);
  }

  const productMap = new Map<string, PublicProduct>();
  for (const prod of products) {
    productMap.set(prod.id, prod);
  }

  const variantsByProduct = new Map<string, ProductVariant[]>();
  for (const variant of variants) {
    const existing = variantsByProduct.get(variant.product_id) ?? [];
    existing.push(variant);
    variantsByProduct.set(variant.product_id, existing);
  }

  // Realized revenue using canonical shared rule (never counts cancelled or unpaid razorpay)
  const totalRevenue = calculateRealizedRevenue(orders);
  const averageOrderValue = calculateAverageOrderValue(orders);
  const pendingOrders = orders.filter((o) => o.order_status === "pending").length;
  const publishedProducts = products.filter((p) => p.product_status === "published").length;

  // Count low-stock or out-of-stock active products and gather ALL variant alerts
  let lowStockProducts = 0;
  const lowStockAlerts: LowStockAlertItem[] = [];

  for (const prod of products) {
    if (prod.product_status === "archived") continue;
    const prodVariants = variantsByProduct.get(prod.id) ?? [];
    const prodStatus = getProductStockStatus(prod, prodVariants);
    if (prodStatus === "low_stock" || prodStatus === "out_of_stock") {
      lowStockProducts += 1;
    }

    for (const variant of prodVariants) {
      if (!variant.is_available) continue;
      const vStatus = getVariantStockStatus({
        stockQuantity: variant.stock_quantity,
        lowStockThreshold: prod.low_stock_threshold,
        trackInventory: prod.track_inventory,
        continueSellingOutOfStock: prod.continue_selling_out_of_stock,
        isAvailable: variant.is_available,
      });

      if (vStatus === "low_stock" || vStatus === "out_of_stock") {
        lowStockAlerts.push({
          variantId: variant.id,
          productId: prod.id,
          productName: prod.name,
          variantTitle: variant.title,
          sku: variant.sku,
          stockQuantity: variant.stock_quantity,
          lowStockThreshold: prod.low_stock_threshold,
          status: vStatus,
          imageUrl: prod.main_image_url,
        });
      }
    }
  }

  lowStockAlerts.sort((a, b) => a.stockQuantity - b.stockQuantity);
  const totalLowStockVariants = lowStockAlerts.length;

  // Order status distribution across all 7 statuses
  const orderStatusCounts: Record<OrderStatus, number> = {
    pending: 0,
    confirmed: 0,
    processing: 0,
    packed: 0,
    shipped: 0,
    delivered: 0,
    cancelled: 0,
  };

  for (const order of orders) {
    orderStatusCounts[order.order_status] = (orderStatusCounts[order.order_status] ?? 0) + 1;
  }

  // Payment method sales breakdown (eligible orders for revenue, non-cancelled for order count)
  const codOrders = orders.filter((o) => o.payment_method === "cod" && o.order_status !== "cancelled");
  const razorpayOrders = orders.filter(
    (o) => o.payment_method === "razorpay" && o.order_status !== "cancelled"
  );

  const paymentMethodSales: PaymentMethodBreakdown[] = [
    {
      method: "razorpay",
      label: "Online Payment (Razorpay)",
      orderCount: razorpayOrders.length,
      revenue: calculateRealizedRevenue(razorpayOrders),
    },
    {
      method: "cod",
      label: "Cash on Delivery",
      orderCount: codOrders.length,
      revenue: calculateRealizedRevenue(codOrders),
    },
  ];

  // Map revenue-eligible orders for item-level breakdowns
  const eligibleOrderIds = new Set<string>(
    orders.filter(isOrderRevenueEligible).map((o) => o.id)
  );
  const nonCancelledOrderIds = new Set<string>(
    orders.filter((o) => o.order_status !== "cancelled").map((o) => o.id)
  );

  // Sales by Category & Best-Selling Products
  const categorySalesMap = new Map<string, CategorySalesBreakdown>();
  const productSalesMap = new Map<string, BestSellingProductItem>();

  for (const item of orderItems) {
    const isEligible = eligibleOrderIds.has(item.order_id);
    const isActiveOrder = nonCancelledOrderIds.has(item.order_id);
    if (!isActiveOrder) continue;

    const prod = item.product_id ? productMap.get(item.product_id) : undefined;
    const prodKey = item.product_id ?? `snapshot:${item.sku_snapshot}`;

    const existingProd = productSalesMap.get(prodKey);
    const itemRevenue = isEligible ? item.total_price : 0;

    if (existingProd) {
      existingProd.unitsSold += item.quantity;
      existingProd.revenue = addMoney(existingProd.revenue, itemRevenue);
    } else {
      productSalesMap.set(prodKey, {
        productId: item.product_id,
        name: prod?.name ?? item.product_name_snapshot,
        sku: item.sku_snapshot,
        imageUrl: prod?.main_image_url ?? item.image_snapshot,
        unitsSold: item.quantity,
        revenue: itemRevenue,
      });
    }

    if (isEligible) {
      const catId = prod?.category_id ?? "uncategorized";
      const catName =
        (prod?.category_id ? categoryMap.get(prod.category_id)?.name : null) ?? "Uncategorized";
      const existingCat = categorySalesMap.get(catId);
      if (existingCat) {
        existingCat.revenue = addMoney(existingCat.revenue, item.total_price);
        existingCat.unitsSold += item.quantity;
      } else {
        categorySalesMap.set(catId, {
          categoryId: catId,
          categoryName: catName,
          revenue: item.total_price,
          unitsSold: item.quantity,
        });
      }
    }
  }

  const categorySales = Array.from(categorySalesMap.values()).sort((a, b) => b.revenue - a.revenue);
  const bestSellingProducts = Array.from(productSalesMap.values())
    .sort((a, b) => b.unitsSold - a.unitsSold || b.revenue - a.revenue)
    .slice(0, 6);

  // Customer aggregates for Recent Customer Activity
  const customerOrderStats = new Map<string, { count: number; spend: number }>();
  for (const order of orders) {
    const stat = customerOrderStats.get(order.user_id) ?? { count: 0, spend: 0 };
    stat.count += 1;
    if (isOrderRevenueEligible(order)) {
      stat.spend = addMoney(stat.spend, order.total_amount);
    }
    customerOrderStats.set(order.user_id, stat);
  }

  const recentCustomers: RecentCustomerItem[] = customers.slice(0, 6).map((c) => {
    const stat = customerOrderStats.get(c.id) ?? { count: 0, spend: 0 };
    return {
      id: c.id,
      full_name: c.full_name || formatPhoneForDisplay(c.phone) || "Unnamed Customer",
      email: c.email,
      phone: c.phone,
      created_at: c.created_at,
      orderCount: stat.count,
      totalSpend: stat.spend,
    };
  });

  const revenueOrders: RevenueOrderPoint[] = orders.map((o) => ({
    id: o.id,
    created_at: o.created_at,
    total_amount: o.total_amount,
    order_status: o.order_status,
    payment_method: o.payment_method,
    payment_status: o.payment_status,
  }));

  return {
    currency: storeMeta.currency,
    kpis: {
      totalRevenue,
      averageOrderValue,
      totalOrders: orders.length,
      pendingOrders,
      totalProducts: products.length,
      publishedProducts,
      lowStockProducts,
      lowStockVariants: totalLowStockVariants,
      registeredCustomers: customers.length,
    },
    revenueOrders,
    orderStatusCounts,
    categorySales,
    paymentMethodSales,
    recentOrders: orders.slice(0, 8),
    bestSellingProducts,
    lowStockAlerts: lowStockAlerts.slice(0, 8),
    recentCustomers,
  };
}

// -----------------------------------------------------------------------------
// Products Data
// -----------------------------------------------------------------------------

export interface OwnerProductRow extends Product {
  category_name: string;
  total_stock: number;
  variant_count: number;
  stock_status: StockStatus;
}

export interface ProductsPageData {
  currency: string;
  products: OwnerProductRow[];
  categories: Category[];
  summary: {
    total: number;
    published: number;
    draft: number;
    archived: number;
    lowStock: number;
  };
}

export async function getProductsPageData(
  supabase: TypedSupabaseClient,
  options?: { includeCostPrice?: boolean }
): Promise<ProductsPageData> {
  const includeCostPrice = options?.includeCostPrice === true;

  const [storeMeta, products, variants, categories] = await Promise.all([
    getStoreMeta(supabase),
    fetchAllRows<PublicProduct>("getProductsPageData(products)", (from, to) =>
      supabase
        .from("products")
        .select(PUBLIC_PRODUCT_COLUMNS)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to)
    ),
    fetchAllRows<ProductVariant>("getProductsPageData(product_variants)", (from, to) =>
      supabase
        .from("product_variants")
        .select("*")
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<Category>("getProductsPageData(categories)", (from, to) =>
      supabase
        .from("categories")
        .select("*")
        .order("display_order", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to)
    ),
  ]);

  // SECURITY: Only owners hydrate wholesale cost_price via SECURITY DEFINER RPC
  const costMap = includeCostPrice
    ? await fetchOwnerProductCosts(
        supabase,
        products.map((p) => p.id)
      )
    : new Map<string, number | null>();

  const categoryMap = new Map<string, string>();
  for (const c of categories) {
    categoryMap.set(c.id, c.name);
  }

  const variantsByProduct = new Map<string, ProductVariant[]>();
  for (const v of variants) {
    const list = variantsByProduct.get(v.product_id) ?? [];
    list.push(v);
    variantsByProduct.set(v.product_id, list);
  }

  let published = 0;
  let draft = 0;
  let archived = 0;
  let lowStock = 0;

  const rows: OwnerProductRow[] = products.map((product) => {
    const pVariants = variantsByProduct.get(product.id) ?? [];
    const totalStock = getProductTotalStock(pVariants);
    const stockStatus = getProductStockStatus(product, pVariants);

    if (product.product_status === "published") published += 1;
    else if (product.product_status === "draft") draft += 1;
    else archived += 1;

    if (
      product.product_status !== "archived" &&
      (stockStatus === "low_stock" || stockStatus === "out_of_stock")
    ) {
      lowStock += 1;
    }

    return {
      ...product,
      cost_price: includeCostPrice ? (costMap.get(product.id) ?? null) : null,
      category_name: categoryMap.get(product.category_id) ?? "Unknown",
      total_stock: totalStock,
      variant_count: pVariants.length,
      stock_status: stockStatus,
    };
  });

  return {
    currency: storeMeta.currency,
    products: rows,
    categories,
    summary: {
      total: products.length,
      published,
      draft,
      archived,
      lowStock,
    },
  };
}

export interface ProductDetailForEdit {
  product: Product;
  images: ProductImage[];
  variants: ProductVariant[];
}

export async function getProductForEdit(
  supabase: TypedSupabaseClient,
  productId: string,
  options?: { includeCostPrice?: boolean }
): Promise<ProductDetailForEdit | null> {
  const includeCostPrice = options?.includeCostPrice === true;

  const [productRes, imagesRes, variantsRes, costMap] = await Promise.all([
    supabase
      .from("products")
      .select(PUBLIC_PRODUCT_COLUMNS)
      .eq("id", productId)
      .maybeSingle(),
    supabase
      .from("product_images")
      .select("*")
      .eq("product_id", productId)
      .order("display_order", { ascending: true }),
    supabase
      .from("product_variants")
      .select("*")
      .eq("product_id", productId)
      .order("created_at", { ascending: true }),
    includeCostPrice
      ? fetchOwnerProductCosts(supabase, [productId])
      : Promise.resolve(new Map<string, number | null>()),
  ]);

  logQueryError("getProductForEdit(products)", productRes.error);
  logQueryError("getProductForEdit(product_images)", imagesRes.error);
  logQueryError("getProductForEdit(product_variants)", variantsRes.error);

  if (!productRes.data) return null;

  return {
    product: {
      ...productRes.data,
      cost_price: includeCostPrice ? (costMap.get(productId) ?? null) : null,
    },
    images: imagesRes.data ?? [],
    variants: variantsRes.data ?? [],
  };
}

// -----------------------------------------------------------------------------
// Categories Data
// -----------------------------------------------------------------------------

export interface CategoryWithCount extends Category {
  product_count: number;
}

export async function getCategoriesWithCounts(
  supabase: TypedSupabaseClient
): Promise<CategoryWithCount[]> {
  const [categories, products] = await Promise.all([
    fetchAllRows<Category>("getCategoriesWithCounts(categories)", (from, to) =>
      supabase
        .from("categories")
        .select("*")
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<{ id: string; category_id: string }>(
      "getCategoriesWithCounts(products)",
      (from, to) =>
        supabase
          .from("products")
          .select("id, category_id")
          .order("id", { ascending: true })
          .range(from, to)
    ),
  ]);

  const counts = new Map<string, number>();
  for (const prod of products) {
    counts.set(prod.category_id, (counts.get(prod.category_id) ?? 0) + 1);
  }

  return categories.map((cat) => ({
    ...cat,
    product_count: counts.get(cat.id) ?? 0,
  }));
}

// -----------------------------------------------------------------------------
// Inventory Data
// -----------------------------------------------------------------------------

export interface InventoryStockRow {
  variantId: string;
  productId: string;
  productName: string;
  productSlug: string;
  productStatus: Product["product_status"];
  productImage: string | null;
  categoryId: string;
  categoryName: string;
  variantTitle: string;
  attributes: ProductVariant["attributes"];
  sku: string;
  stockQuantity: number;
  lowStockThreshold: number;
  trackInventory: boolean;
  continueSellingOutOfStock: boolean;
  isAvailable: boolean;
  stockStatus: StockStatus;
}

export interface InventoryAdjustmentRow extends InventoryAdjustment {
  productName: string;
  variantTitle: string;
  variantSku: string;
  adjustedByName: string;
}

export interface InventoryPageData {
  stockRows: InventoryStockRow[];
  adjustments: InventoryAdjustmentRow[];
  categories: Category[];
}

export async function getInventoryPageData(
  supabase: TypedSupabaseClient
): Promise<InventoryPageData> {
  const [products, variants, categories, adjustmentsRes] = await Promise.all([
    fetchAllRows<PublicProduct>("getInventoryPageData(products)", (from, to) =>
      supabase
        .from("products")
        .select(PUBLIC_PRODUCT_COLUMNS)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<ProductVariant>("getInventoryPageData(product_variants)", (from, to) =>
      supabase
        .from("product_variants")
        .select("*")
        .order("stock_quantity", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<Category>("getInventoryPageData(categories)", (from, to) =>
      supabase
        .from("categories")
        .select("*")
        .order("display_order", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to)
    ),
    supabase
      .from("inventory_adjustments")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  logQueryError("getInventoryPageData(inventory_adjustments)", adjustmentsRes.error);
  const adjustments = adjustmentsRes.data ?? [];

  // Fetch ONLY the distinct actor profiles referenced by recent adjustments (instead of entire profiles table)
  const actorIds = Array.from(
    new Set(adjustments.map((a) => a.adjusted_by).filter((id): id is string => Boolean(id)))
  );
  const profilesRes =
    actorIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, full_name, email, phone")
          .in("id", actorIds)
      : { data: [] as { id: string; full_name: string | null; email: string; phone: string | null }[], error: null };

  logQueryError("getInventoryPageData(profiles)", profilesRes.error);
  const profiles = profilesRes.data ?? [];

  const productMap = new Map<string, PublicProduct>();
  for (const p of products) productMap.set(p.id, p);

  const variantMap = new Map<string, ProductVariant>();
  for (const v of variants) variantMap.set(v.id, v);

  const categoryMap = new Map<string, string>();
  for (const c of categories) categoryMap.set(c.id, c.name);

  const profileMap = new Map<string, string>();
  for (const pr of profiles) {
    profileMap.set(
      pr.id,
      pr.full_name || pr.email || formatPhoneForDisplay(pr.phone) || "System"
    );
  }

  const stockRows: InventoryStockRow[] = [];
  for (const variant of variants) {
    const product = productMap.get(variant.product_id);
    if (!product) continue;

    const stockStatus = getVariantStockStatus({
      stockQuantity: variant.stock_quantity,
      lowStockThreshold: product.low_stock_threshold,
      trackInventory: product.track_inventory,
      continueSellingOutOfStock: product.continue_selling_out_of_stock,
      isAvailable: variant.is_available,
    });

    stockRows.push({
      variantId: variant.id,
      productId: product.id,
      productName: product.name,
      productSlug: product.slug,
      productStatus: product.product_status,
      productImage: product.main_image_url,
      categoryId: product.category_id,
      categoryName: categoryMap.get(product.category_id) ?? "Unknown",
      variantTitle: variant.title,
      attributes: variant.attributes ?? {},
      sku: variant.sku,
      stockQuantity: variant.stock_quantity,
      lowStockThreshold: product.low_stock_threshold,
      trackInventory: product.track_inventory,
      continueSellingOutOfStock: product.continue_selling_out_of_stock,
      isAvailable: variant.is_available,
      stockStatus,
    });
  }

  const adjustmentRows: InventoryAdjustmentRow[] = adjustments.map((adj) => {
    const prod = productMap.get(adj.product_id);
    const variant = variantMap.get(adj.variant_id);
    return {
      ...adj,
      productName: prod?.name ?? "Deleted Product",
      variantTitle: variant?.title ?? "Deleted Variant",
      variantSku: variant?.sku ?? "—",
      adjustedByName: adj.adjusted_by ? profileMap.get(adj.adjusted_by) ?? "User" : "System",
    };
  });

  return {
    stockRows,
    adjustments: adjustmentRows,
    categories,
  };
}

// -----------------------------------------------------------------------------
// Orders Data
// -----------------------------------------------------------------------------

export interface OwnerOrderListItem extends Order {
  item_count: number;
}

export async function getOrdersListData(supabase: TypedSupabaseClient): Promise<{
  currency: string;
  orders: OwnerOrderListItem[];
}> {
  const [storeMeta, orders, items] = await Promise.all([
    getStoreMeta(supabase),
    fetchAllRows<Order>("getOrdersListData(orders)", (from, to) =>
      supabase
        .from("orders")
        .select("*")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to)
    ),
    fetchAllRows<{ order_id: string; quantity: number }>(
      "getOrdersListData(order_items)",
      (from, to) =>
        supabase
          .from("order_items")
          .select("order_id, quantity")
          .order("id", { ascending: true })
          .range(from, to)
    ),
  ]);

  const countMap = new Map<string, number>();
  for (const item of items) {
    countMap.set(item.order_id, (countMap.get(item.order_id) ?? 0) + item.quantity);
  }

  return {
    currency: storeMeta.currency,
    orders: orders.map((order) => ({
      ...order,
      item_count: countMap.get(order.id) ?? 0,
    })),
  };
}

export interface OrderHistoryEntryWithActor extends OrderStatusHistory {
  actor_name: string;
}

export interface OwnerOrderDetail {
  currency: string;
  order: Order;
  items: OrderItem[];
  payments: Payment[];
  history: OrderHistoryEntryWithActor[];
  customerProfile: Profile | null;
}

export async function getOrderDetail(
  supabase: TypedSupabaseClient,
  orderId: string
): Promise<OwnerOrderDetail | null> {
  const [storeMeta, orderRes, itemsRes, paymentsRes, historyRes] = await Promise.all([
    getStoreMeta(supabase),
    supabase.from("orders").select("*").eq("id", orderId).maybeSingle(),
    supabase
      .from("order_items")
      .select("*")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true }),
    supabase
      .from("payments")
      .select("*")
      .eq("order_id", orderId)
      .order("created_at", { ascending: false }),
    supabase
      .from("order_status_history")
      .select("*")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true }),
  ]);

  logQueryError("getOrderDetail(orders)", orderRes.error);
  logQueryError("getOrderDetail(order_items)", itemsRes.error);
  logQueryError("getOrderDetail(payments)", paymentsRes.error);
  logQueryError("getOrderDetail(order_status_history)", historyRes.error);

  if (!orderRes.data) return null;

  const order = orderRes.data;
  const historyRows = historyRes.data ?? [];

  const actorIds = Array.from(
    new Set(
      [order.user_id, ...historyRows.map((h) => h.changed_by)].filter(
        (id): id is string => Boolean(id)
      )
    )
  );

  let profiles: Profile[] = [];
  if (actorIds.length > 0) {
    const { data, error } = await supabase.from("profiles").select("*").in("id", actorIds);
    logQueryError("getOrderDetail(profiles)", error);
    profiles = data ?? [];
  }

  const profileMap = new Map<string, Profile>();
  for (const p of profiles) profileMap.set(p.id, p);

  const history: OrderHistoryEntryWithActor[] = historyRows.map((entry) => {
    const actor = entry.changed_by ? profileMap.get(entry.changed_by) : null;
    return {
      ...entry,
      actor_name: actor
        ? actor.full_name || actor.email || formatPhoneForDisplay(actor.phone) || "System"
        : "System",
    };
  });

  return {
    currency: storeMeta.currency,
    order,
    items: itemsRes.data ?? [],
    payments: paymentsRes.data ?? [],
    history,
    customerProfile: profileMap.get(order.user_id) ?? null,
  };
}

// -----------------------------------------------------------------------------
// Customers Data (Read-Only Privacy-Respecting Views)
// -----------------------------------------------------------------------------

export interface OwnerCustomerRow {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  created_at: string;
  total_orders: number;
  total_spending: number;
  last_order_at: string | null;
}

export async function getCustomersListData(supabase: TypedSupabaseClient): Promise<{
  currency: string;
  customers: OwnerCustomerRow[];
}> {
  const [storeMeta, profiles, orders] = await Promise.all([
    getStoreMeta(supabase),
    fetchAllRows<Profile>("getCustomersListData(profiles)", (from, to) =>
      supabase
        .from("profiles")
        .select("*")
        .eq("role", "customer")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to)
    ),
    fetchAllRows<
      Pick<
        Order,
        "user_id" | "total_amount" | "order_status" | "payment_method" | "payment_status" | "created_at"
      >
    >("getCustomersListData(orders)", (from, to) =>
      supabase
        .from("orders")
        .select("user_id, total_amount, order_status, payment_method, payment_status, created_at")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to)
    ),
  ]);

  const statsMap = new Map<
    string,
    { totalOrders: number; totalSpending: number; lastOrderAt: string | null }
  >();

  for (const order of orders) {
    const current = statsMap.get(order.user_id) ?? {
      totalOrders: 0,
      totalSpending: 0,
      lastOrderAt: null,
    };
    current.totalOrders += 1;
    if (isOrderRevenueEligible(order)) {
      current.totalSpending = addMoney(current.totalSpending, order.total_amount);
    }
    if (!current.lastOrderAt || order.created_at > current.lastOrderAt) {
      current.lastOrderAt = order.created_at;
    }
    statsMap.set(order.user_id, current);
  }

  return {
    currency: storeMeta.currency,
    customers: profiles.map((profile) => {
      const stat = statsMap.get(profile.id) ?? {
        totalOrders: 0,
        totalSpending: 0,
        lastOrderAt: null,
      };
      return {
        id: profile.id,
        full_name: profile.full_name || formatPhoneForDisplay(profile.phone) || "Unnamed Customer",
        email: profile.email,
        phone: profile.phone,
        created_at: profile.created_at,
        total_orders: stat.totalOrders,
        total_spending: stat.totalSpending,
        last_order_at: stat.lastOrderAt,
      };
    }),
  };
}

export interface OwnerCustomerDetail {
  currency: string;
  customer: Profile;
  orders: Order[];
  totalOrders: number;
  totalSpending: number;
  averageOrderValue: number;
}

export async function getCustomerDetail(
  supabase: TypedSupabaseClient,
  customerId: string
): Promise<OwnerCustomerDetail | null> {
  const [storeMeta, profileRes, orders] = await Promise.all([
    getStoreMeta(supabase),
    supabase
      .from("profiles")
      .select("*")
      .eq("id", customerId)
      .eq("role", "customer")
      .maybeSingle(),
    fetchAllRows<Order>("getCustomerDetail(orders)", (from, to) =>
      supabase
        .from("orders")
        .select("*")
        .eq("user_id", customerId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to)
    ),
  ]);

  logQueryError("getCustomerDetail(profiles)", profileRes.error);

  if (!profileRes.data) return null;

  return {
    currency: storeMeta.currency,
    customer: profileRes.data,
    orders,
    totalOrders: orders.length,
    totalSpending: calculateRealizedRevenue(orders),
    averageOrderValue: calculateAverageOrderValue(orders),
  };
}

// -----------------------------------------------------------------------------
// Coupons Data
// -----------------------------------------------------------------------------

export async function getCouponsListData(supabase: TypedSupabaseClient): Promise<{
  currency: string;
  coupons: Coupon[];
}> {
  const [storeMeta, coupons] = await Promise.all([
    getStoreMeta(supabase),
    fetchAllRows<Coupon>("getCouponsListData(coupons)", (from, to) =>
      supabase
        .from("coupons")
        .select("*")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to)
    ),
  ]);

  return {
    currency: storeMeta.currency,
    coupons,
  };
}
