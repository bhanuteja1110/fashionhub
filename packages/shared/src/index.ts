/**
 * `@spread/shared` public entrypoint.
 *
 * NOTE: Server-only Node crypto payment helpers (`createRazorpayOrder`,
 * `verifyRazorpayPaymentSignature`, `verifyRazorpayWebhookSignature`,
 * `getPublicRazorpayKeyId`) are exported from `@spread/shared/payments` so
 * Client Components importing `@spread/shared` never pull `node:crypto` into
 * browser bundles.
 */

export * from "./env";
export * from "./types";
export * from "./schemas";
export * from "./domain";
export * from "./supabase";
export * from "./notifications";
export * from "./rate-limit";
export type {
  CreateRazorpayOrderInput,
  RazorpayOrderPaymentEntity,
  RazorpayOrderResponse,
  VerifyPaymentSignatureInput,
  VerifyWebhookSignatureInput,
} from "./payments";
