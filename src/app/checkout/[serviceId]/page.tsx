import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { getServerI18n } from "@/lib/i18n/server";
import { serializePublicService } from "@/lib/serializers";
import { CheckoutClient } from "@/components/CheckoutClient";

export const dynamic = "force-dynamic";

export default async function CheckoutPage(props: {
  params: Promise<{ serviceId: string }>;
}) {
  const { serviceId } = await props.params;
  const [{ locale, t }, user, settings] = await Promise.all([
    getServerI18n(),
    getSessionUser(),
    prisma.storeSettings.upsert({
      where: { id: "default" },
      create: { id: "default", brandName: "Khmer Tech SMM" },
      update: {},
    }),
  ]);

  const numericId = /^\d+$/.test(serviceId) ? Number.parseInt(serviceId, 10) : null;
  const service = numericId
    ? await prisma.service.findUnique({
        where: {
          provider_providerServiceId: {
            provider: settings.activeProvider,
            providerServiceId: numericId,
          },
        },
      })
    : await prisma.service.findUnique({ where: { id: serviceId } });

  if (
    !service ||
    service.provider !== settings.activeProvider ||
    !service.isActive ||
    !service.isProviderAvailable ||
    !service.isTypeSupported
  ) {
    notFound();
  }

  const publicService = serializePublicService(service, settings);
  const paymentInstructions =
    locale === "km" ? settings.paymentInstructionsKm : settings.paymentInstructionsEn;

  return (
    <CheckoutClient
      service={publicService}
      paymentInstructions={paymentInstructions}
      isAuthenticated={Boolean(user)}
      locale={locale}
      t={t}
    />
  );
}
