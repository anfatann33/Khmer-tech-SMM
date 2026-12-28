import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const topUps = await prisma.walletTopUp.findMany({
    include: {
      user: { select: { name: true, email: true, walletBalance: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return NextResponse.json({
    topUps: topUps.map((t) => ({
      id: t.id,
      userId: t.userId,
      customerName: t.user.name,
      customerEmail: t.user.email,
      currentWalletBalance: t.user.walletBalance.toString(),
      amount: t.amount.toString(),
      bonusPercent: t.bonusPercent.toString(),
      bonusAmount: t.bonusAmount.toString(),
      creditedTotal:
        Number(t.creditedTotal) > 0 ? t.creditedTotal.toString() : t.amount.toString(),
      currency: t.currency,
      paymentMethod: t.paymentMethod,
      paymentReference: t.paymentReference,
      hasKhqrMd5: Boolean(t.khqrMd5),
      notes: t.notes,
      status: t.status,
      createdAt: t.createdAt.toISOString(),
      reviewedAt: t.reviewedAt?.toISOString() ?? null,
    })),
  });
}
