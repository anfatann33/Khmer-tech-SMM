import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { submitOrderToProvider } from "@/lib/fulfillment";
import { recordAdminAction } from "@/lib/audit";

const paymentDecisionSchema = z.object({
  decision: z.enum(["CONFIRM", "REJECT"]),
  notes: z.string().trim().max(400).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = paymentDecisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payment decision." }, { status: 400 });
  }

  const existing = await prisma.order.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  if (existing.paymentStatus !== "PENDING_REVIEW") {
    return NextResponse.json(
      { error: `Order payment is already ${existing.paymentStatus}.` },
      { status: 409 }
    );
  }

  if (parsed.data.decision === "REJECT") {
    const rejected = await prisma.order.update({
      where: { id },
      data: {
        paymentStatus: "REJECTED",
        fulfillmentStatus: "CANCELED",
        paymentReviewedAt: new Date(),
        paymentReviewedById: user.id,
        paymentNotes: parsed.data.notes || existing.paymentNotes,
      },
    });

    await recordAdminAction({
      adminId: user.id,
      action: "REJECT_PAYMENT",
      entityType: "Order",
      entityId: id,
      details: { orderNumber: rejected.orderNumber, notes: parsed.data.notes },
    });

    return NextResponse.json({ ok: true, order: rejected });
  }

  // CONFIRM payment first (separate status), then release for provider fulfillment
  await prisma.order.update({
    where: { id },
    data: {
      paymentStatus: "CONFIRMED",
      fulfillmentStatus: "READY_TO_SUBMIT",
      paymentReviewedAt: new Date(),
      paymentReviewedById: user.id,
      paymentNotes: parsed.data.notes || existing.paymentNotes,
    },
  });

  await recordAdminAction({
    adminId: user.id,
    action: "CONFIRM_PAYMENT",
    entityType: "Order",
    entityId: id,
    details: { orderNumber: existing.orderNumber },
  });

  const fulfillment = await submitOrderToProvider(id);

  await recordAdminAction({
    adminId: user.id,
    action: "SUBMIT_ORDER",
    entityType: "Order",
    entityId: id,
    details: {
      orderNumber: existing.orderNumber,
      ok: fulfillment.ok,
      providerOrderId: fulfillment.providerOrderId ?? null,
      needsReview: fulfillment.needsReview ?? false,
      error: fulfillment.error ?? null,
    },
  });

  return NextResponse.json({
    ok: fulfillment.ok,
    fulfillment,
    order: fulfillment.order,
  });
}
