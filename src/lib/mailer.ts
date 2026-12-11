import nodemailer from "nodemailer";
import { safeLog, sanitizeMessage } from "@/lib/env";

export interface TicketEmailParams {
  to: string;
  brandName: string;
  ticketId: string;
  ticketNumber: string;
  subject?: string;
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

/**
 * Sends a clean transactional "New message" email notification matching the
 * Support Ticket email format with a direct "View message" button.
 * Fails gracefully (never breaks ticket creation) if SMTP is not configured.
 */
export async function sendTicketNotificationEmail(
  params: TicketEmailParams
): Promise<{ sent: boolean; reason?: string }> {
  if (!isSmtpConfigured()) {
    safeLog("info", "ticket_email_skipped_no_smtp", {
      to: params.to,
      ticketNumber: params.ticketNumber,
    });
    return { sent: false, reason: "SMTP_NOT_CONFIGURED" };
  }

  const baseUrl = (process.env.AUTH_URL || "http://localhost:3000").replace(/\/+$/, "");
  const ticketUrl = `${baseUrl}/support?ticket=${encodeURIComponent(params.ticketId)}`;
  const brand = params.brandName || "Khmer Tech SMM";
  const from = process.env.SMTP_FROM?.trim() || `${brand} <${process.env.SMTP_USER}>`;
  const port = Number.parseInt(process.env.SMTP_PORT || "587", 10) || 587;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background:#f8fafc; padding:24px;">
      <div style="max-width:520px; margin:0 auto; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:28px; color:#1e293b; font-size:15px; line-height:1.6;">
        <p style="margin:0 0 16px;">Hello,</p>
        <p style="margin:0 0 8px;">You have received a new message in the ticket.</p>
        <p style="margin:0 0 18px;">Click the button below to view it:</p>
        <p style="margin:0 0 24px;">
          <a href="${ticketUrl}" style="display:inline-block; background:#2563eb; color:#ffffff; text-decoration:none; font-weight:600; padding:10px 20px; border-radius:6px;">
            View message
          </a>
        </p>
        <p style="margin:0 0 4px;">Best regards,</p>
        <p style="margin:0 0 24px; color:#2563eb; font-weight:600;">${brand} team</p>
        <p style="margin:0; font-size:12px; color:#64748b; border-top:1px solid #f1f5f9; padding-top:14px;">
          If you have an issue with the button, follow the link or paste it to your browser:<br />
          <a href="${ticketUrl}" style="color:#2563eb; word-break:break-all;">${ticketUrl}</a>
        </p>
      </div>
    </div>
  `;

  const text = [
    "Hello,",
    "",
    "You have received a new message in the ticket.",
    "Click the link below to view it:",
    ticketUrl,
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
      subject: params.subject || "New message",
      text,
      html,
    });

    safeLog("info", "ticket_email_sent", {
      to: params.to,
      ticketNumber: params.ticketNumber,
    });
    return { sent: true };
  } catch (err) {
    safeLog("warn", "ticket_email_failed", {
      to: params.to,
      ticketNumber: params.ticketNumber,
      error: sanitizeMessage(err),
    });
    return { sent: false, reason: sanitizeMessage(err) };
  }
}
