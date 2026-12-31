import { prisma } from "@/lib/prisma";
import {
  getStorefrontProviders,
  hasProviderApiKey,
  safeLog,
  sanitizeMessage,
} from "@/lib/env";
import { getSmmProviderClient } from "@/lib/smmfollows/client";
import { syncCatalogFromProvider } from "@/lib/catalog-sync";

const AUTO_SYNC_INTERVAL_MS = 60 * 60 * 1000; // 60 minutes

const globalForAutoSync = globalThis as unknown as {
  autoSyncInFlight?: boolean;
  lastAutoSyncCheckAt?: number;
};

/**
 * Triggers a non-blocking background catalog refresh from the active provider
 * whenever the catalog hasn't been synced in the last 60 minutes.
 * Preserves all admin edits (custom names, custom retail prices, published state)
 * and never slows down customer requests.
 */
export function maybeAutoSyncCatalog(): void {
  const now = Date.now();
  if (globalForAutoSync.autoSyncInFlight) return;
  // Avoid even querying StoreSettings more than once per 5 minutes
  if (
    globalForAutoSync.lastAutoSyncCheckAt &&
    now - globalForAutoSync.lastAutoSyncCheckAt < 5 * 60 * 1000
  ) {
    return;
  }
  globalForAutoSync.lastAutoSyncCheckAt = now;

  void (async () => {
    try {
      const settings = await prisma.storeSettings.findUnique({
        where: { id: "default" },
        select: { activeProvider: true, lastProviderSyncAt: true },
      });
      if (!settings) return;

      const providersToSync = getStorefrontProviders(settings.activeProvider).filter((p) =>
        hasProviderApiKey(p)
      );
      if (providersToSync.length === 0) return;

      const lastSyncMs = settings.lastProviderSyncAt?.getTime() ?? 0;
      if (Date.now() - lastSyncMs < AUTO_SYNC_INTERVAL_MS) return;

      globalForAutoSync.autoSyncInFlight = true;
      for (const provider of providersToSync) {
        const client = getSmmProviderClient(provider, "LIVE");
        const summary = await syncCatalogFromProvider(client, {
          provider,
          activateSupportedNew: false,
        });

        safeLog("info", "auto_catalog_sync_completed", {
          provider: summary.provider,
          totalFromProvider: summary.totalFromProvider,
          created: summary.created,
          updated: summary.updated,
          markedUnavailable: summary.markedUnavailable,
        });
      }
    } catch (err) {
      safeLog("warn", "auto_catalog_sync_failed", {
        error: sanitizeMessage(err),
      });
    } finally {
      globalForAutoSync.autoSyncInFlight = false;
    }
  })();
}
