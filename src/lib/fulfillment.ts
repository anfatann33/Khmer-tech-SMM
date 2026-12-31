import crypto from "node:crypto";
import Decimal from "decimal.js";
import type { FulfillmentStatus, Order, ProviderMode, SmmProvider } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  hasProviderApiKey,
  isStorefrontProviderEnabled,
  safeLog,
  sanitizeMessage,
} from "@/lib/env";
import { getSmmProviderClient } from "@/lib/smmfollows/client";
import {
  SmmProviderError,
  type SmmOrderStatusItem,
  type SmmProviderClient,
} from "@/lib/smmfollows/types";

export function parseProviderCount(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(n) || Number.isNaN(n) || n < 0) return null;
  return n;
}

export function mapProviderStatusToFulfillment(
  rawStatus: string | undefined,
  currentCancelStatus: Order["cancelStatus"]
): { status: FulfillmentStatus; cancelStatus: Order["cancelStatus"] } {
  const lower = (rawStatus || "").trim().toLowerCase();

  if (lower === "completed" || lower === "complete") {
    return {
      status: "COMPLETED",
      cancelStatus: currentCancelStatus === "PENDING" ? "REJECTED" : currentCancelStatus,
    };
  }
  if (lower === "partial") {
    return {
      status: "PARTIAL",
      cancelStatus: currentCancelStatus === "PENDING" ? "CONFIRMED" : currentCancelStatus,
    };
  }
  if (lower === "canceled" || lower === "cancelled" || lower === "refunded") {
    return {
      status: "CANCELED",
      cancelStatus: currentCancelStatus === "PENDING" ? "CONFIRMED" : currentCancelStatus,
    };
  }
  if (lower === "in progress") {
    return {
      status: currentCancelStatus === "PENDING" ? "CANCEL_PENDING" : "IN_PROGRESS",
      cancelStatus: currentCancelStatus,
    };
  }
  if (lower === "processing") {
    return {
      status: currentCancelStatus === "PENDING" ? "CANCEL_PENDING" : "PROCESSING",
      cancelStatus: currentCancelStatus,
    };
  }
  if (lower === "pending") {
    return {
      status: currentCancelStatus === "PENDING" ? "CANCEL_PENDING" : "PENDING",
      cancelStatus: currentCancelStatus,
    };
  }

  return {
    status: currentCancelStatus === "PENDING" ? "CANCEL_PENDING" : "PENDING",
    cancelStatus: currentCancelStatus,
  };
}

export interface SubmitOrderResult {
  ok: boolean;
  alreadyClaimedOrSubmitted?: boolean;
  needsReview?: boolean;
  providerOrderId?: string;
  error?: string;
  order: Order;
}

/**
 * Atomically claims an order for fulfillment and submits it to its assigned provider.
 * - Prevents duplicate provider calls from double-clicks or concurrent requests.
 * - Never sends a legacy SMMFollows order to SMMGen!
 * - On timeout or uncertain response, flags the order for admin review and keeps the claim locked.
 */
