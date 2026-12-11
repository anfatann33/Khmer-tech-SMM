import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCheck, RotateCcw, ExternalLink } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { getServerI18n } from "@/lib/i18n/server";
import { serializeCustomerOrder } from "@/lib/serializers";
import { formatMoney } from "@/lib/pricing";
import { formatPhnomPenhDateTime } from "@/lib/datetime";
import { FulfillmentStatusBadge } from "@/components/StatusBadges";

export const dynamic = "force-dynamic";

export default async function RecentlyCompletedPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login?callbackUrl=/recently-completed");
  }

  const [{ locale }, completedOrders] = await Promise.all([
    getServerI18n(),
    prisma.order.findMany({
      where: {
        userId: user.id,
        fulfillmentStatus: "COMPLETED",
      },
      orderBy: { updatedAt: "desc" },
      take: 50,
    }),
  ]);

  const rows = completedOrders.map(serializeCustomerOrder);

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 flex items-center gap-2.5">
          <CheckCheck className="w-7 h-7 text-emerald-600" />
          {locale === "km" ? "ការបញ្ជាទិញដែលទើបបញ្ចប់ថ្មីៗ" : "Recently Completed"}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {locale === "km"
            ? "ការបញ្ជាទិញដែលបានបញ្ចប់របស់អ្នក រួមជាមួយការបញ្ជាទិញម្ដងទៀតយ៉ាងលឿន។"
            : "Your completed orders with quick reorder and refill access."}
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
          <p className="text-sm text-slate-500">No completed orders yet.</p>
          <Link
            href="/new-order"
            className="inline-flex px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-bold hover:bg-teal-800"
          >
            Place Your First Order
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((order) => (
            <div
              key={order.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-teal-800">
                    {order.orderNumber}
                  </span>
                  <FulfillmentStatusBadge status={order.fulfillmentStatus} />
                </div>
                <div className="font-semibold text-slate-900 truncate">
                  {order.serviceName}
                </div>
                <div className="text-xs text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
                  <span>
                    Qty: <strong>{order.quantity.toLocaleString()}</strong>
                  </span>
                  <span>
                    Total: <strong>{formatMoney(order.retailTotal, order.currency)}</strong>
                  </span>
                  <span>Completed: {formatPhnomPenhDateTime(order.updatedAt, locale)}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link
                  href={`/checkout/${order.serviceId}`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Order Again
                </Link>
                <Link
                  href={`/orders/${order.id}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800"
                >
                  Details
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
