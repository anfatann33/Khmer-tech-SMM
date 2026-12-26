import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { submitOrderToProvider } from "@/lib/fulfillment";
import { recordAdminAction } from "@/lib/audit";

const reconcileSchema = z.object({
  action: z.enum(["ATTACH_PROVIDER_ID", "RELEASE_FOR_RETRY", "MARK_REFUNDED"]),
  providerOrderId: z.string().trim().min(1).max(60).optional(),
  note: z.string().trim().max(400).optional(),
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

  const parsed = reconcileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid reconcile request." }, { status: 400 });
  }

  const order = await prisma.order.findUnique({ where: { id } });
  if (!order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  if (parsed.data.action === "ATTACH_PROVIDER_ID") {
    if (!parsed.data.providerOrderId) {
      return NextResponse.json(
        { error: "Please provide the supplier order ID found on the supplier panel." },
        { status: 400 }
      );
    }

    const updated = await prisma.order.update({
      where: { id },
      data: {
        providerOrderId: parsed.data.providerOrderId,
        fulfillmentStatus: "PENDING",
        needsAdminReview: false,
        reviewReason: null,
        lastError: null,
      },
    });

    await recordAdminAction({
      adminId: user.id,
      action: "RECONCILE_ATTACH_ID",
      entityType: "Order",
      entityId: id,
      details: {
        orderNumber: order.orderNumber,
        providerOrderId: parsed.data.providerOrderId,
        note: parsed.data.note,
      },
    });

    return NextResponse.json({ ok: true, order: updated });
  }

  if (parsed.data.action === "MARK_REFUNDED") {
    const updated = await prisma.order.update({
      where: { id },
      data: {
        paymentStatus: "REFUNDED",
        fulfillmentStatus: "CANCELED",
        needsAdminReview: false,
        reviewReason: parsed.data.note || "Marked refunded by admin during reconciliation.",
      },
    });

    await recordAdminAction({
      adminId: user.id,
      action: "RECONCILE_REFUND",
      entityType: "Order",
      entityId: id,
      details: { orderNumber: order.orderNumber, note: parsed.data.note },
    });

    return NextResponse.json({ ok: true, order: updated });
  }

  // RELEASE_FOR_RETRY: Admin confirmed no duplicate exists on supplier; release lock and resubmit
  if (order.providerOrderId) {
    return NextResponse.json(
      { error: "Cannot retry an order that already has a supplier order ID." },
      { status: 409 }
    );
  }

  await prisma.order.update({
    where: { id },
    data: {
      submissionClaimId: null,
      needsAdminReview: false,
      reviewReason: null,
      fulfillmentStatus: "READY_TO_SUBMIT",
      lastError: null,
    },
  });

  const result = await submitOrderToProvider(id);

  await recordAdminAction({
    adminId: user.id,
    action: "RECONCILE_RETRY_SUBMIT",
    entityType: "Order",
    entityId: id,
    details: {
      orderNumber: order.orderNumber,
      ok: result.ok,
      providerOrderId: result.providerOrderId ?? null,
      error: result.error ?? null,
    },
  });

  return NextResponse.json({ ok: result.ok, result, order: result.order });
}
