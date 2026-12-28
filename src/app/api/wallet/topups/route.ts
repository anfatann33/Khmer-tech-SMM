import Decimal from "decimal.js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { hasBakongApiToken } from "@/lib/env";
import { verifyAndCreditKhqrTopUp } from "@/lib/bakong-verify";
import { computeDepositBonus, normalizeDepositBonusTiers } from "@/lib/deposit-bonus";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const topUpSchema = z.object({
  amount: z
    .union([z.string(), z.number()])
    .refine((v) => {
      try {
        const d = new Decimal(v);
        return d.gte(1) && d.lte(10_000);
      } catch {
        return false;
      }
    }, "Deposit amount must be between $1 and $10,000"),
  paymentMethod: z.string().trim().min(2).max(80).default("ABA Pay / KHQR"),
  paymentReference: z
    .string()
    .trim()
    .min(3, "Please enter your payment transaction reference")
    .max(120),
  khqrMd5: z.string().trim().max(64).optional(),
  notes: z.string().trim().max(400).optional(),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [dbUser, topUps] = await Promise.all([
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

  return NextResponse.json({
    walletBalance: dbUser.walletBalance.toString(),
    topUps: topUps.map((t) => ({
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
    })),
  });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`topup:${user.id}:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many deposit requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = topUpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid deposit request." },
      { status: 400 }
    );
  }

  const settings = await prisma.storeSettings.upsert({
    where: { id: "default" },
    create: { id: "default", brandName: "Khmer Tech SMM" },
    update: {},
  });

  const amount = new Decimal(parsed.data.amount).toFixed(4);
  const bonus = computeDepositBonus(
    amount,
    normalizeDepositBonusTiers(settings.depositBonusTiersJson)
  );
  const created = await prisma.walletTopUp.create({
    data: {
      userId: user.id,
      amount,
      bonusPercent: bonus.bonusPercent.toFixed(4),
      bonusAmount: bonus.bonusAmount.toFixed(4),
      creditedTotal: bonus.creditedTotal.toFixed(4),
      currency: settings.currency,
      paymentMethod: parsed.data.paymentMethod,
      paymentReference: parsed.data.paymentReference,
      khqrMd5: parsed.data.khqrMd5 || null,
      notes: parsed.data.notes || null,
      status: "PENDING_REVIEW",
    },
  });

  let finalStatus = created.status;
  let walletBalance: string | undefined;

  if (parsed.data.khqrMd5 && hasBakongApiToken()) {
    const verify = await verifyAndCreditKhqrTopUp(created.id, user.id);
    if (verify.status === "APPROVED" && verify.paid) {
      finalStatus = "APPROVED";
      walletBalance = verify.walletBalance;
    }
  }

  return NextResponse.json(
    {
      walletBalance,
      topUp: {
        id: created.id,
        amount: created.amount.toString(),
        bonusPercent: created.bonusPercent.toString(),
        bonusAmount: created.bonusAmount.toString(),
        creditedTotal: created.creditedTotal.toString(),
        currency: created.currency,
        paymentMethod: created.paymentMethod,
        paymentReference: created.paymentReference,
        notes: created.notes,
        status: finalStatus,
        createdAt: created.createdAt.toISOString(),
      },
    },
    { status: 201 }
  );
}
