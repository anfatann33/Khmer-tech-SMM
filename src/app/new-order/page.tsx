import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { getStorefrontProviders } from "@/lib/env";
import { getServerI18n } from "@/lib/i18n/server";
import { serializePublicService } from "@/lib/serializers";
import { ensureRecommendedServicesApplied } from "@/lib/recommended-services";
import { NewOrderClient } from "@/components/NewOrderClient";

export const dynamic = "force-dynamic";

export default async function NewOrderPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login?callbackUrl=/new-order");
  }

  await ensureRecommendedServicesApplied();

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
    orderBy: [{ providerCategory: "asc" }, { providerServiceId: "asc" }],
  });

  return (
    <NewOrderClient
      services={services
        .map((s) => serializePublicService(s, settings))
        .sort((a, b) => {
          const aRec = /\(recomend\)$/i.test(a.name) ? 0 : 1;
          const bRec = /\(recomend\)$/i.test(b.name) ? 0 : 1;
          return aRec - bRec;
        })}
      walletBalance={dbUser.walletBalance.toString()}
      currency={settings.currency}
      paymentInstructions={
        locale === "km" ? settings.paymentInstructionsKm : settings.paymentInstructionsEn
      }
      locale={locale}
    />
  );
}
