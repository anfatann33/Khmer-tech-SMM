import Decimal from "decimal.js";
import type { Prisma, SmmProvider } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  detectPlatform,
  getPricingUnitForType,
  isSupportedServiceType,
  normalizeServiceType,
} from "@/lib/pricing";
import { getSmmProviderClient } from "@/lib/smmfollows/client";
import type { SmmProviderClient } from "@/lib/smmfollows/types";

const PG_INT4_MAX = 2_147_483_647;
const MAX_DECIMAL_18_6 = new Decimal("999999999999.999999");

function parseSafeRate(raw: string | number | null | undefined): string {
  try {
    const cleaned = String(raw ?? "0").replace(/,/g, "").trim();
    const d = new Decimal(cleaned || "0");
    if (!d.isFinite() || d.isNaN() || d.isNegative()) {
      return "0.000000";
    }
    if (d.gt(MAX_DECIMAL_18_6)) {
      return MAX_DECIMAL_18_6.toFixed(6);
    }
    return d.toFixed(6);
  } catch {
    return "0.000000";
  }
}

function parseSafeQuantity(
  raw: string | number | null | undefined,
  fallback: number
): number {
  const n = Number.parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(n) || Number.isNaN(n) || n < 1) return fallback;
  return Math.min(PG_INT4_MAX, n);
}

export interface CatalogSyncSummary {
  provider: SmmProvider;
  mode: "DEMO" | "LIVE";
  totalFromProvider: number;
  created: number;
  updated: number;
  markedUnavailable: number;
  unsupportedCount: number;
}

/**
 * Syncs services for a specific provider by composite key (provider, providerServiceId).
 * - Stores provider + providerServiceId together so overlapping numeric IDs across
 *   SMMGen and SMMFollows never collide.
 * - Imports new SMMGen services as unpublished (isActive: false) by default so admins
 *   can review wholesale rates, min/max limits, and retail prices before publishing.
 * - Preserves all admin edits on re-sync.
 * - Uses batched writes so 4,500+ SMMGen services import in seconds without overflow.
 */
export async function syncCatalogFromProvider(
  clientOverride?: SmmProviderClient,
  options?: { provider?: SmmProvider; activateSupportedNew?: boolean }
): Promise<CatalogSyncSummary> {
  const targetProvider: SmmProvider =
    clientOverride?.provider ?? options?.provider ?? "SMMGEN";
  const client = clientOverride ?? getSmmProviderClient(targetProvider);
  const providerServices = await client.getServices();
  const now = new Date();

  const existing = await prisma.service.findMany({
    where: { provider: targetProvider },
    select: {
      id: true,
      providerServiceId: true,
      isProviderAvailable: true,
    },
  });

  const existingByProviderId = new Map(
    existing.map((row) => [row.providerServiceId, row])
  );

  const seenProviderIds = new Set<number>();
  const toCreate: Prisma.ServiceCreateManyInput[] = [];
  const toUpdate: Array<{
    providerServiceId: number;
    data: Prisma.ServiceUpdateInput;
  }> = [];
  let unsupportedCount = 0;

  for (const item of providerServices) {
    if (!Number.isInteger(item.service) || item.service <= 0 || item.service > PG_INT4_MAX) {
      continue;
    }
    if (seenProviderIds.has(item.service)) continue;
    seenProviderIds.add(item.service);

    const normalizedType = normalizeServiceType(item.type);
    const supported = isSupportedServiceType(normalizedType);
    if (!supported) unsupportedCount += 1;

    const pricingUnit = getPricingUnitForType(normalizedType);
    const rate = parseSafeRate(item.rate);
    const minQty = parseSafeQuantity(item.min, 1);
    const maxQty = Math.max(minQty, parseSafeQuantity(item.max, minQty));
    const platform = detectPlatform(item.category, item.name);

    const existingRow = existingByProviderId.get(item.service);

    if (existingRow) {
      // Preserve admin edits: customName, customDescription*, customCategory, customRetailPrice, isActive
      toUpdate.push({
        providerServiceId: item.service,
        data: {
          providerName: item.name,
          providerCategory: item.category,
          type: normalizedType,
          pricingUnit,
          isTypeSupported: supported,
          providerRate: rate,
          minQuantity: minQty,
          maxQuantity: maxQty,
          supportsRefill: Boolean(item.refill),
          supportsCancel: Boolean(item.cancel),
          isProviderAvailable: true,
          ...(supported ? {} : { isActive: false }),
          lastSyncedAt: now,
        },
      });
    } else {
      const shouldActivate = Boolean(options?.activateSupportedNew && supported);
      toCreate.push({
        provider: targetProvider,
        providerServiceId: item.service,
        providerName: item.name,
        platform,
        providerCategory: item.category,
        type: normalizedType,
        pricingUnit,
        isTypeSupported: supported,
        providerRate: rate,
        minQuantity: minQty,
        maxQuantity: maxQty,
        supportsRefill: Boolean(item.refill),
        supportsCancel: Boolean(item.cancel),
        isActive: shouldActivate,
        isProviderAvailable: true,
        lastSyncedAt: now,
      });
    }
  }

  // Bulk-insert new services in chunks of 500
  const CREATE_CHUNK = 500;
  let created = 0;
  for (let i = 0; i < toCreate.length; i += CREATE_CHUNK) {
    const chunk = toCreate.slice(i, i + CREATE_CHUNK);
    const res = await prisma.service.createMany({
      data: chunk,
      skipDuplicates: true,
    });
    created += res.count;
  }

  // Update existing services in concurrent batches of 40
  const UPDATE_BATCH = 40;
  let updated = 0;
  for (let i = 0; i < toUpdate.length; i += UPDATE_BATCH) {
    const batch = toUpdate.slice(i, i + UPDATE_BATCH);
    await Promise.all(
      batch.map((entry) =>
        prisma.service.update({
          where: {
            provider_providerServiceId: {
              provider: targetProvider,
              providerServiceId: entry.providerServiceId,
            },
          },
          data: entry.data,
        })
      )
    );
    updated += batch.length;
  }

  // Mark missing services unavailable ONLY for this provider
  const missingIds = existing
    .filter((row) => !seenProviderIds.has(row.providerServiceId) && row.isProviderAvailable)
    .map((row) => row.providerServiceId);

  let markedUnavailable = 0;
  if (missingIds.length > 0) {
    const res = await prisma.service.updateMany({
      where: {
        provider: targetProvider,
        providerServiceId: { in: missingIds },
      },
      data: {
        isProviderAvailable: false,
      },
    });
    markedUnavailable = res.count;
  }

  await prisma.storeSettings.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      brandName: "Khmer Tech SMM",
      lastProviderSyncAt: now,
    },
    update: {
      lastProviderSyncAt: now,
    },
  });

  return {
    provider: targetProvider,
    mode: client.mode,
    totalFromProvider: providerServices.length,
    created,
    updated,
    markedUnavailable,
    unsupportedCount,
  };
}

