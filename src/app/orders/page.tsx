import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { getServerI18n } from "@/lib/i18n/server";
import { serializeCustomerOrder } from "@/lib/serializers";
import { refreshBatchOrderStatuses } from "@/lib/fulfillment";
import { OrdersListClient } from "@/components/OrdersListClient";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login?callbackUrl=/orders");
  }

  const [{ locale, t }, initialOrders] = await Promise.all([
    getServerI18n(),
    prisma.order.findMany({
      where: { userId: user.id },
      include: { service: { select: { providerServiceId: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  ]);

  // Auto-refresh stale active orders (older than 30s) in one batch so start_count,
  // remains, and status match SMMGen automatically without manual clicking
  const staleActiveIds = initialOrders
    .filter(
      (o) =>
        o.providerOrderId &&
        ["PENDING", "IN_PROGRESS", "PROCESSING", "CANCEL_PENDING"].includes(
          o.fulfillmentStatus
        ) &&
        (!o.lastStatusSyncAt || Date.now() - o.lastStatusSyncAt.getTime() > 30_000)
    )
    .map((o) => o.id);

  let orders = initialOrders;
  if (staleActiveIds.length > 0) {
    try {
      await refreshBatchOrderStatuses(staleActiveIds);
      orders = await prisma.order.findMany({
        where: { userId: user.id },
        include: { service: { select: { providerServiceId: true } } },
        orderBy: { createdAt: "desc" },
        take: 100,
      });
    } catch {
      // Keep last saved statuses if provider is temporarily unreachable
    }
  }

  return (
    <OrdersListClient
      initialOrders={orders.map(serializeCustomerOrder)}
      locale={locale}
      t={t}
    />
  );
}
