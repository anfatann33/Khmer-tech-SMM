import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import {
  getConfiguredSmmMode,
  getSmmGenApiUrl,
  getSmmLargeApiUrl,
  hasBakongApiToken,
  hasSmmFollowsApiKey,
  hasSmmGenApiKey,
  hasSmmLargeApiKey,
  isLiveModeReady,
  sanitizeMessage,
} from "@/lib/env";
import { getSmmProviderClient } from "@/lib/smmfollows/client";
import { getServerI18n } from "@/lib/i18n/server";
import { computeRetailUnitPrice } from "@/lib/pricing";
import { isOrderEligibleForCancel, isOrderEligibleForRefill } from "@/lib/fulfillment";
import { getAdminSalesReport } from "@/lib/admin-sales";
import { ensureRecommendedServicesApplied } from "@/lib/recommended-services";
import { normalizeDepositBonusTiers } from "@/lib/deposit-bonus";
import { AdminDashboardClient } from "@/components/AdminDashboardClient";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login?callbackUrl=/admin");
  }
  if (user.role !== "ADMIN") {
    redirect("/orders");
  }

  await ensureRecommendedServicesApplied();

  const settings = await prisma.storeSettings.upsert({
    where: { id: "default" },
    create: { id: "default", brandName: "Khmer Tech SMM" },
    update: {},
  });

  const [{ locale, t }, orders, services, auditLogs, topUps, tickets, salesReport] =
    await Promise.all([
      getServerI18n(),
      prisma.order.findMany({
        include: {
          user: { select: { name: true, email: true } },
          service: { select: { providerServiceId: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 150,
      }),
      prisma.service.findMany({
        orderBy: [
          { provider: "desc" },
          { isActive: "desc" },
          { platform: "asc" },
          { providerServiceId: "asc" },
        ],
      }),
      prisma.adminAuditLog.findMany({
        include: { admin: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        take: 80,
      }),
      prisma.walletTopUp.findMany({
        include: { user: { select: { name: true, email: true } } },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.supportTicket.findMany({
        include: {
          user: { select: { name: true, email: true } },
          messages: {
            include: { sender: { select: { name: true } } },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: { updatedAt: "desc" },
        take: 100,
      }),
      getAdminSalesReport(settings.currency),
    ]);

  const mode = getConfiguredSmmMode();

  async function fetchSupplierBalance(provider: "SMMGEN" | "SMMLARGE") {
    const hasKey = provider === "SMMLARGE" ? hasSmmLargeApiKey() : hasSmmGenApiKey();
    const effectiveMode = hasKey ? "LIVE" : mode;
    try {
      if (effectiveMode === "LIVE" && !hasKey) {
        return {
          ok: false,
          error: `${provider === "SMMLARGE" ? "SMMLARGE_API_KEY" : "SMMGEN_API_KEY"} is not configured.`,
        };
      }
      const bal = await getSmmProviderClient(provider, effectiveMode).getBalance();
      return { ok: true, balance: bal.balance, currency: bal.currency };
    } catch (err) {
      return { ok: false, error: sanitizeMessage(err) };
    }
  }

  const [smmGenBalance, smmLargeBalance] = await Promise.all([
    fetchSupplierBalance("SMMGEN"),
    fetchSupplierBalance("SMMLARGE"),
  ]);
  const initialBalance =
    settings.activeProvider === "SMMLARGE" ? smmLargeBalance : smmGenBalance;

  return (
    <AdminDashboardClient
      initialOrders={orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        customerName: o.user.name,
        customerEmail: o.user.email,
        provider: o.provider,
        providerServiceId: o.service.providerServiceId,
        serviceName: o.serviceNameSnapshot,
        serviceType: o.serviceTypeSnapshot,
        quantity: o.quantity,
        targetLink: o.targetLink,
        retailTotal: o.retailTotal.toString(),
        estimatedWholesaleTotal: o.estimatedWholesaleTotal.toString(),
        providerCharge: o.providerCharge?.toString() ?? null,
        currency: o.currency,
        paymentStatus: o.paymentStatus,
        paymentMethod: o.paymentMethod,
        paymentReference: o.paymentReference,
        fulfillmentStatus: o.fulfillmentStatus,
        providerMode: o.providerMode,
        providerOrderId: o.providerOrderId,
        startCount: o.startCount,
        remains: o.remains,
        needsAdminReview: o.needsAdminReview,
        reviewReason: o.reviewReason,
        lastError: o.lastError,
        canRefill: isOrderEligibleForRefill(o),
        canCancel: isOrderEligibleForCancel(o),
        refillStatus: o.refillStatus,
        cancelStatus: o.cancelStatus,
        createdAt: o.createdAt.toISOString(),
      }))}
      initialServices={services.map((s) => ({
        id: s.id,
        provider: s.provider,
        providerServiceId: s.providerServiceId,
        providerName: s.providerName,
        customName: s.customName,
        customDescriptionEn: s.customDescriptionEn,
        customDescriptionKm: s.customDescriptionKm,
        platform: s.platform,
        providerCategory: s.providerCategory,
        type: s.type,
        pricingUnit: s.pricingUnit,
        isTypeSupported: s.isTypeSupported,
        providerRate: s.providerRate.toString(),
        customRetailPrice: s.customRetailPrice?.toString() ?? null,
        effectiveRetailPrice: computeRetailUnitPrice({
          providerRate: s.providerRate.toString(),
          defaultMarkupPercent: settings.defaultMarkupPercent.toString(),
          customRetailPrice: s.customRetailPrice?.toString() ?? null,
        }).toFixed(4),
        minQuantity: s.minQuantity,
        maxQuantity: s.maxQuantity,
        supportsRefill: s.supportsRefill,
        supportsCancel: s.supportsCancel,
        isActive: s.isActive,
        isProviderAvailable: s.isProviderAvailable,
      }))}
      initialSettings={{
        brandName: settings.brandName,
        activeProvider: settings.activeProvider,
        smmgenActivatedAt: settings.smmgenActivatedAt?.toISOString() ?? null,
        defaultMarkupPercent: settings.defaultMarkupPercent.toString(),
        currency: settings.currency,
        paymentInstructionsEn: settings.paymentInstructionsEn,
        paymentInstructionsKm: settings.paymentInstructionsKm,
        khqrBakongAccountId: settings.khqrBakongAccountId ?? "",
        khqrMerchantName: settings.khqrMerchantName,
        khqrMerchantCity: settings.khqrMerchantCity,
        depositBonusTiers: normalizeDepositBonusTiers(settings.depositBonusTiersJson),
        lastProviderSyncAt: settings.lastProviderSyncAt?.toISOString() ?? null,
      }}
      initialAuditLogs={auditLogs.map((l) => ({
        id: l.id,
        action: l.action,
        entityType: l.entityType,
        entityId: l.entityId,
        detailsJson: l.detailsJson,
        adminName: l.admin.name,
        createdAt: l.createdAt.toISOString(),
      }))}
      initialTopUps={topUps.map((tp) => ({
        id: tp.id,
        customerName: tp.user.name,
        customerEmail: tp.user.email,
        amount: tp.amount.toString(),
        bonusPercent: tp.bonusPercent.toString(),
        bonusAmount: tp.bonusAmount.toString(),
        creditedTotal:
          Number(tp.creditedTotal) > 0 ? tp.creditedTotal.toString() : tp.amount.toString(),
        currency: tp.currency,
        paymentMethod: tp.paymentMethod,
        paymentReference: tp.paymentReference,
        hasKhqrMd5: Boolean(tp.khqrMd5),
        notes: tp.notes,
        status: tp.status,
        createdAt: tp.createdAt.toISOString(),
      }))}
      initialTickets={tickets.map((tk) => ({
        id: tk.id,
        ticketNumber: tk.ticketNumber,
        customerName: tk.user.name,
        customerEmail: tk.user.email,
        category: tk.category,
        orderNumber: tk.orderNumber,
        subject: tk.subject,
        status: tk.status,
        createdAt: tk.createdAt.toISOString(),
        messages: tk.messages.map((m) => ({
          id: m.id,
          senderName: m.sender.name,
          senderRole: m.senderRole,
          body: m.body,
          createdAt: m.createdAt.toISOString(),
        })),
      }))}
      initialBalance={initialBalance}
      initialBalances={{
        SMMGEN: smmGenBalance,
        SMMLARGE: smmLargeBalance,
      }}
      initialSalesReport={salesReport}
      providerConfig={{
        mode,
        apiUrl: getSmmGenApiUrl(),
        hasSmmGenKey: hasSmmGenApiKey(),
        smmLargeApiUrl: getSmmLargeApiUrl(),
        hasSmmLargeKey: hasSmmLargeApiKey(),
        hasLegacySmmFollowsKey: hasSmmFollowsApiKey(),
        hasBakongToken: hasBakongApiToken(),
        liveModeReady: isLiveModeReady(settings.activeProvider),
      }}
      locale={locale}
      t={t}
    />
  );
}
