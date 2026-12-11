import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { sanitizeMessage } from "@/lib/env";
import { isOrderEligibleForRefill, requestOrderRefill } from "@/lib/fulfillment";
import { recordAdminAction } from "@/lib/audit";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { serializeCustomerOrder } from "@/lib/serializers";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`refill:${user.id}:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many refill requests. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { id } = await context.params;
  const order = await prisma.order.findUnique({ where: { id } });
  if (!order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  if (order.userId !== user.id && user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!isOrderEligibleForRefill(order)) {
    return NextResponse.json(
      { error: "This order is not eligible for refill." },
      { status: 400 }
    );
  }

  try {
    const updated = await requestOrderRefill(order.id);
    if (user.role === "ADMIN") {
      await recordAdminAction({
        adminId: user.id,
        action: "REQUEST_REFILL",
        entityType: "Order",
        entityId: order.id,
        details: { orderNumber: order.orderNumber, refillId: updated.providerRefillId },
      });
    }
    return NextResponse.json({ order: serializeCustomerOrder(updated) });
  } catch (err) {
    return NextResponse.json({ error: sanitizeMessage(err) }, { status: 502 });
  }
}
