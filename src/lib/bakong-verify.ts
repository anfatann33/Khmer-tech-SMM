import Decimal from "decimal.js";
import { prisma } from "@/lib/prisma";
import { safeLog } from "@/lib/env";
import { sendTopUpApprovedEmail } from "@/lib/mailer";
import {
  checkBakongTransactionByMd5,
  type BakongClientOptions,
} from "@/lib/bakong";

export interface VerifyTopUpResult {
  status: "PENDING" | "APPROVED" | "REJECTED" | "ERROR";
  paid: boolean;
  alreadyCredited?: boolean;
  creditedAmount?: string;
  currency?: string;
  walletBalance?: string;
  message?: string;
}

/**
 * Checks Bakong Open API for a pending KHQR WalletTopUp and atomically credits
 * the customer's walletBalance if the payment is confirmed and matches expected
 * recipient account, currency, and amount.
 */
export async function verifyAndCreditKhqrTopUp(
  topUpId: string,
  userId: string,
  bakongOptions?: BakongClientOptions
): Promise<VerifyTopUpResult> {
  const topUp = await prisma.walletTopUp.findUnique({
    where: { id: topUpId },
  });

  if (!topUp || topUp.userId !== userId) {
    return { status: "ERROR", paid: false, message: "Deposit record not found." };
  }

  if (topUp.status === "APPROVED") {
    const u = await prisma.user.findUnique({
      where: { id: userId },
      select: { walletBalance: true },
    });
    return {
      status: "APPROVED",
      paid: true,
      alreadyCredited: true,
      creditedAmount: topUp.amount.toString(),
      currency: topUp.currency,
      walletBalance: u?.walletBalance.toString(),
    };
  }

  if (topUp.status === "REJECTED") {
    return { status: "REJECTED", paid: false, message: "Deposit was rejected." };
  }

  if (!topUp.khqrMd5) {
    return {
      status: "ERROR",
      paid: false,
      message: "This deposit does not have a KHQR MD5 hash for auto-verification.",
    };
  }

  const check = await checkBakongTransactionByMd5(topUp.khqrMd5, bakongOptions);
  if (!check.paid) {
    if (check.reason === "NOT_FOUND") {
      return { status: "PENDING", paid: false, message: "Waiting for payment..." };
    }
    return {
      status: "ERROR",
      paid: false,
      message: check.message || "Could not verify payment with Bakong.",
    };
  }

  // Validate recipient account, currency, and paid amount before crediting
  const settings = await prisma.storeSettings.findUnique({ where: { id: "default" } });
  const expectedAccount = (settings?.khqrBakongAccountId || "").trim().toLowerCase();
  const tx = check.transaction;

  if (
    expectedAccount &&
    tx.toAccountId &&
    tx.toAccountId.trim().toLowerCase() !== expectedAccount
  ) {
    safeLog("warn", "bakong_recipient_mismatch", {
      topUpId,
      expectedAccount,
      actualAccount: tx.toAccountId,
    });
    return {
      status: "ERROR",
      paid: false,
      message: "Payment recipient does not match store Bakong account.",
    };
  }

  if (
    tx.currency &&
    tx.currency.trim().toUpperCase() !== topUp.currency.trim().toUpperCase()
  ) {
    return {
      status: "ERROR",
      paid: false,
      message: `Currency mismatch: expected ${topUp.currency}, received ${tx.currency}.`,
    };
  }

  const paidAmount = new Decimal(tx.amount ?? 0);
  const expectedAmount = new Decimal(topUp.amount.toString());
  if (paidAmount.lt(expectedAmount)) {
    return {
      status: "ERROR",
      paid: false,
      message: `Paid amount (${paidAmount.toFixed(2)}) is less than requested (${expectedAmount.toFixed(2)}).`,
    };
  }

  // Atomic claim + wallet credit (prevents double-credit on concurrent polls!)
  const credited = await prisma.$transaction(async (txDb) => {
    const claimed = await txDb.walletTopUp.updateMany({
      where: {
        id: topUp.id,
        status: "PENDING_REVIEW",
      },
      data: {
        status: "APPROVED",
        reviewedAt: new Date(),
        notes: tx.hash
          ? `Auto-verified via Bakong Open API (tx ${tx.hash.slice(0, 16)})`
          : "Auto-verified via Bakong Open API",
      },
    });

    if (claimed.count === 0) {
      const existingUser = await txDb.user.findUniqueOrThrow({
        where: { id: userId },
        select: { walletBalance: true },
      });
      return {
        alreadyCredited: true,
        walletBalance: existingUser.walletBalance.toString(),
        email: null as string | null,
      };
    }

    const creditAmount =
      new Decimal(topUp.creditedTotal.toString()).gt(0)
        ? topUp.creditedTotal
        : topUp.amount;

    const updatedUser = await txDb.user.update({
      where: { id: userId },
      data: {
        walletBalance: { increment: creditAmount },
      },
      select: { walletBalance: true, email: true },
    });

    return {
      alreadyCredited: false,
      creditedAmount: creditAmount.toString(),
      bonusAmount: topUp.bonusAmount.toString(),
      walletBalance: updatedUser.walletBalance.toString(),
      email: updatedUser.email,
    };
  });

  if (!credited.alreadyCredited) {
    safeLog("info", "bakong_topup_auto_credited", {
      topUpId: topUp.id,
      amount: topUp.amount.toString(),
      bonusAmount: topUp.bonusAmount.toString(),
      creditedAmount: credited.creditedAmount,
      currency: topUp.currency,
    });
    if (credited.email) {
      const creditedAmountStr = credited.creditedAmount ?? topUp.amount.toString();
      const bonusDec = new Decimal(credited.bonusAmount || 0);
      const displayAmount = bonusDec.gt(0)
        ? `${creditedAmountStr} (incl. +${bonusDec.toFixed(2)} bonus)`
        : creditedAmountStr;
      void sendTopUpApprovedEmail({
        to: credited.email,
        brandName: settings?.brandName || "Khmer Tech SMM",
        amount: displayAmount,
        currency: topUp.currency,
        newBalance: credited.walletBalance,
      });
    }
  }

  return {
    status: "APPROVED",
    paid: true,
    alreadyCredited: credited.alreadyCredited,
    creditedAmount: credited.creditedAmount ?? topUp.amount.toString(),
    currency: topUp.currency,
    walletBalance: credited.walletBalance,
    message: "Payment confirmed! Your wallet has been credited automatically.",
  };
}
