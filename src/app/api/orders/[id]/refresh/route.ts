import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { sanitizeMessage } from "@/lib/env";
import { refreshSingleOrderStatus } from "@/lib/fulfillment";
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
  const rl = checkRateLimit(`refresh:${user.id}:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many refresh requests. Please wait before refreshing again." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { id } = await context.params;
  const order = await prisma.order.findUnique({ where: { id } });
  if (!order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  // Strict ownership check
  if (order.userId !== user.id && user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!order.providerOrderId) {
    return NextResponse.json({
      order: serializeCustomerOrder(order),
      message: "Order has not been submitted to the supplier yet.",
    });
  }

  try {
    const result = await refreshSingleOrderStatus(order.id);
    return NextResponse.json({
      order: serializeCustomerOrder(result.order),
      ...(result.notice ? { message: result.notice } : {}),
    });
  } catch (err) {
    return NextResponse.json(
      { error: sanitizeMessage(err) },
      { status: 502 }
    );
  }
}
