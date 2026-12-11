import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { recordAdminAction } from "@/lib/audit";
import { sendTicketNotificationEmail } from "@/lib/mailer";

const replySchema = z.object({
  message: z.string().trim().min(1, "Reply cannot be empty").max(3000),
});

const patchSchema = z.object({
  status: z.enum(["OPEN", "ANSWERED", "CLOSED"]),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
    include: { user: { select: { email: true } } },
  });
  if (!ticket) {
    return NextResponse.json({ error: "Ticket not found." }, { status: 404 });
  }
  if (ticket.userId !== user.id && user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = replySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please enter a reply message." }, { status: 400 });
  }

  const nextStatus = user.role === "ADMIN" ? "ANSWERED" : "OPEN";

  const [msg] = await prisma.$transaction([
    prisma.supportMessage.create({
      data: {
        ticketId: id,
        senderId: user.id,
        senderRole: user.role,
        body: parsed.data.message,
      },
      include: { sender: { select: { name: true } } },
    }),
    prisma.supportTicket.update({
      where: { id },
      data: { status: nextStatus },
    }),
  ]);

  if (user.role === "ADMIN") {
    await recordAdminAction({
      adminId: user.id,
      action: "REPLY_SUPPORT_TICKET",
      entityType: "SupportTicket",
      entityId: id,
      details: { ticketNumber: ticket.ticketNumber },
    });

    const settings = await prisma.storeSettings.findUnique({ where: { id: "default" } });
    await sendTicketNotificationEmail({
      to: ticket.user.email,
      brandName: settings?.brandName || "Khmer Tech SMM",
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      subject: "New message",
    });
  }

  return NextResponse.json(
    {
      message: {
        id: msg.id,
        senderName: msg.sender.name,
        senderRole: msg.senderRole,
        body: msg.body,
        createdAt: msg.createdAt.toISOString(),
      },
      status: nextStatus,
    },
    { status: 201 }
  );
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
    include: { user: { select: { email: true } } },
  });
  if (!ticket) {
    return NextResponse.json({ error: "Ticket not found." }, { status: 404 });
  }
  if (ticket.userId !== user.id && user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid status." }, { status: 400 });
  }

  const updated = await prisma.supportTicket.update({
    where: { id },
    data: { status: parsed.data.status },
  });

  if (user.role === "ADMIN") {
    await recordAdminAction({
      adminId: user.id,
      action: "UPDATE_SUPPORT_TICKET_STATUS",
      entityType: "SupportTicket",
      entityId: id,
      details: { ticketNumber: ticket.ticketNumber, status: updated.status },
    });
  }

  return NextResponse.json({ ok: true, status: updated.status });
}
