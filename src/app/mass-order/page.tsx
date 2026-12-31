import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { getStorefrontProviders } from "@/lib/env";
import { getServerI18n } from "@/lib/i18n/server";
import { serializePublicService } from "@/lib/serializers";
import { MassOrderClient } from "@/components/MassOrderClient";

export const dynamic = "force-dynamic";

export default async function MassOrderPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login?callbackUrl=/mass-order");
  }

  const [{ locale }, settings, dbUser] = await Promise.all([
    getServerI18n(),
    prisma.storeSettings.upsert({
      where: { id: "default" },
      create: { id: "default", brandName: "Khmer Tech SMM" },
      update: {},
    }),
    prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { walletBalance: true },
    }),
  ]);

  const services = await prisma.service.findMany({
    where: {
      provider: { in: getStorefrontProviders(settings.activeProvider) },
      isActive: true,
      isProviderAvailable: true,
      isTypeSupported: true,
    },
    orderBy: [{ providerServiceId: "asc" }],
  });

  // Ensure primary activeProvider appears last so MassOrderClient's Map prefers it if both share an ID
  const sortedForMass = [...services].sort((a, b) => {
    const aPrimary = a.provider === settings.activeProvider ? 1 : 0;
    const bPrimary = b.provider === settings.activeProvider ? 1 : 0;
    return aPrimary - bPrimary;
  });

  return (
    <MassOrderClient
      services={sortedForMass.map((s) => serializePublicService(s, settings))}
      walletBalance={dbUser.walletBalance.toString()}
      currency={settings.currency}
      locale={locale}
    />
  );
}
