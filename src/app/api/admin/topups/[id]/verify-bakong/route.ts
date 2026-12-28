import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasBakongApiToken } from "@/lib/env";
import { verifyAndCreditKhqrTopUp } from "@/lib/bakong-verify";
import { recordAdminAction } from "@/lib/audit";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const topUp = await prisma.walletTopUp.findUnique({ where: { id } });
  if (!topUp) {
    return NextResponse.json({ error: "Deposit record not found." }, { status: 404 });
  }

  if (!hasBakongApiToken()) {
    return NextResponse.json(
      {
        status: "ERROR",
        paid: false,
        message: "BAKONG_API_TOKEN is not configured in server environment variables.",
      },
      { status: 400 }
    );
  }

  const result = await verifyAndCreditKhqrTopUp(topUp.id, topUp.userId);
  if (result.status === "APPROVED" && result.paid && !result.alreadyCredited) {
    await recordAdminAction({
      adminId: user.id,
      action: "ADMIN_VERIFY_BAKONG_TOPUP",
      entityType: "WalletTopUp",
      entityId: topUp.id,
      details: {
        creditedAmount: result.creditedAmount,
        newBalance: result.walletBalance,
      },
    });
  }

  return NextResponse.json(result);
}
