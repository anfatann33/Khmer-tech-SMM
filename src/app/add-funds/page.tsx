import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { getServerI18n } from "@/lib/i18n/server";
import { normalizeDepositBonusTiers } from "@/lib/deposit-bonus";
import { AddFundsClient } from "@/components/AddFundsClient";

export const dynamic = "force-dynamic";

export default async function AddFundsPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login?callbackUrl=/add-funds");
  }

  const [{ locale }, settings, dbUser, topUps] = await Promise.all([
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
    prisma.walletTopUp.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  return (
    <AddFundsClient
      walletBalance={dbUser.walletBalance.toString()}
      currency={settings.currency}
      depositBonusTiers={normalizeDepositBonusTiers(settings.depositBonusTiersJson)}
      paymentInstructions={
        locale === "km" ? settings.paymentInstructionsKm : settings.paymentInstructionsEn
      }
      initialTopUps={topUps.map((t) => ({
        id: t.id,
        amount: t.amount.toString(),
        bonusPercent: t.bonusPercent.toString(),
        bonusAmount: t.bonusAmount.toString(),
        creditedTotal:
          Number(t.creditedTotal) > 0 ? t.creditedTotal.toString() : t.amount.toString(),
        currency: t.currency,
        paymentMethod: t.paymentMethod,
        paymentReference: t.paymentReference,
        notes: t.notes,
        status: t.status,
        createdAt: t.createdAt.toISOString(),
        reviewedAt: t.reviewedAt?.toISOString() ?? null,
      }))}
      locale={locale}
    />
  );
}