export async function submitOrderToProvider(
  orderId: string,
  clientOverride?: SmmProviderClient
): Promise<SubmitOrderResult> {
  const [preCheck, settings] = await Promise.all([
    prisma.order.findUniqueOrThrow({ where: { id: orderId } }),
    prisma.storeSettings.findUnique({ where: { id: "default" } }),
  ]);

  // Safety guard: never auto-submit an unsubmitted order whose supplier is disabled (e.g. legacy SMMFollows)
  if (
    settings?.activeProvider &&
    !isStorefrontProviderEnabled(preCheck.provider, settings.activeProvider) &&
    !clientOverride
  ) {
    const flagged = await prisma.order.update({
      where: { id: orderId },
      data: {
        fulfillmentStatus: "NEEDS_REVIEW",
        needsAdminReview: true,
        reviewReason: `Order belongs to ${preCheck.provider} and cannot be auto-submitted while ${settings.activeProvider} is active. Review and refund or recreate under an active service.`,
      },
    });
    return {
      ok: false,
      needsReview: true,
      error: flagged.reviewReason ?? "Inactive supplier order requires admin review.",
      order: flagged,
    };
  }

  // Safety guard: if a clientOverride is passed, ensure it matches the order's provider
  if (clientOverride && clientOverride.provider !== preCheck.provider) {
    throw new Error(
      `Provider mismatch: order belongs to ${preCheck.provider}, cannot submit to ${clientOverride.provider}.`
    );
  }

  const claimId = `claim_${crypto.randomUUID()}`;
  const now = new Date();

  const claimed = await prisma.order.updateMany({
    where: {
      id: orderId,
      paymentStatus: "CONFIRMED",
      fulfillmentStatus: { in: ["READY_TO_SUBMIT", "FAILED"] },
      submissionClaimId: null,
      providerOrderId: null,
      needsAdminReview: false,
    },
    data: {
      submissionClaimId: claimId,
      fulfillmentStatus: "SUBMITTING",
      submissionAttemptedAt: now,
      lastError: null,
    },
  });

  if (claimed.count === 0) {
    const existing = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    return {
      ok: false,
      alreadyClaimedOrSubmitted: true,
      needsReview: existing.needsAdminReview,
      providerOrderId: existing.providerOrderId ?? undefined,
      error: existing.needsAdminReview
        ? "Order is flagged for admin review and must be reconciled before resubmission."
        : existing.providerOrderId
          ? "Order was already submitted to the supplier."
          : "Order is not eligible for submission or is currently being submitted.",
      order: existing,
    };
  }

  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { service: true },
  });

  const client = clientOverride ?? getSmmProviderClient(order.provider);

  try {
    const payload =
      order.serviceTypeSnapshot === "Package"
        ? {
            service: order.service.providerServiceId,
            link: order.targetLink,
          }
        : order.serviceTypeSnapshot === "Custom Comments"
          ? {
              service: order.service.providerServiceId,
              link: order.targetLink,
              comments: order.commentsText ?? "",
            }
          : {
              service: order.service.providerServiceId,
              link: order.targetLink,
              quantity: order.quantity,
            };

    const res = await client.addOrder(payload);

    const updated = await prisma.order.update({
      where: { id: orderId },
      data: {
        providerMode: client.mode,
        providerOrderId: res.order,
        providerStatusRaw: "Pending",
        fulfillmentStatus: "PENDING",
        needsAdminReview: false,
        reviewReason: null,
        lastError: null,
      },
    });

    safeLog("info", "order_submitted_to_provider", {
      orderNumber: order.orderNumber,
      provider: order.provider,
      providerMode: client.mode,
      providerOrderId: res.order,
    });

    return {
      ok: true,
      providerOrderId: res.order,
      order: updated,
    };
  } catch (err) {
    const isProviderErr = err instanceof SmmProviderError;
    const isUncertain = isProviderErr ? err.isUncertain : true;
    const cleanMsg = sanitizeMessage(err);

    if (isUncertain) {
      const flagged = await prisma.order.update({
        where: { id: orderId },
        data: {
          fulfillmentStatus: "NEEDS_REVIEW",
          needsAdminReview: true,
          reviewReason:
            "Provider request timed out or returned an uncertain response. Check supplier panel before reconciling.",
          lastError: cleanMsg,
        },
      });

      safeLog("warn", "order_submission_uncertain", {
        orderNumber: order.orderNumber,
        provider: order.provider,
        error: cleanMsg,
      });

      return {
        ok: false,
        needsReview: true,
        error: cleanMsg,
        order: flagged,
      };
    }

    const failed = await prisma.order.update({
      where: { id: orderId },
      data: {
        fulfillmentStatus: "FAILED",
        needsAdminReview: true,
        reviewReason: `Supplier rejected order (${isProviderErr ? err.code : "ERROR"}). Resolve issue and release claim to retry.`,
        lastError: cleanMsg,
      },
    });

    safeLog("error", "order_submission_failed", {
      orderNumber: order.orderNumber,
      provider: order.provider,
      code: isProviderErr ? err.code : "UNKNOWN",
      error: cleanMsg,
    });

    return {
      ok: false,
      needsReview: true,
      error: cleanMsg,
      order: failed,
    };
  }
}

