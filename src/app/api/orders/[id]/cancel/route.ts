import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { sanitizeMessage } from "@/lib/env";
import { isOrderEligibleForCancel, requestOrderCancel } from "@/lib/fulfillment";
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
  const rl = checkRateLimit(`cancel:${user.id}:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many cancel requests. Please try again later." },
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

  if (!isOrderEligibleForCancel(order)) {
    return NextResponse.json(
      { error: "This order is not eligible for cancellation." },
      { status: 400 }
    );
  }

  try {
    const updated = await requestOrderCancel(order.id);
    if (user.role === "ADMIN") {
      await recordAdminAction({
        adminId: user.id,
        action: "REQUEST_CANCEL",
        entityType: "Order",
        entityId: order.id,
        details: { orderNumber: order.orderNumber },
      });
    }
    return NextResponse.json({ order: serializeCustomerOrder(updated) });
  } catch (err) {
    return NextResponse.json({ error: sanitizeMessage(err) }, { status: 502 });
  }
}