export interface ActivateProviderSummary {
  activeProvider: "SMMGEN" | "SMMLARGE";
  deactivatedOtherServices: number;
  flaggedOtherOrders: number;
  activeProviderServices: number;
}

export interface ActivateSmmGenSummary {
  activeProvider: "SMMGEN";
  deactivatedLegacyServices: number;
  flaggedLegacyOrders: number;
  activeSmmGenServices: number;
}

/**
 * Sets the store's primary supplier (`SMMGEN` or `SMMLARGE`) while keeping both
 * SMMGen and SMMLarge services eligible to run simultaneously on the storefront:
 * 1. Updates StoreSettings.activeProvider = targetProvider
 * 2. Retires legacy SMMFollows services from new checkout (isActive = false)
 * 3. Flags any pending, unsubmitted legacy SMMFollows orders for admin review
 */
export async function activateStoreProvider(
  targetProvider: "SMMGEN" | "SMMLARGE"
): Promise<ActivateProviderSummary> {
  const now = new Date();
  const targetLabel = targetProvider === "SMMLARGE" ? "SMMLarge" : "SMMGen";

  const [, deactivatedServices, flaggedOrders, activeProviderServices] =
    await prisma.$transaction([
      prisma.storeSettings.upsert({
        where: { id: "default" },
        create: {
          id: "default",
          brandName: "Khmer Tech SMM",
          activeProvider: targetProvider,
          ...(targetProvider === "SMMGEN" ? { smmgenActivatedAt: now } : {}),
        },
        update: {
          activeProvider: targetProvider,
          ...(targetProvider === "SMMGEN" ? { smmgenActivatedAt: now } : {}),
        },
      }),
      prisma.service.updateMany({
        where: {
          provider: "SMMFOLLOWS",
          isActive: true,
        },
        data: {
          isActive: false,
        },
      }),
      prisma.order.updateMany({
        where: {
          provider: "SMMFOLLOWS",
          providerOrderId: null,
          paymentStatus: { notIn: ["REJECTED", "REFUNDED"] },
          fulfillmentStatus: {
            in: ["AWAITING_PAYMENT", "READY_TO_SUBMIT", "SUBMITTING", "FAILED"],
          },
        },
        data: {
          fulfillmentStatus: "NEEDS_REVIEW",
          needsAdminReview: true,
          reviewReason: `Legacy SMMFollows order was not submitted before activating ${targetLabel}. Review and refund or recreate under an active service — never auto-submit to ${targetLabel}.`,
        },
      }),
      prisma.service.count({
        where: {
          provider: targetProvider,
          isActive: true,
          isProviderAvailable: true,
          isTypeSupported: true,
        },
      }),
    ]);

  return {
    activeProvider: targetProvider,
    deactivatedOtherServices: deactivatedServices.count,
    flaggedOtherOrders: flaggedOrders.count,
    activeProviderServices,
  };
}

/**
 * Activates SMMGen as the active supplier for new orders:
 * 1. Updates StoreSettings.activeProvider = "SMMGEN"
 * 2. Takes all other supplier services out of new checkout (isActive = false)
 * 3. Flags any pending, unsubmitted other-supplier orders for admin review
 */
export async function activateSmmGenProvider(): Promise<ActivateSmmGenSummary> {
  const res = await activateStoreProvider("SMMGEN");
  return {
    activeProvider: "SMMGEN",
    deactivatedLegacyServices: res.deactivatedOtherServices,
    flaggedLegacyOrders: res.flaggedOtherOrders,
    activeSmmGenServices: res.activeProviderServices,
  };
}
