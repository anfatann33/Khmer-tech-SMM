"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  RefreshCw,
  ShoppingBag,
  Search,
  Flag,
  RotateCcw,
  XCircle,
  Zap,
  Send,
  Info,
  ListFilter,
  Clock,
  Hourglass,
  CheckCircle2,
  PieChart,
  Loader2,
  Ban,
} from "lucide-react";
import type { CustomerOrderDTO } from "@/lib/serializers";
import type { Dictionary, Locale } from "@/lib/i18n/dictionaries";
import { formatMoney } from "@/lib/pricing";
import { formatPhnomPenhDateTime } from "@/lib/datetime";
import { FulfillmentStatusBadge, PaymentStatusBadge } from "./StatusBadges";
import { PlatformIcon, inferPlatformFromName } from "./PlatformIcon";

interface OrdersListClientProps {
  initialOrders: CustomerOrderDTO[];
  locale: Locale;
  t: Dictionary;
}

const STATUS_FILTERS = [
  { key: "ALL", label: "All", icon: ListFilter, activeCls: "bg-gradient-to-r from-indigo-600 to-violet-600 text-white" },
  { key: "PENDING", label: "Pending", icon: Clock, activeCls: "bg-amber-500 text-white" },
  { key: "IN_PROGRESS", label: "In progress", icon: Hourglass, activeCls: "bg-indigo-600 text-white" },
  { key: "COMPLETED", label: "Completed", icon: CheckCircle2, activeCls: "bg-emerald-600 text-white" },
  { key: "PARTIAL", label: "Partial", icon: PieChart, activeCls: "bg-orange-500 text-white" },
  { key: "PROCESSING", label: "Processing", icon: Loader2, activeCls: "bg-blue-600 text-white" },
  { key: "CANCELED", label: "Canceled", icon: Ban, activeCls: "bg-rose-600 text-white" },
] as const;

