import { isSendableCustomerEmail } from "../domain/checkout";
import { formatCurrency } from "../domain/pricing";
import { getOwnerUrl, getServerEnv, getStoreUrl, isEmailConfigured } from "../env";

export interface NotificationResult {
  sent: boolean;
  provider: "resend" | "none";
  messageId?: string;
  reason?: string;
}

export interface SendEmailParams {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
}

export interface OrderNotificationPayload {
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  totalAmount: number;
  codAdvanceAmount?: number;
  codBalanceAmount?: number;
  currency?: string;
  paymentMethod: "cod" | "razorpay";
  itemCount?: number;
  storeName?: string;
}

export interface OrderShippedNotificationPayload extends OrderNotificationPayload {
  courierName?: string | null;
  trackingNumber?: string | null;
}

export interface LowStockAlertPayload {
  productName: string;
  variantTitle: string;
  sku: string;
  currentStock: number;
  lowStockThreshold: number;
  ownerEmail?: string;
  storeName?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function wrapEmailLayout(params: {
  storeName: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaHref?: string;
}): string {
  const ctaBlock =
    params.ctaLabel && params.ctaHref
      ? `<p style="margin:24px 0 0;"><a href="${escapeHtml(params.ctaHref)}" style="display:inline-block;background:#2563EB;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:12px 20px;border-radius:8px;">${escapeHtml(params.ctaLabel)}</a></p>`
      : "";

  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:32px 16px;background:#F7F8FA;font-family:-apple-system,BlinkMacSystemFont,'Inter',sans-serif;color:#111318;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E7E9EE;border-radius:12px;overflow:hidden;">
      <tr>
        <td style="padding:28px 32px;border-bottom:1px solid #E7E9EE;">
          <div style="font-size:16px;font-weight:700;letter-spacing:0.14em;color:#111318;">${escapeHtml(params.storeName)}</div>
        </td>
      </tr>
      <tr>
        <td style="padding:32px;">
          <h1 style="margin:0 0 12px;font-size:20px;font-weight:600;color:#111318;">${escapeHtml(params.heading)}</h1>
          <div style="font-size:14px;line-height:1.6;color:#3F444F;">${params.bodyHtml}</div>
          ${ctaBlock}
        </td>
      </tr>
      <tr>
        <td style="padding:16px 32px;background:#F7F8FA;border-top:1px solid #E7E9EE;font-size:12px;color:#747985;">
          Sent automatically by ${escapeHtml(params.storeName)}. Please do not reply directly to this message.
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

/**
 * Low-level email dispatch using Resend API when configured.
 * Returns `{ sent: false, provider: "none", reason }` honestly when unconfigured.
 */
export async function sendEmailNotification(
  params: SendEmailParams
): Promise<NotificationResult> {
  if (typeof window !== "undefined") {
    return {
      sent: false,
      provider: "none",
      reason: "Email notifications can only be sent from server contexts.",
    };
  }

  if (!isEmailConfigured()) {
    const reason =
      "Email provider is not configured (set EMAIL_PROVIDER_API_KEY and EMAIL_FROM_ADDRESS).";
    console.info(`[ffh:notifications] Skipped "${params.subject}": ${reason}`);
    return {
      sent: false,
      provider: "none",
      reason,
    };
  }

  const env = getServerEnv();
  const recipients = (Array.isArray(params.to) ? params.to : [params.to])
    .map((addr) => addr.trim())
    .filter(Boolean);

  if (recipients.length === 0) {
    return {
      sent: false,
      provider: "none",
      reason: "No valid recipient email address provided.",
    };
  }

  if (env.emailProvider.toLowerCase() !== "resend") {
    const reason = `Unsupported email provider "${env.emailProvider}". Configure EMAIL_PROVIDER=resend.`;
    console.warn(`[ffh:notifications] ${reason}`);
    return {
      sent: false,
      provider: "none",
      reason,
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.emailProviderApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.emailFromAddress,
        to: recipients,
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      return {
        sent: false,
        provider: "resend",
        reason: `Resend API failed (${response.status}): ${errorText || response.statusText}`,
      };
    }

    const data = (await response.json()) as { id?: string };
    return {
      sent: true,
      provider: "resend",
      messageId: data.id,
    };
  } catch (err) {
    return {
      sent: false,
      provider: "resend",
      reason: err instanceof Error ? err.message : "Network error sending notification.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendOrderConfirmationNotification(
  payload: OrderNotificationPayload
): Promise<NotificationResult> {
  if (!isSendableCustomerEmail(payload.customerEmail)) {
    return {
      sent: false,
      provider: "none",
      reason: "No customer email address provided.",
    };
  }
  const storeName = payload.storeName || "Famous Fashion Hub";
  const formattedTotal = formatCurrency(payload.totalAmount, payload.currency || "INR");
  const ordersUrl = `${getStoreUrl()}/account/orders`;

  const html = wrapEmailLayout({
    storeName,
    heading: `Order Confirmed — ${payload.orderNumber}`,
    bodyHtml: `
      <p>Hi ${escapeHtml(payload.customerName)},</p>
      <p>Thank you for shopping with ${escapeHtml(storeName)}. We have received your order <strong>${escapeHtml(payload.orderNumber)}</strong>.</p>
      <p><strong>Order Total:</strong> ${escapeHtml(formattedTotal)}<br/>
      <strong>Payment Method:</strong> ${payload.paymentMethod === "cod" ? "Cash on Delivery" : "Online Payment (Razorpay)"}</p>
      <p>We will notify you as soon as your items are packed and dispatched.</p>
    `,
    ctaLabel: "Track Your Order",
    ctaHref: ordersUrl,
  });

  const text = [
    `Hi ${payload.customerName},`,
    `Thank you for your order ${payload.orderNumber} with ${storeName}.`,
    `Total: ${formattedTotal} (${payload.paymentMethod === "cod" ? "Cash on Delivery" : "Razorpay"})`,
    `Track your order: ${ordersUrl}`,
  ].join("\n\n");

  return sendEmailNotification({
    to: payload.customerEmail,
    subject: `${storeName} — Order ${payload.orderNumber} received`,
    html,
    text,
  });
}

export async function sendPaymentConfirmationNotification(
  payload: OrderNotificationPayload
): Promise<NotificationResult> {
  if (!isSendableCustomerEmail(payload.customerEmail)) {
    return {
      sent: false,
      provider: "none",
      reason: "No customer email address provided.",
    };
  }
  const storeName = payload.storeName || "Famous Fashion Hub";
  const currency = payload.currency || "INR";
  const isPartialCod =
    payload.paymentMethod === "cod" &&
    typeof payload.codAdvanceAmount === "number" &&
    payload.codAdvanceAmount > 0;
  const formattedTotal = formatCurrency(payload.totalAmount, currency);
  const formattedAdvance = isPartialCod
    ? formatCurrency(payload.codAdvanceAmount!, currency)
    : formattedTotal;
  const formattedBalance = isPartialCod
    ? formatCurrency(payload.codBalanceAmount ?? Math.max(0, payload.totalAmount - payload.codAdvanceAmount!), currency)
    : null;
  const ordersUrl = `${getStoreUrl()}/account/orders`;

  const html = wrapEmailLayout({
    storeName,
    heading: isPartialCod
      ? `COD Advance Verified — ${payload.orderNumber}`
      : `Payment Verified — ${payload.orderNumber}`,
    bodyHtml: isPartialCod
      ? `
      <p>Hi ${escapeHtml(payload.customerName)},</p>
      <p>Your upfront COD advance of <strong>${escapeHtml(formattedAdvance)}</strong> for order <strong>${escapeHtml(payload.orderNumber)}</strong> has been verified and your order is now confirmed.</p>
      <p><strong>Order Total:</strong> ${escapeHtml(formattedTotal)}<br/>
      <strong>Advance Paid Online:</strong> ${escapeHtml(formattedAdvance)}<br/>
      <strong>Balance Payable on Delivery (COD):</strong> ${escapeHtml(formattedBalance!)}</p>
    `
      : `
      <p>Hi ${escapeHtml(payload.customerName)},</p>
      <p>Your payment of <strong>${escapeHtml(formattedTotal)}</strong> for order <strong>${escapeHtml(payload.orderNumber)}</strong> has been verified and your order is now confirmed.</p>
    `,
    ctaLabel: "View Order Details",
    ctaHref: ordersUrl,
  });

  const text = isPartialCod
    ? [
        `Hi ${payload.customerName},`,
        `Your upfront COD advance of ${formattedAdvance} for order ${payload.orderNumber} has been verified and your order is confirmed.`,
        `Order Total: ${formattedTotal} | Advance Paid Online: ${formattedAdvance} | Balance Payable on Delivery: ${formattedBalance}`,
        `View order: ${ordersUrl}`,
      ].join("\n\n")
    : [
        `Hi ${payload.customerName},`,
        `Your payment of ${formattedTotal} for order ${payload.orderNumber} has been verified.`,
        `View order: ${ordersUrl}`,
      ].join("\n\n");

  return sendEmailNotification({
    to: payload.customerEmail,
    subject: isPartialCod
      ? `${storeName} — COD advance received for ${payload.orderNumber}`
      : `${storeName} — Payment received for ${payload.orderNumber}`,
    html,
    text,
  });
}

export async function sendOrderShippedNotification(
  payload: OrderShippedNotificationPayload
): Promise<NotificationResult> {
  if (!isSendableCustomerEmail(payload.customerEmail)) {
    return {
      sent: false,
      provider: "none",
      reason: "No customer email address provided.",
    };
  }
  const storeName = payload.storeName || "Famous Fashion Hub";
  const ordersUrl = `${getStoreUrl()}/account/orders`;
  const trackingLine = payload.trackingNumber
    ? `<p><strong>Courier:</strong> ${escapeHtml(payload.courierName || "Carrier")}<br/><strong>Tracking Number:</strong> ${escapeHtml(payload.trackingNumber)}</p>`
    : "";

  const html = wrapEmailLayout({
    storeName,
    heading: `Your Order Has Shipped — ${payload.orderNumber}`,
    bodyHtml: `
      <p>Hi ${escapeHtml(payload.customerName)},</p>
      <p>Good news! Order <strong>${escapeHtml(payload.orderNumber)}</strong> is on its way.</p>
      ${trackingLine}
    `,
    ctaLabel: "View Shipment Status",
    ctaHref: ordersUrl,
  });

  const text = [
    `Hi ${payload.customerName},`,
    `Your order ${payload.orderNumber} has shipped.`,
    payload.trackingNumber
      ? `Courier: ${payload.courierName || "Carrier"} | Tracking: ${payload.trackingNumber}`
      : "",
    `View order: ${ordersUrl}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return sendEmailNotification({
    to: payload.customerEmail,
    subject: `${storeName} — Order ${payload.orderNumber} shipped`,
    html,
    text,
  });
}

export async function sendOrderDeliveredNotification(
  payload: OrderNotificationPayload
): Promise<NotificationResult> {
  const storeName = payload.storeName || "Famous Fashion Hub";
  const ordersUrl = `${getStoreUrl()}/account/orders`;

  const html = wrapEmailLayout({
    storeName,
    heading: `Order Delivered — ${payload.orderNumber}`,
    bodyHtml: `
      <p>Hi ${escapeHtml(payload.customerName)},</p>
      <p>Your order <strong>${escapeHtml(payload.orderNumber)}</strong> has been marked as delivered. We hope you love everything you received.</p>
    `,
    ctaLabel: "View Order",
    ctaHref: ordersUrl,
  });

  const text = [
    `Hi ${payload.customerName},`,
    `Your order ${payload.orderNumber} has been delivered.`,
    `View order: ${ordersUrl}`,
  ].join("\n\n");

  return sendEmailNotification({
    to: payload.customerEmail,
    subject: `${storeName} — Order ${payload.orderNumber} delivered`,
    html,
    text,
  });
}

export async function sendLowStockOwnerAlert(
  payload: LowStockAlertPayload
): Promise<NotificationResult> {
  if (typeof window !== "undefined") {
    return {
      sent: false,
      provider: "none",
      reason: "Low-stock owner alerts can only be sent from server contexts.",
    };
  }

  const env = getServerEnv();
  const recipient = payload.ownerEmail || env.ownerAlertEmail;
  if (!recipient) {
    return {
      sent: false,
      provider: "none",
      reason: "No OWNER_ALERT_EMAIL configured for low-stock alerts.",
    };
  }

  const storeName = payload.storeName || "Famous Fashion Hub";
  const inventoryUrl = `${getOwnerUrl()}/inventory`;

  const html = wrapEmailLayout({
    storeName,
    heading: `Low Stock Alert — ${payload.productName}`,
    bodyHtml: `
      <p>Inventory for <strong>${escapeHtml(payload.productName)} (${escapeHtml(payload.variantTitle)})</strong> has dropped to or below its threshold.</p>
      <p><strong>SKU:</strong> ${escapeHtml(payload.sku)}<br/>
      <strong>Remaining Stock:</strong> ${payload.currentStock}<br/>
      <strong>Alert Threshold:</strong> ${payload.lowStockThreshold}</p>
    `,
    ctaLabel: "Manage Inventory",
    ctaHref: inventoryUrl,
  });

  const text = [
    `Low Stock Alert — ${payload.productName} (${payload.variantTitle})`,
    `SKU: ${payload.sku}`,
    `Remaining Stock: ${payload.currentStock} (Threshold: ${payload.lowStockThreshold})`,
    `Manage Inventory: ${inventoryUrl}`,
  ].join("\n");

  return sendEmailNotification({
    to: recipient,
    subject: `[${storeName}] Low Stock: ${payload.productName} (${payload.sku})`,
    html,
    text,
  });
}
