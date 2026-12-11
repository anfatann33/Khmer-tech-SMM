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

export type EmailProviderKind = "BREVO_API" | "RESEND_API" | "SMTP" | "NONE";

export function getConfiguredEmailProvider(): EmailProviderKind {
  if (process.env.BREVO_API_KEY?.trim()) return "BREVO_API";
  if (process.env.RESEND_API_KEY?.trim()) return "RESEND_API";
  if (
    process.env.SMTP_HOST?.trim() &&
    process.env.SMTP_USER?.trim() &&
    process.env.SMTP_PASS?.trim()
  ) {
    return "SMTP";
  }
  return "NONE";
}

export function isSmtpConfigured(): boolean {
  return getConfiguredEmailProvider() !== "NONE";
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

function parseFromHeader(
  rawFrom: string | undefined,
  brand: string
): { name: string; email: string; formatted: string } {
  const trimmed = rawFrom?.trim() || "";
  const angleMatch = trimmed.match(/^(.+?)\s*<([^>]+)>$/);
  if (angleMatch) {
    const name = angleMatch[1].replace(/^["']|["']$/g, "").trim() || brand;
    const email = angleMatch[2].trim();
    return { name, email, formatted: `${name} <${email}>` };
  }
  if (trimmed.includes("@")) {
    return { name: brand, email: trimmed, formatted: `${brand} <${trimmed}>` };
  }
  const fallbackEmail =
    process.env.SMTP_USER?.trim() ||
    process.env.ADMIN_BOOTSTRAP_EMAIL?.trim() ||
    "noreply@khmertechsmm.store";
  return {
    name: brand,
    email: fallbackEmail,
    formatted: `${brand} <${fallbackEmail}>`,
  };
}

async function sendViaBrevoApi(params: {
  senderName: string;
  senderEmail: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<void> {
  const apiKey = process.env.BREVO_API_KEY!.trim();
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "api-key": apiKey,
    },
    body: JSON.stringify({
      sender: { name: params.senderName, email: params.senderEmail },
      to: [{ email: params.to }],
      subject: params.subject,
      htmlContent: params.html,
      textContent: params.text,
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Brevo API HTTP ${res.status}: ${detail.slice(0, 200)}`);
  }
}

async function sendViaResendApi(params: {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY!.trim();
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      from: params.from,
      to: [params.to],
      subject: params.subject,
      html: params.html,
      text: params.text,
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Resend API HTTP ${res.status}: ${detail.slice(0, 200)}`);
  }
}

async function sendViaSmtp(params: {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<void> {
  const port = Number.parseInt(process.env.SMTP_PORT || "587", 10) || 587;
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  await transporter.sendMail({
    from: params.from,
    to: params.to,
    subject: params.subject,
    text: params.text,
    html: params.html,
  });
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
}): Promise<{ sent: boolean; provider: EmailProviderKind; reason?: string }> {
  const provider = getConfiguredEmailProvider();
  if (provider === "NONE") {
    safeLog("info", `${params.logEvent}_skipped_no_email_provider`, {
      to: params.to,
      ...params.logMeta,
    });
    return {
      sent: false,
      provider,
      reason:
        "Email is not configured yet. Add BREVO_API_KEY (recommended on Railway) or RESEND_API_KEY in Railway Variables.",
    };
  }

  const brand = params.brandName?.trim() || "Khmer Tech SMM";
  const sender = parseFromHeader(process.env.SMTP_FROM, brand);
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
    if (provider === "BREVO_API") {
      await sendViaBrevoApi({
        senderName: sender.name,
        senderEmail: sender.email,
        to: params.to,
        subject: params.subject,
        html,
        text,
      });
    } else if (provider === "RESEND_API") {
      await sendViaResendApi({
        from: sender.formatted,
        to: params.to,
        subject: params.subject,
        html,
        text,
      });
    } else {
      await sendViaSmtp({
        from: sender.formatted,
        to: params.to,
        subject: params.subject,
        html,
        text,
      });
    }

    safeLog("info", `${params.logEvent}_sent`, {
      to: params.to,
      provider,
      ...params.logMeta,
    });
    return { sent: true, provider };
  } catch (err) {
    const cleanErr = sanitizeMessage(err);
    safeLog("warn", `${params.logEvent}_failed`, {
      to: params.to,
      provider,
      ...params.logMeta,
      error: cleanErr,
    });
    return { sent: false, provider, reason: cleanErr };
  }
}

export async function sendTicketNotificationEmail(
  params: TicketEmailParams
): Promise<{ sent: boolean; provider: EmailProviderKind; reason?: string }> {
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

export async function sendWelcomeEmail(
  params: WelcomeEmailParams
): Promise<{ sent: boolean; provider: EmailProviderKind; reason?: string }> {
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

export async function sendOrderCreatedEmail(
  params: OrderEmailParams
): Promise<{ sent: boolean; provider: EmailProviderKind; reason?: string }> {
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

export async function sendTopUpApprovedEmail(
  params: TopUpEmailParams
): Promise<{ sent: boolean; provider: EmailProviderKind; reason?: string }> {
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

export async function sendTestEmail(params: {
  to: string;
  brandName?: string;
}): Promise<{ sent: boolean; provider: EmailProviderKind; reason?: string }> {
  const brand = params.brandName || "Khmer Tech SMM";
  return sendBrandedCardEmail({
    to: params.to,
    brandName: brand,
    subject: `Test Email — ${brand}`,
    lines: [
      "Your automatic client email notifications are configured and working properly.",
      "Customers will now automatically receive emails when they sign up, add funds, place orders, or report an order issue.",
    ],
    buttonLabel: "Open Dashboard",
    buttonUrl: `${getBaseUrl()}/admin`,
    logEvent: "test_email",
  });
}