async function applyProviderStatusToOrder(
  order: Order,
  item: SmmOrderStatusItem
): Promise<Order> {
  if (item.error) {
    return prisma.order.update({
      where: { id: order.id },
      data: {
        lastError: sanitizeMessage(item.error),
        lastStatusSyncAt: new Date(),
      },
    });
  }

  const mapped = mapProviderStatusToFulfillment(item.status, order.cancelStatus);
  const startCount = parseProviderCount(item.start_count);
  const remains = parseProviderCount(item.remains);
  const charge =
    item.charge !== undefined && item.charge !== ""
      ? new Decimal(item.charge).toFixed(6)
      : undefined;

  return prisma.order.update({
    where: { id: order.id },
    data: {
      providerStatusRaw: item.status ?? order.providerStatusRaw,
      fulfillmentStatus: mapped.status,
      cancelStatus: mapped.cancelStatus,
      startCount: startCount ?? order.startCount,
      remains: remains ?? order.remains,
      providerCharge: charge ?? order.providerCharge,
      providerCurrency: item.currency ?? order.providerCurrency,
      lastStatusSyncAt: new Date(),
      lastError: null,
    },
  });
}

export interface RefreshSingleOrderResult {
  order: Order;
  usedCachedStatus: boolean;
  notice?: string;
}

/**
 * Refreshes a single order strictly against its own original provider.
 * If a legacy live SMMFollows order is refreshed when SMMFOLLOWS_API_KEY is unavailable,
 * preserves and displays the last saved status without ever calling SMMGen.
 */
export async function refreshSingleOrderStatus(
  orderId: string,
  clientOverride?: SmmProviderClient
): Promise<RefreshSingleOrderResult> {
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  if (!order.providerOrderId) {
    return {
      order,
      usedCachedStatus: true,
      notice: "Order has not been submitted to the supplier yet.",
    };
  }

  if (clientOverride && clientOverride.provider !== order.provider) {
    throw new Error(
      `Provider mismatch: cannot check ${order.provider} order on ${clientOverride.provider}.`
    );
  }

  if (
    !clientOverride &&
    order.provider === "SMMFOLLOWS" &&
    order.providerMode === "LIVE" &&
    !hasProviderApiKey("SMMFOLLOWS")
  ) {
    return {
      order,
      usedCachedStatus: true,
      notice:
        "Legacy SMMFollows API key is unavailable; displaying the last saved order status.",
    };
  }

  const client =
    clientOverride ?? getSmmProviderClient(order.provider, order.providerMode);

  try {
    const statusItem = await client.getOrderStatus(order.providerOrderId);
    let updated = await applyProviderStatusToOrder(order, statusItem);

    if (
      updated.providerRefillId &&
      updated.refillStatus !== "Completed" &&
      updated.refillStatus !== "Rejected"
    ) {
      try {
        const refillRes = await client.getRefillStatus(updated.providerRefillId);
        updated = await prisma.order.update({
          where: { id: updated.id },
          data: { refillStatus: refillRes.status },
        });
      } catch {
        // Do not fail main order refresh if refill_status fails
      }
    }

    return { order: updated, usedCachedStatus: false };
  } catch (err) {
    if (
      order.provider === "SMMFOLLOWS" &&
      err instanceof SmmProviderError &&
      (err.code === "MISSING_API_KEY" || err.code === "INVALID_CREDENTIALS")
    ) {
      return {
        order,
        usedCachedStatus: true,
        notice:
          "Legacy SMMFollows credentials are unavailable; displaying the last saved order status.",
      };
    }
    throw err;
  }
}

export interface BatchRefreshResult {
  checked: number;
  updated: number;
  skippedLegacy: number;
  errors: Array<{ orderNumber: string; error: string }>;
}

/**
 * Refreshes up to 100 orders per (provider, mode) group using `action=status&orders=...`.
 * Never mixes SMMGen and SMMFollows orders in a single batch call.
 * Skips live legacy SMMFollows orders gracefully if SMMFOLLOWS_API_KEY is unavailable.
 */
