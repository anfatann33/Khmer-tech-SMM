import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { computeRetailUnitPrice } from "@/lib/pricing";

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [settings, services] = await Promise.all([
    prisma.storeSettings.upsert({
      where: { id: "default" },
      create: { id: "default", brandName: "Khmer Tech SMM" },
      update: {},
    }),
    prisma.service.findMany({
      orderBy: [{ isActive: "desc" }, { platform: "asc" }, { providerServiceId: "asc" }],
    }),
  ]);

  return NextResponse.json({
    defaultMarkupPercent: settings.defaultMarkupPercent.toString(),
    currency: settings.currency,
    services: services.map((s) => ({
      id: s.id,
      provider: s.provider,
      providerServiceId: s.providerServiceId,
      providerName: s.providerName,
      customName: s.customName,
      customDescriptionEn: s.customDescriptionEn,
      customDescriptionKm: s.customDescriptionKm,
      platform: s.platform,
      providerCategory: s.providerCategory,
      customCategory: s.customCategory,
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
      lastSyncedAt: s.lastSyncedAt?.toISOString() ?? null,
    })),
  });
}
