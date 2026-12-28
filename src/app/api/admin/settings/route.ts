import { NextResponse } from "next/server";
import Decimal from "decimal.js";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import {
  getConfiguredSmmMode,
  getSmmGenApiUrl,
  getSmmLargeApiUrl,
  hasBakongApiToken,
  hasSmmFollowsApiKey,
  hasSmmGenApiKey,
  hasSmmLargeApiKey,
  isLiveModeReady,
} from "@/lib/env";
import { recordAdminAction } from "@/lib/audit";
import { normalizeDepositBonusTiers } from "@/lib/deposit-bonus";

const bonusTierSchema = z.object({
  minAmount: z.union([z.string(), z.number()]).refine((v) => {
    try {
      const d = new Decimal(v);
      return d.gte(1) && d.lte(10_000);
    } catch {
      return false;
    }
  }, "Bonus minimum deposit must be between $1 and $10,000"),
  bonusPercent: z.union([z.string(), z.number()]).refine((v) => {
    try {
      const d = new Decimal(v);
      return d.gt(0) && d.lte(100);
    } catch {
      return false;
    }
  }, "Bonus percent must be between 0.01% and 100%"),
});

const updateSettingsSchema = z.object({
  brandName: z.string().trim().min(2).max(80).optional(),
  defaultMarkupPercent: z
    .union([z.string(), z.number()])
    .refine((v) => {
      try {
        const d = new Decimal(v);
        return d.gte(0) && d.lte(1000);
      } catch {
        return false;
      }
    }, "Markup percent must be between 0 and 1000")
    .optional(),
  depositBonusTiers: z.array(bonusTierSchema).max(20).optional(),
  currency: z.string().trim().min(3).max(8).optional(),
  paymentInstructionsEn: z.string().trim().min(5).max(1000).optional(),
  paymentInstructionsKm: z.string().trim().min(5).max(1000).optional(),
  khqrBakongAccountId: z.string().trim().max(80).nullable().optional(),
  khqrMerchantName: z.string().trim().min(2).max(25).optional(),
  khqrMerchantCity: z.string().trim().min(2).max(15).optional(),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const settings = await prisma.storeSettings.upsert({
    where: { id: "default" },
    create: { id: "default", brandName: "Khmer Tech SMM" },
    update: {},
  });

  return NextResponse.json({
    settings: {
      brandName: settings.brandName,
      activeProvider: settings.activeProvider,
      smmgenActivatedAt: settings.smmgenActivatedAt?.toISOString() ?? null,
      defaultMarkupPercent: settings.defaultMarkupPercent.toString(),
      currency: settings.currency,
      paymentInstructionsEn: settings.paymentInstructionsEn,
      paymentInstructionsKm: settings.paymentInstructionsKm,
      khqrBakongAccountId: settings.khqrBakongAccountId ?? "",
      khqrMerchantName: settings.khqrMerchantName,
      khqrMerchantCity: settings.khqrMerchantCity,
      depositBonusTiers: normalizeDepositBonusTiers(settings.depositBonusTiersJson),
      lastProviderSyncAt: settings.lastProviderSyncAt?.toISOString() ?? null,
    },
    providerConfig: {
      mode: getConfiguredSmmMode(),
      apiUrl: getSmmGenApiUrl(),
      hasSmmGenKey: hasSmmGenApiKey(),
      smmLargeApiUrl: getSmmLargeApiUrl(),
      hasSmmLargeKey: hasSmmLargeApiKey(),
      hasLegacySmmFollowsKey: hasSmmFollowsApiKey(),
      hasBakongToken: hasBakongApiToken(),
      liveModeReady: isLiveModeReady(settings.activeProvider),
    },
  });
}

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid settings input." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const normalizedTiers =
    data.depositBonusTiers !== undefined
      ? normalizeDepositBonusTiers(data.depositBonusTiers)
      : undefined;
  const serializedTiersJson =
    normalizedTiers !== undefined
      ? normalizedTiers.length > 0
        ? JSON.stringify(normalizedTiers)
        : null
      : undefined;

  const updated = await prisma.storeSettings.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      brandName: data.brandName ?? "Khmer Tech SMM",
      defaultMarkupPercent:
        data.defaultMarkupPercent !== undefined
          ? new Decimal(data.defaultMarkupPercent).toFixed(4)
          : "35.0000",
      currency: data.currency?.toUpperCase() ?? "USD",
      paymentInstructionsEn: data.paymentInstructionsEn,
      paymentInstructionsKm: data.paymentInstructionsKm,
      ...(serializedTiersJson !== undefined
        ? { depositBonusTiersJson: serializedTiersJson }
        : {}),
    },
    update: {
      ...(data.brandName !== undefined ? { brandName: data.brandName } : {}),
      ...(data.defaultMarkupPercent !== undefined
        ? { defaultMarkupPercent: new Decimal(data.defaultMarkupPercent).toFixed(4) }
        : {}),
      ...(serializedTiersJson !== undefined
        ? { depositBonusTiersJson: serializedTiersJson }
        : {}),
      ...(data.currency !== undefined ? { currency: data.currency.toUpperCase() } : {}),
      ...(data.paymentInstructionsEn !== undefined
        ? { paymentInstructionsEn: data.paymentInstructionsEn }
        : {}),
      ...(data.paymentInstructionsKm !== undefined
        ? { paymentInstructionsKm: data.paymentInstructionsKm }
        : {}),
      ...(data.khqrBakongAccountId !== undefined
        ? { khqrBakongAccountId: data.khqrBakongAccountId || null }
        : {}),
      ...(data.khqrMerchantName !== undefined
        ? { khqrMerchantName: data.khqrMerchantName }
        : {}),
      ...(data.khqrMerchantCity !== undefined
        ? { khqrMerchantCity: data.khqrMerchantCity }
        : {}),
    },
  });

  await recordAdminAction({
    adminId: user.id,
    action: "UPDATE_SETTINGS",
    entityType: "StoreSettings",
    entityId: "default",
    details: {
      brandName: updated.brandName,
      defaultMarkupPercent: updated.defaultMarkupPercent.toString(),
      currency: updated.currency,
      depositBonusTiersCount: normalizeDepositBonusTiers(updated.depositBonusTiersJson).length,
    },
  });

  return NextResponse.json({
    settings: {
      brandName: updated.brandName,
      defaultMarkupPercent: updated.defaultMarkupPercent.toString(),
      currency: updated.currency,
      paymentInstructionsEn: updated.paymentInstructionsEn,
      paymentInstructionsKm: updated.paymentInstructionsKm,
      khqrBakongAccountId: updated.khqrBakongAccountId ?? "",
      khqrMerchantName: updated.khqrMerchantName,
      khqrMerchantCity: updated.khqrMerchantCity,
      depositBonusTiers: normalizeDepositBonusTiers(updated.depositBonusTiersJson),
      lastProviderSyncAt: updated.lastProviderSyncAt?.toISOString() ?? null,
    },
  });
}
