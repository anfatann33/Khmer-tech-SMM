import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { sanitizeMessage } from "@/lib/env";
import {
  isOrderEligibleForCancel,
  isOrderEligibleForRefill,
  requestOrderCancel,
  requestOrderRefill,
} from "@/lib/fulfillment";
import { sendTicketNotificationEmail } from "@/lib/mailer";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { serializeCustomerOrder } from "@/lib/serializers";

const reportSchema = z.object({
  reportType: z.enum(["CANCEL", "SPEED_UP", "REFILL"]),
  note: z.string().trim().max(500).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`report:${user.id}:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many report requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { id } = await context.params;
  const order = await prisma.order.findUnique({
    where: { id },
    include: { user: { select: { id: true, email: true, name: true } } },
  });
  if (!order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }
  if (order.userId !== user.id && user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = reportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid report type." }, { status: 400 });
  }

  const { reportType, note } = parsed.data;
  let updatedOrder = order;
  let providerSynced = false;
  let providerErrNote = "";

  // Sync directly with supplier API (SMMGen) when supported & eligible
  if (reportType === "CANCEL" && isOrderEligibleForCancel(order)) {
    try {
      const cancelled = await requestOrderCancel(order.id);
      updatedOrder = { ...order, ...cancelled };
      providerSynced = true;
    } catch (err) {
      providerErrNote = sanitizeMessage(err);
    }
  } else if (reportType === "REFILL" && isOrderEligibleForRefill(order)) {
    try {
      const refilled = await requestOrderRefill(order.id);
      updatedOrder = { ...order, ...refilled };
      providerSynced = true;
    } catch (err) {
      providerErrNote = sanitizeMessage(err);
    }
  }

  const [settings, adminUser] = await Promise.all([
    prisma.storeSettings.findUnique({ where: { id: "default" } }),
    prisma.user.findFirst({ where: { role: "ADMIN" }, select: { id: true } }),
  ]);

  const subjectMap = {
    SPEED_UP: "Orders - Speed up",
    CANCEL: "Orders - Cancel",
    REFILL: "Orders - Refill",
  } as const;

  const shortActionMap = {
    SPEED_UP: "Speed up",
    CANCEL: "Cancel",
    REFILL: "Refill",
  } as const;

  const customerBody = note
    ? `${order.orderNumber} ${shortActionMap[reportType]}\n${note}`
    : `${order.orderNumber} ${shortActionMap[reportType]}`;

  const autoReplyBody =
    reportType === "SPEED_UP"
      ? `✅ Confirmed Orders:\nOrder ${order.orderNumber}: speed up request has been received. We will prioritize this order and aim to complete it as quickly as possible.\n\nThank you for your patience!`
      : reportType === "CANCEL"
        ? `✅ Confirmed Orders:\nOrder ${order.orderNumber}: cancellation request has been received.${
            providerSynced
              ? " We have submitted your cancellation to our fulfillment system and will update the status once confirmed."
              : providerErrNote
                ? ` Note: ${providerErrNote}`
                : " Our support team is reviewing your request."
          }\n\nThank you for your patience!`
        : `✅ Confirmed Orders:\nOrder ${order.orderNumber}: refill request has been received.${
            providerSynced
              ? " Your refill has been queued directly with our fulfillment system."
              : providerErrNote
                ? ` Note: ${providerErrNote}`
                : " Our support team is reviewing your refill request."
          }\n\nThank you for your patience!`;

  const ticketNumber = `${Math.floor(100000 + crypto.randomInt(899999))}`;
  const supportSenderId = adminUser?.id ?? user.id;

  const ticket = await prisma.supportTicket.create({
    data: {
      ticketNumber,
      userId: order.userId,
      orderNumber: order.orderNumber,
      category: reportType === "REFILL" ? "Refill" : "Order",
      subject: subjectMap[reportType],
      status: "ANSWERED",
      messages: {
        create: [
          {
            senderId: user.id,
            senderRole: "CUSTOMER",
            body: customerBody,
          },
          {
            senderId: supportSenderId,
            senderRole: "ADMIN",
            body: autoReplyBody,
          },
        ],
      },
    },
  });

  // Send "New message" email notification (non-blocking if SMTP configured)
  const emailRes = await sendTicketNotificationEmail({
    to: order.user.email,
    brandName: settings?.brandName || "Khmer Tech SMM",
    ticketId: ticket.id,
    ticketNumber: ticket.ticketNumber,
    subject: "New message",
  });

  return NextResponse.json(
    {
      ok: true,
      providerSynced,
      emailSent: emailRes.sent,
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      order: serializeCustomerOrder(updatedOrder),
      message: `${subjectMap[reportType]} confirmed! Ticket #${ticket.ticketNumber} is ready in your Support Box.`,
    },
    { status: 201 }
  );
}
