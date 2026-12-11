import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { sanitizeMessage } from "@/lib/env";
import { refreshBatchOrderStatuses } from "@/lib/fulfillment";
import { recordAdminAction } from "@/lib/audit";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`batch-refresh:${user.id}:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many batch refresh requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const activeOrders = await prisma.order.findMany({
    where: {
      providerOrderId: { not: null },
      fulfillmentStatus: {
        in: ["PENDING", "IN_PROGRESS", "PROCESSING", "CANCEL_PENDING"],
      },
    },
    select: { id: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  if (activeOrders.length === 0) {
    return NextResponse.json({
      ok: true,
      result: { checked: 0, updated: 0, errors: [] },
    });
  }

  try {
    const result = await refreshBatchOrderStatuses(activeOrders.map((o) => o.id));
    await recordAdminAction({
      adminId: user.id,
      action: "BATCH_REFRESH_ORDERS",
      entityType: "Order",
      details: {
        checked: result.checked,
        updated: result.updated,
        errorCount: result.errors.length,
      },
    });
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: sanitizeMessage(err) },
      { status: 502 }
    );
  }
}
