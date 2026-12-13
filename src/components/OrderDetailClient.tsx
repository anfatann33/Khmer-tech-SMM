"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, RefreshCw, RotateCcw, XOctagon, AlertCircle } from "lucide-react";
import type { CustomerOrderDTO } from "@/lib/serializers";
import type { Dictionary, Locale } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/pricing";
import { formatPhnomPenhDateTime } from "@/lib/datetime";
import { FulfillmentStatusBadge, PaymentStatusBadge } from "./StatusBadges";

interface OrderDetailClientProps {
  initialOrder: CustomerOrderDTO;
  locale: Locale;
  t: Dictionary;
}

export function OrderDetailClient({
  initialOrder,
  locale,
  t,
}: OrderDetailClientProps) {
  const [order, setOrder] = useState<CustomerOrderDTO>(initialOrder);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "info" | "error"; text: string } | null>(null);

  async function callAction(endpoint: string, label: string) {
    setBusy(label);
    setNotice(null);
    try {
      const res = await fetch(endpoint, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: data.error || "Action failed." });
        return;
      }
      if (data.order) {
        setOrder(data.order);
      }
      setNotice({
        type: "info",
        text: data.message || "Order status updated.",
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <Link
        href="/orders"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:text-teal-900"
      >
        <ArrowLeft className="w-4 h-4" />
        {t.orders.title}
      </Link>

      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-7 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <div className="font-mono text-sm font-bold text-teal-700">
              {order.orderNumber}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1 flex flex-wrap items-center gap-2">
              {order.serviceNumber !== null && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-mono font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  #{order.serviceNumber}
                </span>
              )}
              <span>{order.serviceName}</span>
            </h1>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <PaymentStatusBadge status={order.paymentStatus} />
              <FulfillmentStatusBadge status={order.fulfillmentStatus} />
              {order.refillStatus && (
                <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                  {t.orders.refillStatus}: {order.refillStatus}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => callAction(`/api/orders/${order.id}/refresh`, "refresh")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy === "refresh" ? "animate-spin" : ""}`} />
              {busy === "refresh" ? t.orders.refreshing : t.orders.refreshStatus}
            </button>

            {order.canRefill && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => callAction(`/api/orders/${order.id}/refill`, "refill")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t.orders.requestRefill}
              </button>
            )}

            {order.canCancel && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => callAction(`/api/orders/${order.id}/cancel`, "cancel")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                <XOctagon className="w-3.5 h-3.5" />
                {t.orders.requestCancel}
              </button>
            )}
          </div>
        </div>

        {notice && (
          <div
            className={`rounded-xl p-3.5 text-sm flex items-start gap-2 border ${
              notice.type === "error"
                ? "bg-rose-50 border-rose-200 text-rose-800"
                : "bg-sky-50 border-sky-200 text-sky-900"
            }`}
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{notice.text}</span>
          </div>
        )}

        {order.cancelStatus === "PENDING" && (
          <div className="rounded-xl bg-orange-50 border border-orange-200 p-3.5 text-sm text-orange-900">
            {t.orders.cancelPendingNote}
          </div>
        )}

        {/* Progress shown ONLY when provider returns usable counts */}
        {order.progressPercent !== null && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>{t.orders.progress}</span>
              <span>
                {order.deliveredCount?.toLocaleString()} / {order.quantity.toLocaleString()} (
                {order.progressPercent}%)
              </span>
            </div>
            <div className="h-2.5 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-teal-600 rounded-full transition-all"
                style={{ width: `${order.progressPercent}%` }}
              />
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-slate-500 pt-1">
              {order.startCount !== null && (
                <span>
                  {t.orders.startCount}: <strong>{order.startCount.toLocaleString()}</strong>
                </span>
              )}
              {order.remains !== null && (
                <span>
                  {t.orders.remains}: <strong>{order.remains.toLocaleString()}</strong>
                </span>
              )}
            </div>
          </div>
        )}

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm pt-2 border-t border-slate-100">
          <div>
            <dt className="text-xs font-semibold text-slate-500">{t.orders.link}</dt>
            <dd className="mt-1 font-medium text-slate-900 break-all">
              {/^https?:\/\//i.test(order.targetLink.trim()) ? (
                <a
                  href={order.targetLink.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-indigo-600 hover:text-indigo-800 hover:underline"
                >
                  {order.targetLink}
                </a>
              ) : (
                order.targetLink
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-500">{t.orders.amount}</dt>
            <dd className="mt-1 font-bold text-slate-900">
              {formatMoney(order.retailTotal, order.currency)} ({order.quantity.toLocaleString()}{" "}
              {order.pricingUnit === "PER_PACKAGE" ? "pkg" : "units"})
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-500">{t.orders.paymentRef}</dt>
            <dd className="mt-1 font-mono text-xs font-semibold text-slate-800">
              {order.paymentMethod} · {order.paymentReference}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-500">{t.orders.createdAt}</dt>
            <dd className="mt-1 text-slate-800">
              {formatPhnomPenhDateTime(order.createdAt, locale)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-500">{t.orders.lastSynced}</dt>
            <dd className="mt-1 text-slate-800">
              {formatPhnomPenhDateTime(order.lastStatusSyncAt, locale)}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
