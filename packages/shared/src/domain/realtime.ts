export const CATALOG_SYNC_CHANNEL = "catalog:sync" as const;
export const CATALOG_SYNC_EVENT = "catalog_change" as const;
export const CATALOG_SYNC_DOM_EVENT = "ffh:catalog-sync" as const;

export type CatalogChangeType =
  | "product_created"
  | "product_updated"
  | "product_deleted"
  | "product_status_changed"
  | "inventory_updated"
  | "category_changed"
  | "settings_updated";

/**
 * Public-safe catalog synchronization payload broadcast via Supabase Realtime.
 * SECURITY: Must NEVER include wholesale `cost_price`, customer PII, or secrets.
 */
export interface CatalogChangePayload {
  id: string;
  type: CatalogChangeType;
  productId?: string;
  productSlug?: string;
  previousProductSlug?: string;
  categorySlug?: string;
  status?: string;
  ts: number;
}
