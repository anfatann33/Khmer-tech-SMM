import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStorefrontProviders } from "@/lib/env";
import { serializePublicService } from "@/lib/serializers";
import { maybeAutoSyncCatalog } from "@/lib/auto-sync";

export async function GET(request: Request) {
  maybeAutoSyncCatalog();
  const { searchParams } = new URL(request.url);
  const platform = searchParams.get("platform")?.trim();
  const category = searchParams.get("category")?.trim();
  const q = searchParams.get("q")?.trim();

  const settings = await prisma.storeSettings.upsert({
    where: { id: "default" },
    create: { id: "default", brandName: "Khmer Tech SMM" },
    update: {},
  });

  const services = await prisma.service.findMany({
    where: {
      provider: { in: getStorefrontProviders(settings.activeProvider) },
      isActive: true,
      isProviderAvailable: true,
      isTypeSupported: true,
      ...(platform && platform !== "ALL" ? { platform } : {}),
      ...(category && category !== "ALL"
        ? {
            OR: [{ customCategory: category }, { providerCategory: category }],
          }
        : {}),
      ...(q
        ? {
            OR: [
              ...(/^\d+$/.test(q) ? [{ providerServiceId: Number.parseInt(q, 10) }] : []),
              { customName: { contains: q, mode: "insensitive" } },
              { providerName: { contains: q, mode: "insensitive" } },
              { customDescriptionEn: { contains: q, mode: "insensitive" } },
              { customDescriptionKm: { contains: q, mode: "insensitive" } },
              { providerCategory: { contains: q, mode: "insensitive" } },
              { platform: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ platform: "asc" }, { providerCategory: "asc" }, { providerServiceId: "asc" }],
  });

  return NextResponse.json({
    services: services.map((s) => serializePublicService(s, settings)),
  });
}
