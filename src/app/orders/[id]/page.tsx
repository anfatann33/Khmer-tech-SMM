import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { getServerI18n } from "@/lib/i18n/server";
import { serializeCustomerOrder } from "@/lib/serializers";
import { refreshSingleOrderStatus } from "@/lib/fulfillment";
import { OrderDetailClient } from "@/components/OrderDetailClient";

export const dynamic = "force-dynamic";

export default async function OrderDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  const { id } = await props.params;
  const [{ locale, t }, initialOrder] = await Promise.all([
    getServerI18n(),
    prisma.order.findUnique({
      where: { id },
      include: { service: { select: { providerServiceId: true } } },
    }),
  ]);

  if (!initialOrder) {
    notFound();
  }

  // Strict ownership check on customer order page
  if (initialOrder.userId !== user.id && user.role !== "ADMIN") {
    notFound();
  }

  let order = initialOrder;
  const isActive = ["PENDING", "IN_PROGRESS", "PROCESSING", "CANCEL_PENDING"].includes(
    order.fulfillmentStatus
  );
  const stale =
    !order.lastStatusSyncAt || Date.now() - order.lastStatusSyncAt.getTime() > 30_000;

  if (isActive && order.providerOrderId && stale) {
    try {
      const refreshed = await refreshSingleOrderStatus(order.id);
      order = { ...refreshed.order, service: initialOrder.service };
    } catch {
      // Keep last saved status if provider is temporarily unreachable
    }
  }

  return (
    <OrderDetailClient
      initialOrder={serializeCustomerOrder(order)}
      locale={locale}
      t={t}
    />
  );
}
