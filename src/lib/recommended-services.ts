import { prisma } from "@/lib/prisma";
import { hasSmmGenApiKey, safeLog, sanitizeMessage } from "@/lib/env";
import { getSmmProviderClient } from "@/lib/smmfollows/client";
import { syncCatalogFromProvider } from "@/lib/catalog-sync";
import { recordAdminAction } from "@/lib/audit";

/**
 * Curated SMMGen Follower & Views service IDs across Facebook, TikTok, YouTube,
 * and Instagram selected for refill/non-drop quality, speed, practical minimums,
 * and competitive wholesale rates.
 */
export const RECOMMENDED_SMMGEN_SERVICE_IDS = [
  // Facebook Followers & Video/Reels Views
  16215, 15639, 19338, 16109, 16627, 9766,
  // TikTok Followers & Video Views
  16396, 16979, 16305, 16029, 17069, 17012,
  // YouTube Subscribers & Views (min <= 500, Refill / Non-Drop)
  15225, 12988, 15287, 13420, 13474,
  // Instagram Followers & Video/Reels Views
  9288, 15508, 14469, 7925, 8149, 12897,
] as const;

const globalForRecommended = globalThis as unknown as {
  applyRecommendedPromise?: Promise<ApplyRecommendedResult> | null;
};

export interface ApplyRecommendedResult {
  appliedCount: number;
  syncedCatalog: boolean;
  serviceIds: number[];
}

function appendRecomendRemark(name: string): string {
  const cleaned = name
    .replace(/\s*\((?:recomend|recommend)\)\s*$/i, "")
    .trim();
  return `${cleaned} (Recomend)`;
}

/**
 * Publishes the curated SMMGen Follower & Views services (importing them from
 * SMMGen first if missing) and appends "(Recomend)" at the end of each name.
 */
export async function applyRecommendedSmmGenServices(options?: {
  adminId?: string;
}): Promise<ApplyRecommendedResult> {
  if (globalForRecommended.applyRecommendedPromise) {
    return globalForRecommended.applyRecommendedPromise;
  }

  const run = async (): Promise<ApplyRecommendedResult> => {
    const targetIds = [...RECOMMENDED_SMMGEN_SERVICE_IDS];
    let rows = await prisma.service.findMany({
      where: {
        provider: "SMMGEN",
        providerServiceId: { in: targetIds },
      },
      select: {
        id: true,
        providerServiceId: true,
        providerName: true,
        customName: true,
        isProviderAvailable: true,
        isTypeSupported: true,
      },
    });

    let syncedCatalog = false;
    if (rows.length < targetIds.length && hasSmmGenApiKey()) {
      const client = getSmmProviderClient("SMMGEN", "LIVE");
      await syncCatalogFromProvider(client, {
        provider: "SMMGEN",
        activateSupportedNew: false,
      });
      syncedCatalog = true;
      rows = await prisma.service.findMany({
        where: {
          provider: "SMMGEN",
          providerServiceId: { in: targetIds },
        },
        select: {
          id: true,
          providerServiceId: true,
          providerName: true,
          customName: true,
          isProviderAvailable: true,
          isTypeSupported: true,
        },
      });
    }

    const eligible = rows.filter((r) => r.isProviderAvailable && r.isTypeSupported);
    for (const svc of eligible) {
      const baseName = (svc.customName || svc.providerName).trim();
      await prisma.service.update({
        where: { id: svc.id },
        data: {
          isActive: true,
          customName: appendRecomendRemark(baseName),
        },
      });
    }

    if (eligible.length > 0) {
      await prisma.storeSettings.upsert({
        where: { id: "default" },
        create: {
          id: "default",
          brandName: "Khmer Tech SMM",
          recommendedAppliedAt: new Date(),
        },
        update: {
          recommendedAppliedAt: new Date(),
        },
      });
    }

    const appliedIds = eligible.map((s) => s.providerServiceId);
    if (options?.adminId) {
      await recordAdminAction({
        adminId: options.adminId,
        action: "PUBLISH_RECOMMENDED_SERVICES",
        entityType: "Service",
        details: {
          appliedCount: eligible.length,
          syncedCatalog,
          serviceIds: appliedIds,
        },
      });
    }

    safeLog("info", "recommended_services_applied", {
      appliedCount: eligible.length,
      syncedCatalog,
    });

    return {
      appliedCount: eligible.length,
      syncedCatalog,
      serviceIds: appliedIds,
    };
  };

  globalForRecommended.applyRecommendedPromise = run().finally(() => {
    globalForRecommended.applyRecommendedPromise = null;
  });

  return globalForRecommended.applyRecommendedPromise;
}

/**
 * One-time automatic hook used on storefront/admin load after deployment:
 * publishes curated SMMGen Followers & Views with "(Recomend)" once when
 * SMMGen is active and recommendedAppliedAt is still null.
 */
export async function ensureRecommendedServicesApplied(): Promise<void> {
  try {
    const settings = await prisma.storeSettings.findUnique({
      where: { id: "default" },
      select: { activeProvider: true, recommendedAppliedAt: true },
    });
    if (!settings || settings.activeProvider !== "SMMGEN" || settings.recommendedAppliedAt) {
      return;
    }
    if (!hasSmmGenApiKey()) return;

    await applyRecommendedSmmGenServices();
  } catch (err) {
    safeLog("warn", "auto_recommended_services_failed", {
      error: sanitizeMessage(err),
    });
  }
}
