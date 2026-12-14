import Decimal from "decimal.js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { recordAdminAction } from "@/lib/audit";
import { sendTopUpApprovedEmail } from "@/lib/mailer";

const decisionSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  notes: z.string().trim().max(400).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = decisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid decision." }, { status: 400 });
  }

  const now = new Date();

  if (parsed.data.decision === "REJECT") {
    const updated = await prisma.walletTopUp.updateMany({
      where: { id, status: "PENDING_REVIEW" },
      data: {
        status: "REJECTED",
        reviewedAt: now,
        reviewedById: user.id,
        ...(parsed.data.notes ? { notes: parsed.data.notes } : {}),
      },
    });
    if (updated.count === 0) {
      return NextResponse.json(
        { error: "Top-up request not found or already reviewed." },
        { status: 409 }
      );
    }

    await recordAdminAction({
      adminId: user.id,
      action: "REJECT_WALLET_TOPUP",
      entityType: "WalletTopUp",
      entityId: id,
    });

    return NextResponse.json({ ok: true, status: "REJECTED" });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.walletTopUp.findUnique({ where: { id } });
      if (!existing || existing.status !== "PENDING_REVIEW") {
        throw new Error("ALREADY_REVIEWED");
      }

      const claimed = await tx.walletTopUp.updateMany({
        where: { id, status: "PENDING_REVIEW" },
        data: {
          status: "APPROVED",
          reviewedAt: now,
          reviewedById: user.id,
          ...(parsed.data.notes ? { notes: parsed.data.notes } : {}),
        },
      });
      if (claimed.count === 0) {
        throw new Error("ALREADY_REVIEWED");
      }

      const creditAmount =
        new Decimal(existing.creditedTotal.toString()).gt(0)
          ? existing.creditedTotal
          : existing.amount;

      const creditedUser = await tx.user.update({
        where: { id: existing.userId },
        data: {
          walletBalance: { increment: creditAmount },
        },
        select: { walletBalance: true, email: true },
      });

      return {
        amount: existing.amount.toString(),
        bonusAmount: existing.bonusAmount.toString(),
        creditedAmount: creditAmount.toString(),
        currency: existing.currency,
        newBalance: creditedUser.walletBalance.toString(),
        email: creditedUser.email,
      };
    });

    await recordAdminAction({
      adminId: user.id,
      action: "APPROVE_WALLET_TOPUP",
      entityType: "WalletTopUp",
      entityId: id,
      details: {
        amount: result.amount,
        bonusAmount: result.bonusAmount,
        creditedAmount: result.creditedAmount,
        newBalance: result.newBalance,
      },
    });

    if (result.email) {
      const settings = await prisma.storeSettings.findUnique({ where: { id: "default" } });
      const bonusDec = new Decimal(result.bonusAmount || 0);
      const displayAmount = bonusDec.gt(0)
        ? `${result.creditedAmount} (incl. +${bonusDec.toFixed(2)} bonus)`
        : result.creditedAmount;
      void sendTopUpApprovedEmail({
        to: result.email,
        brandName: settings?.brandName || "Khmer Tech SMM",
        amount: displayAmount,
        currency: result.currency,
        newBalance: result.newBalance,
      });
    }

    return NextResponse.json({
      ok: true,
      status: "APPROVED",
      amount: result.amount,
      bonusAmount: result.bonusAmount,
      creditedAmount: result.creditedAmount,
      newBalance: result.newBalance,
    });
  } catch (err) {
    if (err instanceof Error && err.message === "ALREADY_REVIEWED") {
      return NextResponse.json(
        { error: "Top-up request not found or already reviewed." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: "Failed to approve top-up." }, { status: 500 });
  }
}
