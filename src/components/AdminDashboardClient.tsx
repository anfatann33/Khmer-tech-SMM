"use client";

import { useState } from "react";
import {
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Wallet,
  Settings,
  Layers,
  ClipboardList,
  Activity,
  PlugZap,
  Save,
  ArrowRightLeft,
  CreditCard,
  Headphones,
  Mail,
  TrendingUp,
  BarChart3,
  DollarSign,
  ShoppingBag,
  Sparkles,
  Plus,
  Trash2,
  Gift,
} from "lucide-react";
import type { Dictionary, Locale } from "@/lib/i18n/dictionaries";
import type { AdminSalesReport } from "@/lib/admin-sales";
import type { DepositBonusTier } from "@/lib/deposit-bonus";
import type {
  FulfillmentStatus,
  PaymentStatus,
  PricingUnit,
  SmmProvider,
} from "@prisma/client";
import { formatMoney } from "@/lib/pricing";
import { formatPhnomPenhDateTime } from "@/lib/datetime";
import { FulfillmentStatusBadge, PaymentStatusBadge } from "./StatusBadges";

export interface AdminOrderRow {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  provider: SmmProvider;
  providerServiceId: number;
  serviceName: string;
  serviceType: string;
  quantity: number;
  targetLink: string;
  retailTotal: string;
  estimatedWholesaleTotal: string;
  providerCharge: string | null;
  currency: string;
  paymentStatus: PaymentStatus;
  paymentMethod: string;
  paymentReference: string;
  fulfillmentStatus: FulfillmentStatus;
  providerMode: "DEMO" | "LIVE";
  providerOrderId: string | null;
  startCount: number | null;
  remains: number | null;
  needsAdminReview: boolean;
  reviewReason: string | null;
  lastError: string | null;
  canRefill: boolean;
  canCancel: boolean;
  refillStatus: string | null;
  cancelStatus: string;
  createdAt: string;
}

export interface AdminServiceRow {
  id: string;
  provider: SmmProvider;
  providerServiceId: number;
  providerName: string;
  customName: string | null;
  customDescriptionEn: string | null;
  customDescriptionKm: string | null;
  platform: string;
  providerCategory: string;
  type: string;
  pricingUnit: PricingUnit;
  isTypeSupported: boolean;
  providerRate: string;
  customRetailPrice: string | null;
  effectiveRetailPrice: string;
  minQuantity: number;
  maxQuantity: number;
  supportsRefill: boolean;
  supportsCancel: boolean;
  isActive: boolean;
  isProviderAvailable: boolean;
}

export interface AdminSettingsState {
  brandName: string;
  activeProvider: SmmProvider;
  smmgenActivatedAt: string | null;
  defaultMarkupPercent: string;
  currency: string;
  paymentInstructionsEn: string;
  paymentInstructionsKm: string;
  khqrBakongAccountId: string;
  khqrMerchantName: string;
  khqrMerchantCity: string;
  depositBonusTiers: DepositBonusTier[];
  lastProviderSyncAt: string | null;
}

export interface AdminAuditRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  detailsJson: string | null;
  adminName: string;
  createdAt: string;
}

export interface AdminTopUpRow {
  id: string;
  customerName: string;
  customerEmail: string;
  amount: string;
  bonusPercent?: string;
  bonusAmount?: string;
  creditedTotal?: string;
  currency: string;
  paymentMethod: string;
  paymentReference: string;
  hasKhqrMd5?: boolean;
  notes: string | null;
  status: "PENDING_REVIEW" | "APPROVED" | "REJECTED";
  createdAt: string;
}

export interface AdminTicketRow {
  id: string;
  ticketNumber: string;
  customerName: string;
  customerEmail: string;
  category: string;
  orderNumber: string | null;
  subject: string;
  status: "OPEN" | "ANSWERED" | "CLOSED";
  createdAt: string;
  messages: Array<{
    id: string;
    senderName: string;
    senderRole: "CUSTOMER" | "ADMIN";
    body: string;
    createdAt: string;
  }>;
}

interface AdminDashboardClientProps {
  initialOrders: AdminOrderRow[];
  initialServices: AdminServiceRow[];
  initialSettings: AdminSettingsState;
  initialAuditLogs: AdminAuditRow[];
  initialTopUps: AdminTopUpRow[];
  initialTickets: AdminTicketRow[];
  initialBalance: { ok: boolean; balance?: string; currency?: string; error?: string };
  initialBalances?: {
    SMMGEN: { ok: boolean; balance?: string; currency?: string; error?: string };
    SMMLARGE: { ok: boolean; balance?: string; currency?: string; error?: string };
  };
  initialSalesReport: AdminSalesReport;
  providerConfig: {
    mode: "DEMO" | "LIVE";
    apiUrl: string;
    hasSmmGenKey: boolean;
    smmLargeApiUrl: string;
    hasSmmLargeKey: boolean;
    hasLegacySmmFollowsKey: boolean;
    hasBakongToken?: boolean;
    liveModeReady: boolean;
  };
  locale: Locale;
  t: Dictionary;
}

function ProviderBadge({ provider }: { provider: SmmProvider }) {
  if (provider === "SMMLARGE") {
    return (
      <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
        SMMLarge
      </span>
    );
  }
  return provider === "SMMGEN" ? (
    <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-200">
      SMMGen
    </span>
  ) : (
    <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
      SMMFollows (Legacy)
    </span>
  );
}

