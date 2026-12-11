import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { isOrderEligibleForCancel, isOrderEligibleForRefill } from "@/lib/fulfillment";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const filter = searchParams.get("filter") || "all";

  const where =
    filter === "review"
      ? { OR: [{ needsAdminReview: true }, { fulfillmentStatus: "FAILED" as const }, { fulfillmentStatus: "NEEDS_REVIEW" as const }] }
      : filter === "pending_payment"
        ? { paymentStatus: "PENDING_REVIEW" as const }
        : {};

  const orders = await prisma.order.findMany({
    where,
    include: {
      user: { select: { id: true, name: true, email: true } },
      service: { select: { providerServiceId: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 150,
  });

  return NextResponse.json({
    orders: orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      customerName: o.user.name,
      customerEmail: o.user.email,
      providerServiceId: o.service.providerServiceId,
      serviceName: o.serviceNameSnapshot,
      serviceType: o.serviceTypeSnapshot,
      pricingUnit: o.pricingUnitSnapshot,
      quantity: o.quantity,
      targetLink: o.targetLink,
      commentsText: o.commentsText,
      retailTotal: o.retailTotal.toString(),
      estimatedWholesaleTotal: o.estimatedWholesaleTotal.toString(),
      providerCharge: o.providerCharge?.toString() ?? null,
      currency: o.currency,
      paymentStatus: o.paymentStatus,
      paymentMethod: o.paymentMethod,
      paymentReference: o.paymentReference,
      paymentNotes: o.paymentNotes,
      fulfillmentStatus: o.fulfillmentStatus,
      provider: o.provider,
      providerMode: o.providerMode,
      providerOrderId: o.providerOrderId,
      providerStatusRaw: o.providerStatusRaw,
      startCount: o.startCount,
      remains: o.remains,
      needsAdminReview: o.needsAdminReview,
      reviewReason: o.reviewReason,
      lastError: o.lastError,
      canRefill: isOrderEligibleForRefill(o),
      canCancel: isOrderEligibleForCancel(o),
      refillStatus: o.refillStatus,
      cancelStatus: o.cancelStatus,
      lastStatusSyncAt: o.lastStatusSyncAt?.toISOString() ?? null,
      createdAt: o.createdAt.toISOString(),
    })),
  });
}
