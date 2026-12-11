import nodemailer from "nodemailer";
import { safeLog, sanitizeMessage } from "@/lib/env";

export interface TicketEmailParams {
  to: string;
  brandName: string;
  ticketId: string;
  ticketNumber: string;
  subject?: string;
}

export interface WelcomeEmailParams {
  to: string;
  name: string;
  brandName?: string;
}

export interface OrderEmailParams {
  to: string;
  brandName?: string;
  orderId: string;
  orderNumber: string;
  serviceName: string;
  quantity: number;
  amount: string;
  currency: string;
}

export interface TopUpEmailParams {
  to: string;
  brandName?: string;
  amount: string;
  currency: string;
  newBalance: string;
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

function getBaseUrl(): string {
  return (process.env.AUTH_URL || "https://khmertechsmm.store").replace(/\/+$/, "");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendBrandedCardEmail(params: {
  to: string;
  brandName?: string;
  subject: string;
  greeting?: string;
  lines: string[];
  buttonLabel: string;
  buttonUrl: string;
  logEvent: string;
  logMeta?: Record<string, unknown>;
}): Promise<{ sent: boolean; reason?: string }> {
  if (!isSmtpConfigured()) {
    safeLog("info", `${params.logEvent}_skipped_no_smtp`, {
      to: params.to,
      ...params.logMeta,
    });
    return { sent: false, reason: "SMTP_NOT_CONFIGURED" };
  }

  const brand = params.brandName?.trim() || "Khmer Tech SMM";
  const from = process.env.SMTP_FROM?.trim() || `${brand} <${process.env.SMTP_USER}>`;
  const port = Number.parseInt(process.env.SMTP_PORT || "587", 10) || 587;
  const greeting = params.greeting || "Hello,";

  const bodyHtml = params.lines
    .map(
      (line, idx) =>
        `<p style="margin:0 0 ${idx === params.lines.length - 1 ? 18 : 8}px;">${escapeHtml(line)}</p>`
    )
    .join("\n        ");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background:#f8fafc; padding:24px;">
      <div style="max-width:520px; margin:0 auto; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:28px; color:#1e293b; font-size:15px; line-height:1.6;">
        <p style="margin:0 0 16px;">${escapeHtml(greeting)}</p>
        ${bodyHtml}
        <p style="margin:0 0 24px;">
          <a href="${params.buttonUrl}" style="display:inline-block; background:#2563eb; color:#ffffff; text-decoration:none; font-weight:600; padding:10px 20px; border-radius:6px;">
            ${escapeHtml(params.buttonLabel)}
          </a>
        </p>
        <p style="margin:0 0 4px;">Best regards,</p>
        <p style="margin:0 0 24px; color:#2563eb; font-weight:600;">${escapeHtml(brand)} team</p>
        <p style="margin:0; font-size:12px; color:#64748b; border-top:1px solid #f1f5f9; padding-top:14px;">
          If you have an issue with the button, follow the link or paste it to your browser:<br />
          <a href="${params.buttonUrl}" style="color:#2563eb; word-break:break-all;">${params.buttonUrl}</a>
        </p>
      </div>
    </div>
  `;

  const text = [
    greeting,
    "",
    ...params.lines,
    params.buttonUrl,
    "",
    "Best regards,",
    `${brand} team`,
  ].join("\n");

  try {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });

    await transporter.sendMail({
      from,
      to: params.to,
      subject: params.subject,
      text,
      html,
    });

    safeLog("info", `${params.logEvent}_sent`, {
      to: params.to,
      ...params.logMeta,
    });
    return { sent: true };
  } catch (err) {
    safeLog("warn", `${params.logEvent}_failed`, {
      to: params.to,
      ...params.logMeta,
      error: sanitizeMessage(err),
    });
    return { sent: false, reason: sanitizeMessage(err) };
  }
}

/**
 * Sends a clean transactional "New message" email notification matching the
 * Support Ticket email format with a direct "View message" button.
 */
export async function sendTicketNotificationEmail(
  params: TicketEmailParams
): Promise<{ sent: boolean; reason?: string }> {
  const ticketUrl = `${getBaseUrl()}/support?ticket=${encodeURIComponent(params.ticketId)}`;
  return sendBrandedCardEmail({
    to: params.to,
    brandName: params.brandName,
    subject: params.subject || "New message",
    lines: [
      "You have received a new message in the ticket.",
      "Click the button below to view it:",
    ],
    buttonLabel: "View message",
    buttonUrl: ticketUrl,
    logEvent: "ticket_email",
    logMeta: { ticketNumber: params.ticketNumber },
  });
}

/**
 * Sends a welcome email automatically when a new client signs up (Email or Google).
 */
export async function sendWelcomeEmail(
  params: WelcomeEmailParams
): Promise<{ sent: boolean; reason?: string }> {
  const brand = params.brandName || "Khmer Tech SMM";
  const dashboardUrl = `${getBaseUrl()}/new-order`;
  return sendBrandedCardEmail({
    to: params.to,
    brandName: brand,
    subject: `Welcome to ${brand}`,
    greeting: `Hello ${params.name || ""},`.replace(" ,", ","),
    lines: [
      `Thank you for creating your account with ${brand}.`,
      "You can now add funds via KHQR and start placing orders anytime.",
      "Click the button below to get started:",
    ],
    buttonLabel: "Start ordering",
    buttonUrl: dashboardUrl,
    logEvent: "welcome_email",
  });
}

/**
 * Sends an automatic order confirmation email when a client places an order.
 */
export async function sendOrderCreatedEmail(
  params: OrderEmailParams
): Promise<{ sent: boolean; reason?: string }> {
  const orderUrl = `${getBaseUrl()}/orders/${encodeURIComponent(params.orderId)}`;
  return sendBrandedCardEmail({
    to: params.to,
    brandName: params.brandName,
    subject: `Order Confirmed — ${params.orderNumber}`,
    lines: [
      `Your order ${params.orderNumber} has been received.`,
      `Service: ${params.serviceName}`,
      `Quantity: ${params.quantity} | Total: ${params.amount} ${params.currency}`,
      "Click the button below to track your order status:",
    ],
    buttonLabel: "View order",
    buttonUrl: orderUrl,
    logEvent: "order_email",
    logMeta: { orderNumber: params.orderNumber },
  });
}

/**
 * Sends an automatic payment receipt email when a wallet top-up is confirmed.
 */
export async function sendTopUpApprovedEmail(
  params: TopUpEmailParams
): Promise<{ sent: boolean; reason?: string }> {
  const fundsUrl = `${getBaseUrl()}/add-funds`;
  return sendBrandedCardEmail({
    to: params.to,
    brandName: params.brandName,
    subject: `Funds Added — ${params.amount} ${params.currency}`,
    lines: [
      `Your deposit of ${params.amount} ${params.currency} has been confirmed and added to your wallet.`,
      `New wallet balance: ${params.newBalance} ${params.currency}`,
      "Click the button below to view your wallet:",
    ],
    buttonLabel: "View wallet",
    buttonUrl: fundsUrl,
    logEvent: "topup_email",
    logMeta: { amount: params.amount, currency: params.currency },
  });
}
