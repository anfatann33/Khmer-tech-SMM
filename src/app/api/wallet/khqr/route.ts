import Decimal from "decimal.js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { hasBakongApiToken } from "@/lib/env";
import { generateDynamicKhqrWithImage } from "@/lib/khqr";
import { computeDepositBonus, normalizeDepositBonusTiers } from "@/lib/deposit-bonus";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const khqrRequestSchema = z.object({
  amount: z
    .union([z.string(), z.number()])
    .refine((v) => {
      try {
        const d = new Decimal(v);
        return d.gte(1) && d.lte(10_000);
      } catch {
        return false;
      }
    }, "Amount must be between $1 and $10,000"),
});

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`khqr:${user.id}:${ip}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many QR generation requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = khqrRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid amount." },
      { status: 400 }
    );
  }

  const settings = await prisma.storeSettings.upsert({
    where: { id: "default" },
    create: { id: "default", brandName: "Khmer Tech SMM" },
    update: {},
  });

  const configuredAccount = settings.khqrBakongAccountId?.trim() || "";
  const isConfigured = configuredAccount.length > 0;
  const effectiveAccount = isConfigured ? configuredAccount : "khmertech_demo@bkrt";

  const khqr = await generateDynamicKhqrWithImage({
    bakongAccountId: effectiveAccount,
    merchantName: settings.khqrMerchantName || settings.brandName,
    merchantCity: settings.khqrMerchantCity || "Phnom Penh",
    amount: parsed.data.amount,
    currency: settings.currency === "KHR" ? "KHR" : "USD",
    storeLabel: settings.brandName,
    expirationMinutes: 10,
  });

  const bonus = computeDepositBonus(
    khqr.amount,
    normalizeDepositBonusTiers(settings.depositBonusTiersJson)
  );

  const autoVerifyEnabled = isConfigured && hasBakongApiToken();
  let topUpId: string | null = null;

  // When Bakong Open API token is configured, create a tracked pending deposit immediately
  // so 5-second auto-polling can verify the MD5 and credit the wallet automatically!
  if (autoVerifyEnabled) {
    const created = await prisma.walletTopUp.create({
      data: {
        userId: user.id,
        amount: new Decimal(khqr.amount).toFixed(4),
        bonusPercent: bonus.bonusPercent.toFixed(4),
        bonusAmount: bonus.bonusAmount.toFixed(4),
        creditedTotal: bonus.creditedTotal.toFixed(4),
        currency: khqr.currency,
        paymentMethod: "KHQR (Bakong Auto)",
        paymentReference: khqr.billNumber,
        khqrMd5: khqr.md5,
        status: "PENDING_REVIEW",
      },
    });
    topUpId = created.id;
  }

  return NextResponse.json({
    isConfigured,
    autoVerifyEnabled,
    topUpId,
    qrDataUrl: khqr.qrDataUrl,
    billNumber: khqr.billNumber,
    md5: khqr.md5,
    amount: khqr.amount,
    bonusPercent: bonus.bonusPercent.toFixed(2),
    bonusAmount: bonus.bonusAmount.toFixed(4),
    creditedTotal: bonus.creditedTotal.toFixed(4),
    currency: khqr.currency,
    merchantName: khqr.merchantName,
    expiresAt: khqr.expiresAt,
    bakongAccountId: isConfigured ? khqr.bakongAccountId : "Demo Preview (Set Bakong ID in Admin → Settings)",
  });
}