export function AdminDashboardClient({
  initialOrders,
  initialServices,
  initialSettings,
  initialAuditLogs,
  initialTopUps,
  initialTickets,
  initialBalance,
  initialBalances,
  initialSalesReport,
  providerConfig,
  locale,
  t,
}: AdminDashboardClientProps) {
  const [tab, setTab] = useState<
    "orders" | "sales" | "topups" | "support" | "services" | "settings" | "audit"
  >("orders");
  const [salesReport, setSalesReport] = useState<AdminSalesReport>(initialSalesReport);
  const [salesScope, setSalesScope] = useState<"live" | "all">(
    initialSalesReport.liveOnly.allTime.ordersCount > 0 || !initialSalesReport.hasDemoOrders
      ? "live"
      : "all"
  );
  const [salesSearch, setSalesSearch] = useState("");
  const [topUps, setTopUps] = useState<AdminTopUpRow[]>(initialTopUps);
  const [tickets, setTickets] = useState<AdminTicketRow[]>(initialTickets);
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});
  const [orderFilter, setOrderFilter] = useState<"all" | "pending_payment" | "review">("all");
  const [serviceProviderFilter, setServiceProviderFilter] = useState<"ALL" | SmmProvider>("ALL");
  const [serviceSearch, setServiceSearch] = useState("");
  const [servicePage, setServicePage] = useState(1);
  const SERVICES_PER_PAGE = 50;
  const [orders, setOrders] = useState<AdminOrderRow[]>(initialOrders);
  const [services, setServices] = useState<AdminServiceRow[]>(initialServices);
  const [settings, setSettings] = useState<AdminSettingsState>(initialSettings);
  const [auditLogs, setAuditLogs] = useState<AdminAuditRow[]>(initialAuditLogs);
  const [balances, setBalances] = useState<{
    SMMGEN: { ok: boolean; balance?: string; currency?: string; error?: string };
    SMMLARGE: { ok: boolean; balance?: string; currency?: string; error?: string };
  }>(
    initialBalances ?? {
      SMMGEN: initialBalance,
      SMMLARGE: { ok: false, error: "Not checked yet" },
    }
  );
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [attachIds, setAttachIds] = useState<Record<string, string>>({});
  const [selectedServiceIds, setSelectedServiceIds] = useState<Record<string, boolean>>({});
  const [serviceDrafts, setServiceDrafts] = useState<
    Record<string, { customName: string; customRetailPrice: string; isActive: boolean }>
  >(() =>
    Object.fromEntries(
      initialServices.map((s) => [
        s.id,
        {
          customName: s.customName ?? "",
          customRetailPrice: s.customRetailPrice ?? "",
          isActive: s.isActive,
        },
      ])
    )
  );

  const pendingPaymentCount = orders.filter((o) => o.paymentStatus === "PENDING_REVIEW").length;
  const reviewQueueCount = orders.filter(
    (o) =>
      o.needsAdminReview ||
      o.fulfillmentStatus === "NEEDS_REVIEW" ||
      o.fulfillmentStatus === "FAILED"
  ).length;
  const activeServiceCount = services.filter(
    (s) =>
      (settings.activeProvider === "SMMFOLLOWS"
        ? s.provider === "SMMFOLLOWS"
        : s.provider === "SMMGEN" || s.provider === "SMMLARGE") &&
      s.isActive &&
      s.isProviderAvailable &&
      s.isTypeSupported
  ).length;
  const smmgenTotalCount = services.filter((s) => s.provider === "SMMGEN").length;
  const smmgenPublishedCount = services.filter(
    (s) => s.provider === "SMMGEN" && s.isActive && s.isProviderAvailable && s.isTypeSupported
  ).length;
  const smmlargeTotalCount = services.filter((s) => s.provider === "SMMLARGE").length;
  const smmlargePublishedCount = services.filter(
    (s) => s.provider === "SMMLARGE" && s.isActive && s.isProviderAvailable && s.isTypeSupported
  ).length;
  const smmfollowsTotalCount = services.filter((s) => s.provider === "SMMFOLLOWS").length;

  const filteredOrders = orders.filter((o) => {
    if (orderFilter === "pending_payment") return o.paymentStatus === "PENDING_REVIEW";
    if (orderFilter === "review")
      return (
        o.needsAdminReview ||
        o.fulfillmentStatus === "NEEDS_REVIEW" ||
        o.fulfillmentStatus === "FAILED"
      );
    return true;
  });

  const filteredServices = services.filter((s) => {
    if (serviceProviderFilter !== "ALL" && s.provider !== serviceProviderFilter) {
      return false;
    }
    const q = serviceSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(s.providerServiceId).includes(q) ||
      s.providerName.toLowerCase().includes(q) ||
      (s.customName || "").toLowerCase().includes(q) ||
      s.providerCategory.toLowerCase().includes(q) ||
      s.platform.toLowerCase().includes(q)
    );
  });

  const totalServicePages = Math.max(1, Math.ceil(filteredServices.length / SERVICES_PER_PAGE));
  const safeServicePage = Math.min(servicePage, totalServicePages);
  const pagedServices = filteredServices.slice(
    (safeServicePage - 1) * SERVICES_PER_PAGE,
    safeServicePage * SERVICES_PER_PAGE
  );

  const dirtyServices = services.filter((s) => {
    const draft = serviceDrafts[s.id];
    if (!draft) return false;
    return (
      draft.customName.trim() !== (s.customName ?? "").trim() ||
      (draft.customRetailPrice.trim() || "") !== (s.customRetailPrice ?? "") ||
      draft.isActive !== s.isActive
    );
  });
  const selectedIdsList = Object.keys(selectedServiceIds).filter((id) => selectedServiceIds[id]);
  const allPagedSelected =
    pagedServices.length > 0 && pagedServices.every((s) => Boolean(selectedServiceIds[s.id]));

  async function reloadOrdersAndAudit() {
    const [ordRes, logRes, salesRes] = await Promise.all([
      fetch("/api/admin/orders"),
      fetch("/api/admin/audit-logs"),
      fetch("/api/admin/sales"),
    ]);
    if (ordRes.ok) {
      const data = await ordRes.json();
      setOrders(data.orders);
    }
    if (logRes.ok) {
      const data = await logRes.json();
      setAuditLogs(data.logs);
    }
    if (salesRes.ok) {
      const data = await salesRes.json();
      if (data.salesReport) setSalesReport(data.salesReport);
    }
  }

  async function reloadServices() {
    const res = await fetch("/api/admin/services");
    if (res.ok) {
      const data = await res.json();
      setServices(data.services);
      setServiceDrafts(
        Object.fromEntries(
          data.services.map((s: AdminServiceRow) => [
            s.id,
            {
              customName: s.customName ?? "",
              customRetailPrice: s.customRetailPrice ?? "",
              isActive: s.isActive,
            },
          ])
        )
      );
    }
  }

  async function handlePaymentDecision(orderId: string, decision: "CONFIRM" | "REJECT") {
    setBusyKey(`pay:${orderId}`);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/payment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Failed to update payment." });
      } else if (decision === "CONFIRM" && data.fulfillment && !data.fulfillment.ok) {
        setBanner({
          type: "error",
          text: `Payment confirmed, but fulfillment needs review: ${data.fulfillment.error}`,
        });
      } else {
        setBanner({
          type: "ok",
          text:
            decision === "CONFIRM"
              ? `Payment confirmed and order submitted (Supplier ID: ${data.fulfillment?.providerOrderId ?? "—"}).`
              : "Payment rejected and order canceled.",
        });
      }
      await reloadOrdersAndAudit();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleReconcile(
    orderId: string,
    action: "ATTACH_PROVIDER_ID" | "RELEASE_FOR_RETRY" | "MARK_REFUNDED"
  ) {
    setBusyKey(`rec:${orderId}`);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/reconcile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          providerOrderId: attachIds[orderId]?.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Reconciliation failed." });
      } else {
        setBanner({ type: "ok", text: "Order reconciliation updated." });
      }
      await reloadOrdersAndAudit();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleTestEmail() {
    setBusyKey("test-email");
    setBanner(null);
    try {
      const res = await fetch("/api/admin/test-email", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Test email failed." });
      } else {
        setBanner({ type: "ok", text: data.message || "Test email sent!" });
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleBatchRefresh() {
    setBusyKey("batch-refresh");
    setBanner(null);
    try {
      const res = await fetch("/api/admin/orders/batch-refresh", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Batch refresh failed." });
      } else {
        const r = data.result;
        setBanner({
          type: "ok",
          text: `Batch refresh checked ${r.checked} order(s), updated ${r.updated}, skipped legacy: ${r.skippedLegacy ?? 0}, errors: ${r.errors.length}.`,
        });
      }
      await reloadOrdersAndAudit();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSyncServices(targetProvider: "SMMGEN" | "SMMLARGE" = "SMMGEN") {
    const label = targetProvider === "SMMLARGE" ? "SMMLarge" : "SMMGen";
    setBusyKey(`sync:${targetProvider}`);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/services/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: targetProvider }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || `${label} service sync failed.` });
      } else {
        const s = data.summary;
        setBanner({
          type: "ok",
          text: `Imported ${s.totalFromProvider} ${label} services (${s.mode}): ${s.created} new (unpublished for review), ${s.updated} updated, ${s.markedUnavailable} marked unavailable.`,
        });
        setTab("services");
        setServiceProviderFilter(targetProvider);
        setServicePage(1);
        await reloadServices();
        await reloadOrdersAndAudit();
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleActivateProvider(targetProvider: "SMMGEN" | "SMMLARGE") {
    const label = targetProvider === "SMMLARGE" ? "SMMLarge" : "SMMGen";
    setBusyKey(`activate:${targetProvider}`);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/provider/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: targetProvider }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || `Failed to activate ${label}.` });
      } else {
        const s = data.summary;
        setSettings((prev) => ({
          ...prev,
          activeProvider: targetProvider,
          ...(targetProvider === "SMMGEN"
            ? { smmgenActivatedAt: new Date().toISOString() }
            : {}),
        }));
        setBanner({
          type: "ok",
          text: `${label} set as primary supplier! Published services from both SMMGen and SMMLarge remain live on your website simultaneously (${s.activeProviderServices} published ${label} services). Retired ${s.deactivatedOtherServices} legacy SMMFollows service(s).`,
        });
        await reloadServices();
        await reloadOrdersAndAudit();
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handlePublishRecommended() {
    setBusyKey("pub-rec");
    setBanner(null);
    try {
      const res = await fetch("/api/admin/services/publish-recommended", {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Could not add recommended services." });
      } else {
        setBanner({
          type: "ok",
          text: `Published ${data.result?.appliedCount ?? 0} recommended Followers & Views services with "(Recomend)" remark.`,
        });
        await reloadServices();
        await reloadOrdersAndAudit();
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleBulkPublish(isActive: boolean) {
    const provider: SmmProvider =
      serviceProviderFilter === "SMMFOLLOWS"
        ? "SMMFOLLOWS"
        : serviceProviderFilter === "SMMLARGE"
          ? "SMMLARGE"
          : serviceProviderFilter === "SMMGEN"
            ? "SMMGEN"
            : settings.activeProvider === "SMMLARGE"
              ? "SMMLARGE"
              : "SMMGEN";
    setBusyKey(isActive ? "bulk-pub" : "bulk-unpub");
    setBanner(null);
    try {
      const res = await fetch("/api/admin/services/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          search: serviceSearch.trim() || undefined,
          isActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Bulk update failed." });
      } else {
        setBanner({
          type: "ok",
          text: `${isActive ? "Published" : "Unpublished"} ${data.updatedCount} ${provider} service(s) for customers.`,
        });
        await reloadServices();
        await reloadOrdersAndAudit();
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSaveService(serviceId: string) {
    const draft = serviceDrafts[serviceId];
    if (!draft) return;
    setBusyKey(`svc:${serviceId}`);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/services/${serviceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customName: draft.customName || null,
          customRetailPrice: draft.customRetailPrice === "" ? null : draft.customRetailPrice,
          isActive: draft.isActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Could not save service." });
      } else {
        setBanner({ type: "ok", text: "Service edits saved (preserved across future syncs)." });
        await reloadServices();
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleBulkSaveChanges() {
    if (dirtyServices.length === 0) return;
    setBusyKey("bulk-save");
    setBanner(null);
    try {
      const items = dirtyServices.slice(0, 200).map((s) => {
        const draft = serviceDrafts[s.id]!;
        return {
          id: s.id,
          customName: draft.customName.trim() || null,
          customRetailPrice:
            draft.customRetailPrice.trim() === "" ? null : draft.customRetailPrice.trim(),
          isActive: draft.isActive,
        };
      });
      const res = await fetch("/api/admin/services/bulk", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Bulk save failed." });
      } else {
        setBanner({
          type: "ok",
          text: `Saved changes for ${data.updatedCount} service(s) in one batch!`,
        });
        await reloadServices();
        await reloadOrdersAndAudit();
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleBulkPublishSelected(isActive: boolean) {
    if (selectedIdsList.length === 0) return;
    setBusyKey(isActive ? "bulk-sel-pub" : "bulk-sel-unpub");
    setBanner(null);
    try {
      const res = await fetch("/api/admin/services/bulk", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceIds: selectedIdsList.slice(0, 500),
          isActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Selected update failed." });
      } else {
        setBanner({
          type: "ok",
          text: `${isActive ? "Published" : "Unpublished"} ${data.updatedCount} selected service(s).`,
        });
        setSelectedServiceIds({});
        await reloadServices();
        await reloadOrdersAndAudit();
      }
    } finally {
      setBusyKey(null);
    }
  }

  function handleDiscardServiceEdits() {
    setServiceDrafts(
      Object.fromEntries(
        services.map((s) => [
          s.id,
          {
            customName: s.customName ?? "",
            customRetailPrice: s.customRetailPrice ?? "",
            isActive: s.isActive,
          },
        ])
      )
    );
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setBusyKey("save-settings");
    setBanner(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Could not save settings." });
      } else {
        setSettings((prev) => ({ ...prev, ...data.settings }));
        setBanner({ type: "ok", text: "Store settings saved." });
        await reloadServices();
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleTopUpDecision(topUpId: string, decision: "APPROVE" | "REJECT") {
    setBusyKey(`topup:${topUpId}`);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/topups/${topUpId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.error || "Could not update deposit." });
      } else {
        setBanner({
          type: "ok",
          text:
            decision === "APPROVE"
              ? `Approved! Credited $${data.creditedAmount || data.amount} to customer wallet${
                  Number(data.bonusAmount) > 0 ? ` (incl. $${data.bonusAmount} bonus)` : ""
                }.`
              : "Deposit request rejected.",
        });
        const listRes = await fetch("/api/admin/topups");
        if (listRes.ok) {
          const listData = await listRes.json();
          setTopUps(listData.topUps);
        }
        await reloadOrdersAndAudit();
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleVerifyTopUpViaBakong(topUpId: string) {
    setBusyKey(`verify-bakong:${topUpId}`);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/topups/${topUpId}/verify-bakong`, {
        method: "POST",
      });
      const data = await res.json();
      if (data.status === "APPROVED" && data.paid) {
        setBanner({
          type: "ok",
          text: `Bakong verified & credited $${data.creditedAmount} ${data.currency || "USD"} automatically!`,
        });
        const listRes = await fetch("/api/admin/topups");
        if (listRes.ok) {
          const listData = await listRes.json();
          setTopUps(listData.topUps);
        }
        await reloadOrdersAndAudit();
      } else {
        setBanner({
          type: data.status === "PENDING" ? "ok" : "error",
          text: data.message || "Bakong has not confirmed this payment yet.",
        });
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleTestBakong() {
    setBusyKey("test-bakong");
    setBanner(null);
    try {
      const res = await fetch("/api/admin/bakong/test", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setBanner({
          type: "error",
          text: data.error || "Bakong Open API check failed.",
        });
      } else {
        setBanner({
          type: "ok",
          text: data.message || "Bakong Open API OK!",
        });
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleTicketReply(ticketId: string) {
    const text = (ticketReplies[ticketId] || "").trim();
    if (!text) return;
    setBusyKey(`tk:${ticketId}`);
    try {
      const res = await fetch(`/api/support/tickets/${ticketId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      const data = await res.json();
      if (res.ok) {
        setTickets((prev) =>
          prev.map((tk) =>
            tk.id === ticketId
              ? { ...tk, status: data.status, messages: [...tk.messages, data.message] }
              : tk
          )
        );
        setTicketReplies((prev) => ({ ...prev, [ticketId]: "" }));
        setBanner({ type: "ok", text: "Reply sent to customer." });
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCloseTicket(ticketId: string) {
    setBusyKey(`tkclose:${ticketId}`);
    try {
      const res = await fetch(`/api/support/tickets/${ticketId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "CLOSED" }),
      });
      if (res.ok) {
        setTickets((prev) =>
          prev.map((tk) => (tk.id === ticketId ? { ...tk, status: "CLOSED" } : tk))
        );
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleTestConnection(
    targetProvider: "SMMGEN" | "SMMLARGE" | "BOTH" = "BOTH"
  ) {
    setBusyKey(`test:${targetProvider}`);
    setBanner(null);
    try {
      const targets: Array<"SMMGEN" | "SMMLARGE"> =
        targetProvider === "BOTH" ? ["SMMGEN", "SMMLARGE"] : [targetProvider];

      const results = await Promise.all(
        targets.map(async (prov) => {
          const res = await fetch("/api/admin/test-connection", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ provider: prov }),
          });
          const data = await res.json();
          const nextState =
            !res.ok || !data.ok
              ? { ok: false, error: data.error || "Connection failed" }
              : { ok: true, balance: data.balance, currency: data.currency };
          setBalances((prev) => ({ ...prev, [prov]: nextState }));
          return {
            prov,
            label: prov === "SMMLARGE" ? "SMMLarge" : "SMMGen",
            ok: Boolean(res.ok && data.ok),
            data,
          };
        })
      );

      if (targets.length === 1) {
        const r = results[0];
        if (!r.ok) {
          setBanner({ type: "error", text: r.data?.error || `${r.label} API connection test failed.` });
        } else {
          setBanner({
            type: "ok",
            text: `${r.label} Connection OK (${r.data.mode} mode). Balance: ${r.data.balance} ${r.data.currency}.`,
          });
        }
      } else {
        const parts = results.map((r) =>
          r.ok
            ? `${r.label}: ${r.data.balance} ${r.data.currency}`
            : `${r.label}: ${r.data?.error || "Error"}`
        );
        const anyOk = results.some((r) => r.ok);
        setBanner({
          type: anyOk ? "ok" : "error",
          text: `Supplier Balances — ${parts.join(" · ")}`,
        });
      }
      await reloadOrdersAndAudit();
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              {t.admin.title}
            </h1>
            <ProviderBadge provider={settings.activeProvider} />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Mode: <strong>{providerConfig.mode}</strong> · Storefront:{" "}
            {settings.activeProvider === "SMMFOLLOWS"
              ? "Legacy SMMFollows"
              : "SMMGen + SMMLarge (Both Live)"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => handleTestConnection("BOTH")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            <PlugZap className="w-4 h-4 text-teal-700" />
            {busyKey?.startsWith("test:") ? t.admin.testing : t.admin.testConnection}
          </button>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={handleTestEmail}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            <Mail className="w-4 h-4 text-indigo-600" />
            {busyKey === "test-email" ? "Sending..." : "Test Email"}
          </button>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => handleSyncServices("SMMGEN")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${busyKey === "sync:SMMGEN" ? "animate-spin" : ""}`} />
            {busyKey === "sync:SMMGEN" ? t.admin.syncing : "Import SMMGen"}
          </button>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => handleSyncServices("SMMLARGE")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-700 text-white text-xs font-semibold hover:bg-indigo-800 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${busyKey === "sync:SMMLARGE" ? "animate-spin" : ""}`} />
            {busyKey === "sync:SMMLARGE" ? t.admin.syncing : "Import SMMLarge"}
          </button>
          {settings.activeProvider !== "SMMGEN" && (
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => handleActivateProvider("SMMGEN")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
            >
              <ArrowRightLeft className="w-4 h-4" />
              Activate SMMGen
            </button>
          )}
          {settings.activeProvider !== "SMMLARGE" && (
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => handleActivateProvider("SMMLARGE")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
            >
              <ArrowRightLeft className="w-4 h-4" />
              Activate SMMLarge
            </button>
          )}
        </div>
      </div>

      {/* Legacy SMMFollows Migration Callout */}
      {settings.activeProvider === "SMMFOLLOWS" && (
        <div className="rounded-2xl bg-teal-50 border border-teal-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-teal-950">
          <div>
            <div className="font-bold text-sm">Ready to switch new orders from legacy SMMFollows</div>
            <p className="mt-0.5 text-teal-900">
              Import services from <strong>SMMGen</strong> ({smmgenTotalCount} imported,{" "}
              {smmgenPublishedCount} published) or <strong>SMMLarge</strong> ({smmlargeTotalCount} imported),
              then activate your preferred supplier for checkout.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => handleActivateProvider("SMMGEN")}
              className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold cursor-pointer"
            >
              Activate SMMGen
            </button>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => handleActivateProvider("SMMLARGE")}
              className="px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-bold cursor-pointer"
            >
              Activate SMMLarge
            </button>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-2xl border border-teal-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-teal-800">
            <span>SMMGen Balance</span>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => handleTestConnection("SMMGEN")}
              title="Refresh SMMGen Balance"
              className="p-1 rounded-lg hover:bg-teal-50 text-teal-600 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyKey === "test:SMMGEN" || busyKey === "test:BOTH" ? "animate-spin" : ""}`} />
            </button>
          </div>
          <div className="mt-2 text-xl font-extrabold text-slate-900">
            {balances.SMMGEN.ok && balances.SMMGEN.balance
              ? `${balances.SMMGEN.balance} ${balances.SMMGEN.currency || "USD"}`
              : "Unavailable"}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {balances.SMMGEN.ok
              ? `SMMGen (${providerConfig.hasSmmGenKey ? "LIVE" : providerConfig.mode})`
              : balances.SMMGEN.error}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-indigo-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-indigo-800">
            <span>SMMLarge Balance</span>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => handleTestConnection("SMMLARGE")}
              title="Refresh SMMLarge Balance"
              className="p-1 rounded-lg hover:bg-indigo-50 text-indigo-600 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyKey === "test:SMMLARGE" || busyKey === "test:BOTH" ? "animate-spin" : ""}`} />
            </button>
          </div>
          <div className="mt-2 text-xl font-extrabold text-slate-900">
            {balances.SMMLARGE.ok && balances.SMMLARGE.balance
              ? `${balances.SMMLARGE.balance} ${balances.SMMLARGE.currency || "USD"}`
              : "Unavailable"}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {balances.SMMLARGE.ok
              ? `SMMLarge (${providerConfig.hasSmmLargeKey ? "LIVE" : providerConfig.mode})`
              : balances.SMMLARGE.error}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">{t.admin.pendingPayments}</div>
          <div className="mt-2 text-2xl font-extrabold text-amber-700">
            {pendingPaymentCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Awaiting manual payment check</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">{t.admin.reviewQueue}</div>
          <div className="mt-2 text-2xl font-extrabold text-rose-700">{reviewQueueCount}</div>
          <div className="text-[11px] text-slate-500 mt-1">Failed, uncertain, or legacy review</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">
            {settings.activeProvider === "SMMFOLLOWS"
              ? "Active SMMFollows Services"
              : "Live Storefront Services"}
          </div>
          <div className="mt-2 text-2xl font-extrabold text-teal-700">
            {activeServiceCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            SMMGen: {smmgenPublishedCount}/{smmgenTotalCount} · SMMLarge: {smmlargePublishedCount}/
            {smmlargeTotalCount}
          </div>
        </div>
      </div>

      {/* Sales & Revenue Summary Strip */}
      {(() => {
        const activeSales =
          salesScope === "live" ? salesReport.liveOnly : salesReport.allModes;
        const filteredSalesServices = activeSales.byService.filter((row) => {
          const q = salesSearch.trim().toLowerCase().replace(/^#+/, "");
          if (!q) return true;
          return (
            String(row.providerServiceId).includes(q) ||
            row.serviceName.toLowerCase().includes(q)
          );
        });
        return (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="bg-gradient-to-br from-sky-50 to-white rounded-2xl border border-sky-200/80 p-4 shadow-xs">
                <div className="flex items-center justify-between text-xs font-semibold text-sky-900">
                  <span>Total Customer Fund Balance</span>
                  <Wallet className="w-4 h-4 text-sky-600" />
                </div>
                <div className="mt-2 text-2xl font-extrabold text-sky-700">
                  {formatMoney(salesReport.customerFunds.totalBalance, salesReport.currency)}
                </div>
                <div className="text-[11px] text-slate-600 mt-1">
                  {salesReport.customerFunds.fundedCustomersCount} /{" "}
                  {salesReport.customerFunds.totalCustomersCount} customers · Deposits:{" "}
                  {formatMoney(
                    salesReport.customerFunds.totalApprovedDeposits,
                    salesReport.currency
                  )}
                </div>
              </div>

              <div className="bg-gradient-to-br from-indigo-50 to-white rounded-2xl border border-indigo-200/80 p-4 shadow-xs">
                <div className="flex items-center justify-between text-xs font-semibold text-indigo-700">
                  <span>Total Service Sell</span>
                  <ShoppingBag className="w-4 h-4 text-indigo-600" />
                </div>
                <div className="mt-2 text-2xl font-extrabold text-slate-900">
                  {activeSales.allTime.ordersCount.toLocaleString()} orders
                </div>
                <div className="text-[11px] text-slate-600 mt-1">
                  {activeSales.allTime.unitsSold.toLocaleString()} units across{" "}
                  {activeSales.byService.length} services
                </div>
              </div>

              <div className="bg-gradient-to-br from-emerald-50 to-white rounded-2xl border border-emerald-200/80 p-4 shadow-xs">
                <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
                  <span>Total Sell Amount (Retail)</span>
                  <DollarSign className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="mt-2 text-2xl font-extrabold text-emerald-700">
                  {formatMoney(activeSales.allTime.retailTotal, salesReport.currency)}
                </div>
                <div className="text-[11px] text-slate-600 mt-1">
                  Today: {formatMoney(activeSales.today.retailTotal, salesReport.currency)} · This month:{" "}
                  {formatMoney(activeSales.thisMonth.retailTotal, salesReport.currency)}
                </div>
              </div>

              <div className="bg-gradient-to-br from-amber-50 to-white rounded-2xl border border-amber-200/80 p-4 shadow-xs">
                <div className="flex items-center justify-between text-xs font-semibold text-amber-900">
                  <span>Total Sell Amount (Wholesale)</span>
                  <BarChart3 className="w-4 h-4 text-amber-600" />
                </div>
                <div className="mt-2 text-2xl font-extrabold text-amber-800">
                  {formatMoney(activeSales.allTime.wholesaleTotal, salesReport.currency)}
                </div>
                <div className="text-[11px] text-slate-600 mt-1">
                  Supplier cost (paid, non-canceled orders)
                </div>
              </div>

              <div className="bg-gradient-to-br from-teal-50 to-white rounded-2xl border border-teal-200/80 p-4 shadow-xs">
                <div className="flex items-center justify-between text-xs font-semibold text-teal-900">
                  <span>Estimated Net Profit</span>
                  <TrendingUp className="w-4 h-4 text-teal-600" />
                </div>
                <div className="mt-2 text-2xl font-extrabold text-teal-700">
                  {formatMoney(activeSales.allTime.profitTotal, salesReport.currency)}
                </div>
                <div className="text-[11px] text-slate-600 mt-1">
                  Margin: {activeSales.allTime.profitMarginPercent}% (Retail − Wholesale)
                </div>
              </div>
            </div>

            {banner && (
              <div
                className={`rounded-xl px-4 py-3 text-sm border ${
                  banner.type === "error"
                    ? "bg-rose-50 border-rose-200 text-rose-800"
                    : "bg-emerald-50 border-emerald-200 text-emerald-900"
                }`}
              >
                {banner.text}
              </div>
            )}

            {/* Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
              {[
                { id: "orders", label: t.admin.orders, icon: ClipboardList },
                { id: "sales", label: "Sales & Profit", icon: TrendingUp },
                {
                  id: "topups",
                  label: `Add Funds (${topUps.filter((x) => x.status === "PENDING_REVIEW").length})`,
                  icon: CreditCard,
                },
                {
                  id: "support",
                  label: `Support (${tickets.filter((x) => x.status === "OPEN").length})`,
                  icon: Headphones,
                },
                { id: "services", label: t.admin.services, icon: Layers },
                { id: "settings", label: t.admin.settings, icon: Settings },
                { id: "audit", label: t.admin.audit, icon: Activity },
              ].map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id as typeof tab)}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
                      active
                        ? "bg-teal-700 text-white shadow-xs"
                        : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            {/* TAB: SALES & PROFIT */}
            {tab === "sales" && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Sales & Wholesale vs. Retail Breakdown
                    </h2>
                    <p className="text-xs text-slate-500">
                      Calculated across all confirmed, non-canceled orders (Asia/Phnom Penh UTC+7).
                    </p>
                  </div>
                  {salesReport.hasDemoOrders && (
                    <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => setSalesScope("live")}
                        className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${
                          salesScope === "live"
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Live Orders Only
                      </button>
                      <button
                        type="button"
                        onClick={() => setSalesScope("all")}
                        className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${
                          salesScope === "all"
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        All (incl. Demo)
                      </button>
                    </div>
                  )}
                </div>

                {/* Period Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {(
                    [
                      ["Today (Phnom Penh)", activeSales.today],
                      ["This Month (Phnom Penh)", activeSales.thisMonth],
                      ["All Time", activeSales.allTime],
                    ] as const
                  ).map(([title, period]) => (
                    <div
                      key={title}
                      className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3"
                    >
                      <div className="text-xs font-extrabold uppercase tracking-wide text-slate-500">
                        {title}
                      </div>
                      <dl className="space-y-2 text-sm">
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Total Service Sell</dt>
                          <dd className="font-bold text-slate-900">
                            {period.ordersCount.toLocaleString()} orders ({period.unitsSold.toLocaleString()} units)
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Retail Sell Amount</dt>
                          <dd className="font-extrabold text-emerald-700">
                            {formatMoney(period.retailTotal, salesReport.currency)}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-slate-600">Wholesale Cost</dt>
                          <dd className="font-bold text-amber-800">
                            {formatMoney(period.wholesaleTotal, salesReport.currency)}
                          </dd>
                        </div>
                        <div className="flex justify-between pt-2 border-t border-slate-100">
                          <dt className="font-semibold text-slate-700">Net Profit</dt>
                          <dd className="font-extrabold text-teal-700">
                            {formatMoney(period.profitTotal, salesReport.currency)} ({period.profitMarginPercent}%)
                          </dd>
                        </div>
                      </dl>
                    </div>
                  ))}
                </div>

                {/* Breakdown by Service */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                  <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900">
                        Sales by Service ({filteredSalesServices.length})
                      </h3>
                      <p className="text-xs text-slate-500">
                        Sorted by highest retail revenue.
                      </p>
                    </div>
                    <input
                      type="search"
                      value={salesSearch}
                      onChange={(e) => setSalesSearch(e.target.value)}
                      placeholder="Filter by Service ID (#7300) or name..."
                      className="w-full sm:w-72 px-3.5 py-2 rounded-xl border border-slate-200 text-xs focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                        <tr>
                          <th className="px-4 py-3">Service ID</th>
                          <th className="px-4 py-3">Service Name</th>
                          <th className="px-4 py-3 text-right">Orders</th>
                          <th className="px-4 py-3 text-right">Units Sold</th>
                          <th className="px-4 py-3 text-right">Retail Amount</th>
                          <th className="px-4 py-3 text-right">Wholesale Amount</th>
                          <th className="px-4 py-3 text-right">Net Profit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredSalesServices.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                              No paid orders recorded yet.
                            </td>
                          </tr>
                        ) : (
                          filteredSalesServices.map((row) => (
                            <tr key={row.serviceId} className="hover:bg-slate-50/70">
                              <td className="px-4 py-3 font-mono font-bold text-indigo-700">
                                #{row.providerServiceId}
                              </td>
                              <td className="px-4 py-3 font-semibold text-slate-900 max-w-md">
                                {row.serviceName}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold text-slate-800">
                                {row.ordersCount.toLocaleString()}
                              </td>
                              <td className="px-4 py-3 text-right font-mono text-slate-700">
                                {row.unitsSold.toLocaleString()}
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">
                                {formatMoney(row.retailTotal, salesReport.currency)}
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-semibold text-amber-800">
                                {formatMoney(row.wholesaleTotal, salesReport.currency)}
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-extrabold text-teal-700">
                                {formatMoney(row.profitTotal, salesReport.currency)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </>
        );
      })()}

      {/* TAB: ORDERS */}
      {tab === "orders" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["all", `All (${orders.length})`],
                  ["pending_payment", `Pending Payment (${pendingPaymentCount})`],
                  ["review", `Review Queue (${reviewQueueCount})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setOrderFilter(key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    orderFilter === key
                      ? "bg-slate-900 text-white"
                      : "bg-white border border-slate-200 text-slate-700"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={handleBatchRefresh}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${busyKey === "batch-refresh" ? "animate-spin" : ""}`}
              />
              {t.admin.batchRefresh}
            </button>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              No orders in this view.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map((o) => (
                <div
                  key={o.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900">
                          {o.orderNumber}
                        </span>
                        <ProviderBadge provider={o.provider} />
                        <PaymentStatusBadge status={o.paymentStatus} />
                        <FulfillmentStatusBadge status={o.fulfillmentStatus} />
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                          {o.providerMode}
                        </span>
                        {o.providerOrderId && (
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                            Supplier #{o.providerOrderId}
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-semibold text-slate-900">
                        {o.serviceName} · Qty {o.quantity.toLocaleString()}
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
                        <span>
                          Customer: <strong>{o.customerName}</strong> ({o.customerEmail})
                        </span>
                        <span>
                          Retail: <strong>{formatMoney(o.retailTotal, o.currency)}</strong>
                        </span>
                        <span>
                          Wholesale est.:{" "}
                          <strong>{formatMoney(o.estimatedWholesaleTotal, o.currency)}</strong>
                          {o.providerCharge ? ` (Actual: $${o.providerCharge})` : ""}
                        </span>
                        <span>
                          Ref: <strong>{o.paymentReference}</strong> ({o.paymentMethod})
                        </span>
                        <span>{formatPhnomPenhDateTime(o.createdAt, locale)}</span>
                      </div>
                      <div className="text-xs text-slate-500 break-all">
                        Link:{" "}
                        {/^https?:\/\//i.test(o.targetLink.trim()) ? (
                          <a
                            href={o.targetLink.trim()}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-indigo-600 hover:text-indigo-800 hover:underline"
                          >
                            {o.targetLink}
                          </a>
                        ) : (
                          o.targetLink
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 shrink-0">
                      {o.paymentStatus === "PENDING_REVIEW" && (
                        <>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => handlePaymentDecision(o.id, "CONFIRM")}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {t.admin.confirmPayment}
                          </button>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => handlePaymentDecision(o.id, "REJECT")}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            {t.admin.rejectPayment}
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {(o.needsAdminReview ||
                    o.fulfillmentStatus === "NEEDS_REVIEW" ||
                    o.fulfillmentStatus === "FAILED") && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 space-y-2.5">
                      <div className="flex items-start gap-2 text-xs text-rose-900">
                        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                        <div>
                          <div className="font-bold">{t.admin.reconcileTitle}</div>
                          {o.reviewReason && <div>{o.reviewReason}</div>}
                          {o.lastError && (
                            <div className="font-mono text-[11px] mt-1">
                              Error: {o.lastError}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          placeholder="Supplier Order ID (if found)"
                          value={attachIds[o.id] ?? ""}
                          onChange={(e) =>
                            setAttachIds((prev) => ({ ...prev, [o.id]: e.target.value }))
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-rose-300 bg-white text-xs"
                        />
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => handleReconcile(o.id, "ATTACH_PROVIDER_ID")}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                        >
                          Attach Supplier ID
                        </button>
                        {(o.provider === settings.activeProvider ||
                          (settings.activeProvider !== "SMMFOLLOWS" &&
                            (o.provider === "SMMGEN" || o.provider === "SMMLARGE"))) && (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => handleReconcile(o.id, "RELEASE_FOR_RETRY")}
                            className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            Verify Not Created & Retry
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => handleReconcile(o.id, "MARK_REFUNDED")}
                          className="px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          Mark Refunded
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: TOP-UPS (ADD FUNDS) */}
      {tab === "topups" && (
        <div className="space-y-5">
          {/* Customer Fund Balances Breakdown */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-sky-50/60">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Customer Wallet Balances ({salesReport.customerFunds.fundedCustomersCount} funded)
                </h3>
                <p className="text-xs text-slate-600">
                  Total unspent funds held across all customer wallets:{" "}
                  <strong className="text-sky-700">
                    {formatMoney(salesReport.customerFunds.totalBalance, salesReport.currency)}
                  </strong>{" "}
                  · Approved deposits all-time:{" "}
                  <strong>
                    {formatMoney(
                      salesReport.customerFunds.totalApprovedDeposits,
                      salesReport.currency
                    )}
                  </strong>
                </p>
              </div>
            </div>
            {salesReport.customerFunds.customersWithBalance.length > 0 && (
              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Customer</th>
                      <th className="px-4 py-2.5">Email</th>
                      <th className="px-4 py-2.5 text-right">Wallet Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {salesReport.customerFunds.customersWithBalance.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-semibold text-slate-900">{c.name}</td>
                        <td className="px-4 py-2.5 text-slate-600">{c.email}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-sky-700">
                          {formatMoney(c.walletBalance, salesReport.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="space-y-3">
          {topUps.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              No wallet deposit requests yet.
            </div>
          ) : (
            topUps.map((tp) => (
              <div
                key={tp.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-extrabold text-slate-900">
                      {formatMoney(tp.amount, tp.currency)}
                    </span>
                    {Number(tp.bonusAmount) > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                        +{tp.bonusPercent}% ({formatMoney(tp.bonusAmount || "0", tp.currency)}) →{" "}
                        {formatMoney(tp.creditedTotal || tp.amount, tp.currency)}
                      </span>
                    )}
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                        tp.status === "APPROVED"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : tp.status === "REJECTED"
                            ? "bg-rose-50 text-rose-800 border-rose-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {tp.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600">
                    Customer: <strong>{tp.customerName}</strong> ({tp.customerEmail})
                  </div>
                  <div className="text-xs text-slate-500">
                    {tp.paymentMethod} · Ref: <strong>{tp.paymentReference}</strong> ·{" "}
                    {formatPhnomPenhDateTime(tp.createdAt, locale)}
                  </div>
                  {tp.notes && <div className="text-xs text-slate-500">Note: {tp.notes}</div>}
                </div>
                {tp.status === "PENDING_REVIEW" && (
                  <div className="flex flex-wrap gap-2 shrink-0">
                    {tp.hasKhqrMd5 && (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => handleVerifyTopUpViaBakong(tp.id)}
                        className="px-3.5 py-2 rounded-xl border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-900 text-xs font-semibold cursor-pointer"
                      >
                        {busyKey === `verify-bakong:${tp.id}` ? "Checking..." : "Check Bakong"}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleTopUpDecision(tp.id, "APPROVE")}
                      className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      Approve & Credit Wallet
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleTopUpDecision(tp.id, "REJECT")}
                      className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
          </div>
        </div>
      )}

      {/* TAB: SUPPORT TICKETS */}
      {tab === "support" && (
        <div className="space-y-4">
          {tickets.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              No customer support tickets yet.
            </div>
          ) : (
            tickets.map((tk) => (
              <div
                key={tk.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-indigo-700">
                        {tk.ticketNumber}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 font-semibold">
                        {tk.category}
                      </span>
                      {tk.orderNumber && (
                        <span className="font-mono text-slate-500">Order {tk.orderNumber}</span>
                      )}
                    </div>
                    <div className="font-bold text-slate-900 mt-1">{tk.subject}</div>
                    <div className="text-xs text-slate-500">
                      {tk.customerName} ({tk.customerEmail})
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                      {tk.status}
                    </span>
                    {tk.status !== "CLOSED" && (
                      <button
                        type="button"
                        onClick={() => handleCloseTicket(tk.id)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                      >
                        Close
                      </button>
                    )}
                  </div>
                </div>
                <div className="space-y-2">
                  {tk.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-xl p-3 text-xs ${
                        m.senderRole === "ADMIN"
                          ? "bg-teal-50 border border-teal-200 ml-6"
                          : "bg-slate-50 border border-slate-200 mr-6"
                      }`}
                    >
                      <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                        <span className="font-bold text-slate-800">{m.senderName}</span>
                        <span>{formatPhnomPenhDateTime(m.createdAt, locale)}</span>
                      </div>
                      <p className="text-slate-800 whitespace-pre-wrap">{m.body}</p>
                    </div>
                  ))}
                </div>
                {tk.status !== "CLOSED" && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={ticketReplies[tk.id] ?? ""}
                      onChange={(e) =>
                        setTicketReplies((prev) => ({ ...prev, [tk.id]: e.target.value }))
                      }
                      placeholder="Reply to customer..."
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busyKey === `tk:${tk.id}`}
                      onClick={() => handleTicketReply(tk.id)}
                      className="px-4 py-2 rounded-xl bg-teal-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Send Reply
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB: SERVICES */}
      {tab === "services" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["ALL", `All Providers (${services.length})`],
                  ["SMMLARGE", `SMMLarge (${smmlargeTotalCount})`],
                  ["SMMGEN", `SMMGen (${smmgenTotalCount})`],
                  ["SMMFOLLOWS", `SMMFollows Legacy (${smmfollowsTotalCount})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setServiceProviderFilter(key);
                    setServicePage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    serviceProviderFilter === key
                      ? "bg-slate-900 text-white"
                      : "bg-white border border-slate-200 text-slate-700"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={serviceSearch}
                onChange={(e) => {
                  setServiceSearch(e.target.value);
                  setServicePage(1);
                }}
                placeholder="Search by ID, name, platform, or category..."
                className="w-64 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:border-teal-600 focus:outline-none"
              />
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={handlePublishRecommended}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {busyKey === "pub-rec" ? "Applying..." : "Add Recommended (FB/TT/YT/IG)"}
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => handleBulkPublish(true)}
                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
              >
                {busyKey === "bulk-pub" ? "Publishing..." : "Publish All Filtered"}
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => handleBulkPublish(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Unpublish Filtered
              </button>
              <span className="text-xs text-slate-500">
                Showing {pagedServices.length} of {filteredServices.length}
              </span>
            </div>
          </div>

          {(selectedIdsList.length > 0 || dirtyServices.length > 0) && (
            <div className="sticky top-2 z-20 rounded-xl border border-teal-300 bg-teal-50/95 backdrop-blur-xs px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {selectedIdsList.length > 0 && (
                  <>
                    <span className="font-bold text-slate-900">
                      {selectedIdsList.length} selected
                    </span>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleBulkPublishSelected(true)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
                    >
                      {busyKey === "bulk-sel-pub"
                        ? "Publishing..."
                        : `Publish Selected (${selectedIdsList.length})`}
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleBulkPublishSelected(false)}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold cursor-pointer"
                    >
                      {busyKey === "bulk-sel-unpub"
                        ? "Updating..."
                        : `Unpublish Selected (${selectedIdsList.length})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedServiceIds({})}
                      className="px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                    >
                      Clear Selection
                    </button>
                  </>
                )}
              </div>
              {dirtyServices.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-amber-800">
                    {dirtyServices.length} unsaved edit(s)
                  </span>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={handleBulkSaveChanges}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {busyKey === "bulk-save"
                      ? "Saving..."
                      : `Bulk Save Changes (${dirtyServices.length})`}
                  </button>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={handleDiscardServiceEdits}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium cursor-pointer"
                  >
                    Discard
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                  <tr>
                    <th className="px-3 py-3 w-10">
                      <input
                        type="checkbox"
                        title="Select all on this page"
                        checked={allPagedSelected}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSelectedServiceIds((prev) => {
                            const next = { ...prev };
                            for (const svc of pagedServices) {
                              if (checked) {
                                next[svc.id] = true;
                              } else {
                                delete next[svc.id];
                              }
                            }
                            return next;
                          });
                        }}
                        className="w-4 h-4 accent-indigo-600 cursor-pointer"
                      />
                    </th>
                    <th className="px-4 py-3">Provider / ID</th>
                    <th className="px-4 py-3">Provider & Custom Name</th>
                    <th className="px-4 py-3">{t.admin.wholesaleRate}</th>
                    <th className="px-4 py-3">{t.admin.retailPrice}</th>
                    <th className="px-4 py-3">{t.admin.overridePrice}</th>
                    <th className="px-4 py-3">Published</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedServices.map((s) => {
                    const draft = serviceDrafts[s.id] ?? {
                      customName: s.customName ?? "",
                      customRetailPrice: s.customRetailPrice ?? "",
                      isActive: s.isActive,
                    };
                    const isDirty =
                      draft.customName.trim() !== (s.customName ?? "").trim() ||
                      (draft.customRetailPrice.trim() || "") !== (s.customRetailPrice ?? "") ||
                      draft.isActive !== s.isActive;
                    const isSelected = Boolean(selectedServiceIds[s.id]);
                    const isLegacyLocked =
                      settings.activeProvider !== "SMMFOLLOWS" && s.provider === "SMMFOLLOWS";
                    return (
                      <tr
                        key={s.id}
                        className={
                          isDirty
                            ? "bg-amber-50/50 hover:bg-amber-50/80"
                            : isSelected
                              ? "bg-indigo-50/40 hover:bg-indigo-50/70"
                              : "hover:bg-slate-50/70"
                        }
                      >
                        <td className="px-3 py-3 align-top">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setSelectedServiceIds((prev) => {
                                const next = { ...prev };
                                if (checked) {
                                  next[s.id] = true;
                                } else {
                                  delete next[s.id];
                                }
                                return next;
                              });
                            }}
                            className="w-4 h-4 accent-indigo-600 cursor-pointer"
                          />
                        </td>
                        <td className="px-4 py-3 align-top space-y-1">
                          <div>
                            <ProviderBadge provider={s.provider} />
                          </div>
                          <div className="font-mono font-bold text-slate-900">
                            #{s.providerServiceId}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {s.type} · {s.minQuantity}–{s.maxQuantity}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top space-y-1.5 min-w-[240px]">
                          <div className="text-slate-500 text-[11px]">{s.providerName}</div>
                          <input
                            type="text"
                            value={draft.customName}
                            placeholder="Custom storefront name..."
                            onChange={(e) =>
                              setServiceDrafts((prev) => ({
                                ...prev,
                                [s.id]: { ...draft, customName: e.target.value },
                              }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                          <div className="flex flex-wrap gap-1">
                            {!s.isProviderAvailable && (
                              <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                                {t.admin.unavailable}
                              </span>
                            )}
                            {!s.isTypeSupported && (
                              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                                {t.admin.unsupported}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top font-mono text-slate-700">
                          ${s.providerRate}
                        </td>
                        <td className="px-4 py-3 align-top font-mono font-bold text-teal-800">
                          {formatMoney(s.effectiveRetailPrice, settings.currency)}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <input
                            type="text"
                            value={draft.customRetailPrice}
                            placeholder="Auto markup"
                            onChange={(e) =>
                              setServiceDrafts((prev) => ({
                                ...prev,
                                [s.id]: { ...draft, customRetailPrice: e.target.value },
                              }))
                            }
                            className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs"
                          />
                        </td>
                        <td className="px-4 py-3 align-top">
                          <input
                            type="checkbox"
                            disabled={!s.isTypeSupported || !s.isProviderAvailable || isLegacyLocked}
                            checked={draft.isActive}
                            onChange={(e) =>
                              setServiceDrafts((prev) => ({
                                ...prev,
                                [s.id]: { ...draft, isActive: e.target.checked },
                              }))
                            }
                            className="w-4 h-4 accent-teal-700 cursor-pointer disabled:opacity-40"
                          />
                        </td>
                        <td className="px-4 py-3 align-top">
                          <button
                            type="button"
                            disabled={busyKey === `svc:${s.id}`}
                            onClick={() => handleSaveService(s.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                          >
                            <Save className="w-3 h-3" />
                            {t.admin.saveChanges}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {totalServicePages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 bg-slate-50 text-xs">
                <span className="text-slate-600">
                  Page {safeServicePage} of {totalServicePages} ({filteredServices.length} services)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeServicePage <= 1}
                    onClick={() => setServicePage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded-lg border border-slate-200 bg-white font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={safeServicePage >= totalServicePages}
                    onClick={() => setServicePage((p) => Math.min(totalServicePages, p + 1))}
                    className="px-3 py-1 rounded-lg border border-slate-200 bg-white font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: SETTINGS */}
      {tab === "settings" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleSaveSettings}
            className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
          >
            <h2 className="text-lg font-extrabold text-slate-900">Storefront & Pricing</h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Brand Name
                </label>
                <input
                  type="text"
                  required
                  value={settings.brandName}
                  onChange={(e) => setSettings({ ...settings, brandName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Default Markup (%)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="1000"
                  value={settings.defaultMarkupPercent}
                  onChange={(e) =>
                    setSettings({ ...settings, defaultMarkupPercent: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>

            {/* Deposit Bonus Tiers (Manual Amount >= X -> Bonus %) */}
            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                    <Gift className="w-4 h-4 text-amber-600" />
                    <span>Deposit Bonus Tiers (Add Funds %)</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Give customers an automatic % bonus when they deposit at least a specific USD amount (works for both Bakong Auto KHQR and manual review).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      depositBonusTiers: [
                        ...settings.depositBonusTiers,
                        { minAmount: "10", bonusPercent: "5" },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Bonus Tier
                </button>
              </div>

              {settings.depositBonusTiers.length === 0 ? (
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-3 text-xs text-slate-500">
                  No deposit bonus rules configured. Click <strong>Add Bonus Tier</strong> to set rules like <code>$10+ → +5%</code> or <code>$50+ → +10%</code>.
                </div>
              ) : (
                <div className="space-y-2">
                  {settings.depositBonusTiers.map((tier, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-end bg-amber-50/40 border border-amber-200/80 rounded-xl p-3"
                    >
                      <div className="col-span-5">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Min Deposit ({settings.currency})
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="1"
                          max="10000"
                          required
                          value={tier.minAmount}
                          onChange={(e) => {
                            const next = [...settings.depositBonusTiers];
                            next[idx] = { ...tier, minAmount: e.target.value };
                            setSettings({ ...settings, depositBonusTiers: next });
                          }}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-sm font-mono"
                        />
                      </div>
                      <div className="col-span-5">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Bonus (%)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max="100"
                          required
                          value={tier.bonusPercent}
                          onChange={(e) => {
                            const next = [...settings.depositBonusTiers];
                            next[idx] = { ...tier, bonusPercent: e.target.value };
                            setSettings({ ...settings, depositBonusTiers: next });
                          }}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-sm font-mono"
                        />
                      </div>
                      <div className="col-span-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setSettings({
                              ...settings,
                              depositBonusTiers: settings.depositBonusTiers.filter(
                                (_, i) => i !== idx
                              ),
                            })
                          }
                          title="Remove bonus tier"
                          className="p-2 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Payment Instructions (English)
              </label>
              <textarea
                rows={3}
                value={settings.paymentInstructionsEn}
                onChange={(e) =>
                  setSettings({ ...settings, paymentInstructionsEn: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Payment Instructions (Khmer / ខ្មែរ)
              </label>
              <textarea
                rows={3}
                value={settings.paymentInstructionsKm}
                onChange={(e) =>
                  setSettings({ ...settings, paymentInstructionsKm: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div className="text-sm font-extrabold text-slate-900">
                KHQR Dynamic QR Settings (Bakong / ABA / Wing / ACLEDA)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Bakong Account ID
                  </label>
                  <input
                    type="text"
                    value={settings.khqrBakongAccountId}
                    onChange={(e) =>
                      setSettings({ ...settings, khqrBakongAccountId: e.target.value })
                    }
                    placeholder="e.g. yourname@abaa or yourname@wing"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    KHQR Merchant Name (max 25)
                  </label>
                  <input
                    type="text"
                    maxLength={25}
                    value={settings.khqrMerchantName}
                    onChange={(e) =>
                      setSettings({ ...settings, khqrMerchantName: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    City (max 15)
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    value={settings.khqrMerchantCity}
                    onChange={(e) =>
                      setSettings({ ...settings, khqrMerchantCity: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Find your Bakong Account ID in your ABA, ACLEDA, Wing, or Bakong app (e.g.{" "}
                <code>username@abaa</code>, <code>username@aclb</code>,{" "}
                <code>username@wing</code>, or <code>username@bkrt</code>). Customers will
                automatically get a scannable KHQR with the exact USD amount locked.
              </p>
            </div>

            <button
              type="submit"
              disabled={busyKey === "save-settings"}
              className="px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold cursor-pointer"
            >
              {t.admin.saveChanges}
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5 h-fit">
            <h2 className="text-lg font-extrabold text-slate-900">Supplier API Connections</h2>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-500">Storefront Mode</dt>
                <dd className="font-bold text-emerald-700">
                  {settings.activeProvider === "SMMFOLLOWS"
                    ? "Legacy SMMFollows"
                    : "SMMGen + SMMLarge (Both Live)"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Primary Supplier (ID priority)</dt>
                <dd className="font-bold text-slate-900">{settings.activeProvider}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Server Mode</dt>
                <dd className="font-bold text-slate-900">{providerConfig.mode}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Last Sync</dt>
                <dd className="text-slate-700">
                  {formatPhnomPenhDateTime(settings.lastProviderSyncAt, locale)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Legacy SMMFOLLOWS_API_KEY</dt>
                <dd className="font-semibold text-slate-700">
                  {providerConfig.hasLegacySmmFollowsKey ? "Configured" : "Not Set (Cached Status)"}
                </dd>
              </div>
              <div className="flex justify-between items-center pt-1">
                <dt className="text-slate-500">BAKONG_API_TOKEN (KHQR Auto)</dt>
                <dd className="font-bold text-slate-900">
                  {providerConfig.hasBakongToken ? "Configured" : "Not Set"}
                </dd>
              </div>
            </dl>

            <button
              type="button"
              disabled={busyKey !== null}
              onClick={handleTestBakong}
              className="w-full py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold cursor-pointer"
            >
              {busyKey === "test-bakong" ? "Checking Bakong API..." : "Test Bakong KHQR Auto-Verify"}
            </button>

            {/* SMMLarge Card */}
            <div className="p-3.5 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-indigo-950">SMMLarge</span>
                <div className="flex items-center gap-1">
                  {settings.activeProvider !== "SMMFOLLOWS" && (
                    <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">
                      LIVE
                    </span>
                  )}
                  {settings.activeProvider === "SMMLARGE" && (
                    <span className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold">
                      PRIMARY
                    </span>
                  )}
                </div>
              </div>
              <dl className="space-y-1 text-[11px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">SMMLARGE_API_KEY</dt>
                  <dd className="font-bold text-slate-900">
                    {providerConfig.hasSmmLargeKey ? "Configured" : "Not Set"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Endpoint</dt>
                  <dd className="font-mono text-slate-700 truncate max-w-[170px]">
                    {providerConfig.smmLargeApiUrl}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Balance</dt>
                  <dd className="font-bold text-slate-900">
                    {balances.SMMLARGE.ok && balances.SMMLARGE.balance
                      ? `${balances.SMMLARGE.balance} ${balances.SMMLARGE.currency || "USD"}`
                      : "—"}
                  </dd>
                </div>
              </dl>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => handleTestConnection("SMMLARGE")}
                  className="py-2 rounded-lg bg-white border border-indigo-200 hover:bg-indigo-50 text-indigo-900 text-[11px] font-bold cursor-pointer"
                >
                  {busyKey === "test:SMMLARGE" ? "Testing..." : "Test SMMLarge"}
                </button>
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => handleSyncServices("SMMLARGE")}
                  className="py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-bold cursor-pointer"
                >
                  {busyKey === "sync:SMMLARGE" ? "Syncing..." : "Import SMMLarge"}
                </button>
              </div>
              {settings.activeProvider !== "SMMLARGE" && (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => handleActivateProvider("SMMLARGE")}
                  className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer"
                >
                  {busyKey === "activate:SMMLARGE" ? "Updating..." : "Set SMMLarge as Primary"}
                </button>
              )}
            </div>

            {/* SMMGen Card */}
            <div className="p-3.5 rounded-xl border border-teal-200 bg-teal-50/40 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-teal-950">SMMGen</span>
                <div className="flex items-center gap-1">
                  {settings.activeProvider !== "SMMFOLLOWS" && (
                    <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">
                      LIVE
                    </span>
                  )}
                  {settings.activeProvider === "SMMGEN" && (
                    <span className="px-2 py-0.5 rounded bg-teal-700 text-white text-[10px] font-bold">
                      PRIMARY
                    </span>
                  )}
                </div>
              </div>
              <dl className="space-y-1 text-[11px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">SMMGEN_API_KEY</dt>
                  <dd className="font-bold text-slate-900">
                    {providerConfig.hasSmmGenKey ? "Configured" : "Not Set"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Endpoint</dt>
                  <dd className="font-mono text-slate-700 truncate max-w-[170px]">
                    {providerConfig.apiUrl}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Balance</dt>
                  <dd className="font-bold text-slate-900">
                    {balances.SMMGEN.ok && balances.SMMGEN.balance
                      ? `${balances.SMMGEN.balance} ${balances.SMMGEN.currency || "USD"}`
                      : "—"}
                  </dd>
                </div>
              </dl>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => handleTestConnection("SMMGEN")}
                  className="py-2 rounded-lg bg-white border border-teal-200 hover:bg-teal-50 text-teal-900 text-[11px] font-bold cursor-pointer"
                >
                  {busyKey === "test:SMMGEN" ? "Testing..." : "Test SMMGen"}
                </button>
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => handleSyncServices("SMMGEN")}
                  className="py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-bold cursor-pointer"
                >
                  {busyKey === "sync:SMMGEN" ? "Syncing..." : "Import SMMGen"}
                </button>
              </div>
              {settings.activeProvider !== "SMMGEN" && (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => handleActivateProvider("SMMGEN")}
                  className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer"
                >
                  {busyKey === "activate:SMMGEN" ? "Updating..." : "Set SMMGen as Primary"}
                </button>
              )}
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Test buttons call read-only <code>action=balance</code> on the supplier API and never
              place an order. Keys are read only from server environment variables.
            </p>
          </div>
        </div>
      )}

      {/* TAB: AUDIT LOG */}
      {tab === "audit" && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Time (Phnom Penh)</th>
                  <th className="px-4 py-3">Admin</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">
                      {formatPhnomPenhDateTime(log.createdAt, locale)}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-800">{log.adminName}</td>
                    <td className="px-4 py-2.5 font-mono text-teal-800">{log.action}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 max-w-md truncate">
                      {log.detailsJson || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