export function OrdersListClient({
  initialOrders,
  locale,
  t,
}: OrdersListClientProps) {
  const [orders, setOrders] = useState<CustomerOrderDTO[]>(initialOrders);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  // Report modal state
  const [reportOrder, setReportOrder] = useState<CustomerOrderDTO | null>(null);
  const [reportType, setReportType] = useState<"CANCEL" | "SPEED_UP" | "REFILL">("SPEED_UP");
  const [submittingReport, setSubmittingReport] = useState(false);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== "ALL") {
        if (statusFilter === "CANCELED") {
          if (o.fulfillmentStatus !== "CANCELED" && o.fulfillmentStatus !== "CANCEL_PENDING") {
            return false;
          }
        } else if (o.fulfillmentStatus !== statusFilter) {
          return false;
        }
      }
      if (!q) return true;
      const qId = q.replace(/^#+/, "");
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        (o.serviceNumber !== null &&
          ((qId.length > 0 && String(o.serviceNumber).includes(qId)) ||
            `#${o.serviceNumber}`.includes(q))) ||
        o.serviceName.toLowerCase().includes(q) ||
        o.targetLink.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, search]);

  async function refreshOrder(id: string) {
    setBusyId(`ref:${id}`);
    setToast(null);
    try {
      const res = await fetch(`/api/orders/${id}/refresh`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "error", text: data.error || "Could not refresh status." });
        return;
      }
      if (data.order) {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === id
              ? { ...data.order, serviceNumber: data.order.serviceNumber ?? o.serviceNumber }
              : o
          )
        );
      }
      if (data.message) {
        setToast({ type: "ok", text: data.message });
      }
    } finally {
      setBusyId(null);
    }
  }

  async function directCancel(order: CustomerOrderDTO) {
    setBusyId(`can:${order.id}`);
    setToast(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/cancel`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "error", text: data.error || "Could not cancel order." });
        return;
      }
      if (data.order) {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === order.id
              ? { ...data.order, serviceNumber: data.order.serviceNumber ?? o.serviceNumber }
              : o
          )
        );
      }
      setToast({
        type: "ok",
        text: `Cancellation requested for ${order.orderNumber} (synced with supplier, pending confirmation).`,
      });
    } finally {
      setBusyId(null);
    }
  }

  async function directRefill(order: CustomerOrderDTO) {
    setBusyId(`refill:${order.id}`);
    setToast(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/refill`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "error", text: data.error || "Could not request refill." });
        return;
      }
      if (data.order) {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === order.id
              ? { ...data.order, serviceNumber: data.order.serviceNumber ?? o.serviceNumber }
              : o
          )
        );
      }
      setToast({
        type: "ok",
        text: `Refill requested for ${order.orderNumber} (synced with supplier).`,
      });
    } finally {
      setBusyId(null);
    }
  }

  function openReportModal(order: CustomerOrderDTO) {
    setReportOrder(order);
    if (order.canRefill) {
      setReportType("REFILL");
    } else if (order.canCancel) {
      setReportType("CANCEL");
    } else {
      setReportType("SPEED_UP");
    }
  }

  async function sendReport() {
    if (!reportOrder || submittingReport) return;
    setSubmittingReport(true);
    setToast(null);
    try {
      const res = await fetch(`/api/orders/${reportOrder.id}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportType }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "error", text: data.error || "Failed to send report." });
        return;
      }
      if (data.order) {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === reportOrder.id
              ? { ...data.order, serviceNumber: data.order.serviceNumber ?? o.serviceNumber }
              : o
          )
        );
      }
      setToast({ type: "ok", text: data.message });
      setReportOrder(null);
    } finally {
      setSubmittingReport(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            {t.orders.title}
          </h1>
          <p className="text-sm text-slate-600 mt-1">{t.orders.subtitle}</p>
        </div>
        <Link
          href="/new-order"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-sm font-bold shadow-sm shrink-0"
        >
          <Zap className="w-4 h-4" />
          New Order
        </Link>
      </div>

      {/* Search Bar */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by order number, service name, or link..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm shadow-xs focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Colorful Status Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((f) => {
          const Icon = f.icon;
          const active = statusFilter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatusFilter(f.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition shadow-xs cursor-pointer ${
                active
                  ? f.activeCls
                  : "bg-slate-800 text-slate-200 hover:bg-slate-700"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {f.label}
            </button>
          );
        })}
      </div>

      {toast && (
        <div
          className={`rounded-xl px-4 py-3 text-sm border font-medium ${
            toast.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : "bg-emerald-50 border-emerald-200 text-emerald-900"
          }`}
        >
          {toast.text}
        </div>
      )}

      {filteredOrders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-4">
          <ShoppingBag className="w-10 h-10 text-indigo-300 mx-auto" />
          <p className="text-slate-600 text-sm">{t.orders.empty}</p>
          <Link
            href="/new-order"
            className="inline-flex px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-sm font-bold"
          >
            {t.orders.startOrdering}
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((order) => {
            const platform = inferPlatformFromName(order.serviceName);
            const isComplete = order.fulfillmentStatus === "COMPLETED";

            return (
              <div
                key={order.id}
                className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-xs hover:border-indigo-300 hover:shadow-md transition flex flex-col xl:flex-row xl:items-center justify-between gap-4"
              >
                {/* Left: Platform icon + Order info */}
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <PlatformIcon platform={platform} size="md" />
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/orders/${order.id}`}
                        className="font-mono text-sm font-extrabold text-indigo-700 hover:underline"
                      >
                        {order.orderNumber}
                      </Link>
                      <FulfillmentStatusBadge status={order.fulfillmentStatus} />
                      <PaymentStatusBadge status={order.paymentStatus} />
                    </div>

                    <Link
                      href={`/orders/${order.id}`}
                      className="flex flex-wrap items-center gap-1.5 font-bold text-slate-900 text-sm sm:text-base leading-snug hover:text-indigo-700"
                    >
                      {order.serviceNumber !== null && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-mono font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          #{order.serviceNumber}
                        </span>
                      )}
                      <span>{order.serviceName}</span>
                    </Link>

                    {/^https?:\/\//i.test(order.targetLink.trim()) ? (
                      <a
                        href={order.targetLink.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block text-xs text-indigo-600 hover:text-indigo-800 hover:underline truncate max-w-xl"
                      >
                        {order.targetLink}
                      </a>
                    ) : (
                      <div className="text-xs text-indigo-600/80 truncate max-w-xl">
                        {order.targetLink}
                      </div>
                    )}

                    <div className="text-xs text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
                      <span>
                        Charge:{" "}
                        <strong className="text-slate-900">
                          {formatMoney(order.retailTotal, order.currency)}
                        </strong>
                      </span>
                      <span>
                        Qty: <strong className="text-slate-900">{order.quantity.toLocaleString()}</strong>
                      </span>
                      <span>{formatPhnomPenhDateTime(order.createdAt, locale)}</span>
                    </div>
                  </div>
                </div>

                {/* Middle: Progress & Start/Left */}
                <div className="xl:w-44 shrink-0 space-y-1">
                  <div className="text-xs font-bold text-slate-900">
                    {order.quantity.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Start: <strong>{order.startCount ?? 0}</strong> · Left:{" "}
                    <strong>{order.remains ?? 0}</strong>
                  </div>
                  {order.progressPercent !== null && (
                    <div>
                      <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            isComplete
                              ? "bg-gradient-to-r from-emerald-500 to-teal-500"
                              : "bg-gradient-to-r from-indigo-500 to-violet-500"
                          }`}
                          style={{ width: `${order.progressPercent}%` }}
                        />
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                        {order.progressPercent}% delivered
                      </div>
                    </div>
                  )}
                </div>

                {/* Right: Colorful Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Link
                    href={`/checkout/${order.serviceNumber ?? order.serviceId}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-xs font-bold shadow-xs transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Order Again
                  </Link>

                  <button
                    type="button"
                    onClick={() => openReportModal(order)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-xs font-bold transition cursor-pointer"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    Report
                  </button>

                  {order.canCancel && (
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => directCancel(order)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 text-xs font-bold disabled:opacity-50 transition cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Cancel
                    </button>
                  )}

                  {order.canRefill && (
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => directRefill(order)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold disabled:opacity-50 transition cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Refill
                    </button>
                  )}

                  <button
                    type="button"
                    title="Refresh Status"
                    disabled={busyId !== null}
                    onClick={() => refreshOrder(order.id)}
                    className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${busyId === `ref:${order.id}` ? "animate-spin" : ""}`}
                    />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Report This Order Modal */}
      {reportOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">Report this order</h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Order <strong className="font-mono">{reportOrder.orderNumber}</strong> ·{" "}
                {reportOrder.serviceName}
              </p>
            </div>

            <div className="space-y-2.5">
              {/* Cancel Option */}
              <button
                type="button"
                onClick={() => setReportType("CANCEL")}
                className={`w-full flex items-center gap-3.5 p-4 rounded-2xl border-2 text-left transition cursor-pointer ${
                  reportType === "CANCEL"
                    ? "border-indigo-600 bg-indigo-50/50"
                    : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <span className="w-10 h-10 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
                  <XCircle className="w-5 h-5" />
                </span>
                <div>
                  <div className="font-extrabold text-sm text-slate-900">Cancel</div>
                  <div className="text-xs text-slate-500">
                    Cancel this order {reportOrder.canCancel ? "(syncs directly with supplier)" : ""}
                  </div>
                </div>
              </button>

              {/* Speed Up Option */}
              <button
                type="button"
                onClick={() => setReportType("SPEED_UP")}
                className={`w-full flex items-center gap-3.5 p-4 rounded-2xl border-2 text-left transition cursor-pointer ${
                  reportType === "SPEED_UP"
                    ? "border-indigo-600 bg-indigo-50/50"
                    : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <span className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                  <Zap className="w-5 h-5" />
                </span>
                <div>
                  <div className="font-extrabold text-sm text-slate-900">Speed Up</div>
                  <div className="text-xs text-slate-500">
                    The order is slow, please speed it up
                  </div>
                </div>
              </button>

              {/* Refill Option (when eligible) */}
              {reportOrder.canRefill && (
                <button
                  type="button"
                  onClick={() => setReportType("REFILL")}
                  className={`w-full flex items-center gap-3.5 p-4 rounded-2xl border-2 text-left transition cursor-pointer ${
                    reportType === "REFILL"
                      ? "border-emerald-600 bg-emerald-50/50"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <span className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <RefreshCw className="w-5 h-5" />
                  </span>
                  <div>
                    <div className="font-extrabold text-sm text-slate-900">Refill</div>
                    <div className="text-xs text-slate-500">
                      Order dropped — request refill directly from supplier
                    </div>
                  </div>
                </button>
              )}
            </div>

            <div className="flex items-start gap-2 text-xs text-slate-500 pt-1">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-indigo-500" />
              <span>A support ticket will be opened automatically from your account.</span>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setReportOrder(null)}
                className="px-4 py-2 rounded-xl border border-indigo-200 text-indigo-700 text-xs font-bold hover:bg-indigo-50 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={submittingReport}
                onClick={sendReport}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {submittingReport ? "Sending..." : "Send request"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