export async function refreshBatchOrderStatuses(
  orderIds: string[],
  clientOverride?: SmmProviderClient
): Promise<BatchRefreshResult> {
  const orders = await prisma.order.findMany({
    where: {
      id: { in: orderIds },
      providerOrderId: { not: null },
    },
    take: 100,
  });

  if (orders.length === 0) {
    return { checked: 0, updated: 0, skippedLegacy: 0, errors: [] };
  }

  const groups = new Map<string, { provider: SmmProvider; mode: ProviderMode; list: Order[] }>();
  for (const ord of orders) {
    const k = `${ord.provider}:${ord.providerMode}`;
    const entry = groups.get(k) ?? {
      provider: ord.provider,
      mode: ord.providerMode,
      list: [],
    };
    entry.list.push(ord);
    groups.set(k, entry);
  }

  let updatedCount = 0;
  let skippedLegacy = 0;
  const errors: Array<{ orderNumber: string; error: string }> = [];

  for (const group of groups.values()) {
    if (
      !clientOverride &&
      group.provider === "SMMFOLLOWS" &&
      group.mode === "LIVE" &&
      !hasProviderApiKey("SMMFOLLOWS")
    ) {
      skippedLegacy += group.list.length;
      continue;
    }

    if (clientOverride && clientOverride.provider !== group.provider) {
      continue;
    }

    const client =
      clientOverride ?? getSmmProviderClient(group.provider, group.mode);
    const providerIds = group.list.map((o) => o.providerOrderId!).filter(Boolean);
    const batchResult = await client.getMultiOrderStatus(providerIds);

    for (const ord of group.list) {
      const item = batchResult[ord.providerOrderId!];
      if (!item) {
        errors.push({
          orderNumber: ord.orderNumber,
          error: "Supplier omitted this order ID from batch response.",
        });
        continue;
      }

      if (item.error) {
        const clean = sanitizeMessage(item.error);
        errors.push({ orderNumber: ord.orderNumber, error: clean });
        await applyProviderStatusToOrder(ord, item);
        continue;
      }

      await applyProviderStatusToOrder(ord, item);
      updatedCount += 1;
    }
  }

  return {
    checked: orders.length,
    updated: updatedCount,
    skippedLegacy,
    errors,
  };
}

export function isOrderEligibleForRefill(order: Order): boolean {
  return (
    Boolean(order.providerOrderId) &&
    order.supportsRefillSnapshot &&
    ["COMPLETED", "PARTIAL"].includes(order.fulfillmentStatus)
  );
}

export function isOrderEligibleForCancel(order: Order): boolean {
  return (
    Boolean(order.providerOrderId) &&
    order.supportsCancelSnapshot &&
    order.cancelStatus === "NONE" &&
    ["PENDING", "IN_PROGRESS", "PROCESSING"].includes(order.fulfillmentStatus)
  );
}

export async function requestOrderRefill(
  orderId: string,
  clientOverride?: SmmProviderClient
): Promise<Order> {
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  if (!isOrderEligibleForRefill(order) || !order.providerOrderId) {
    throw new Error("This order is not eligible for refill.");
  }

  const client =
    clientOverride ?? getSmmProviderClient(order.provider, order.providerMode);
  const res = await client.createRefill(order.providerOrderId);

  return prisma.order.update({
    where: { id: order.id },
    data: {
      providerRefillId: res.refill,
      refillStatus: "Pending",
      lastError: null,
    },
  });
}

export async function requestOrderCancel(
  orderId: string,
  clientOverride?: SmmProviderClient
): Promise<Order> {
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  if (!isOrderEligibleForCancel(order) || !order.providerOrderId) {
    throw new Error("This order is not eligible for cancellation.");
  }

  const client =
    clientOverride ?? getSmmProviderClient(order.provider, order.providerMode);
  const results = await client.cancelOrders([order.providerOrderId]);
  const match = results.find((r) => r.order === order.providerOrderId) ?? results[0];

  if (!match || !match.accepted) {
    throw new Error(match?.error || "Supplier rejected the cancellation request.");
  }

  return prisma.order.update({
    where: { id: order.id },
    data: {
      cancelRequestedAt: new Date(),
      cancelStatus: "PENDING",
      fulfillmentStatus: "CANCEL_PENDING",
      lastError: null,
    },
  });
}
