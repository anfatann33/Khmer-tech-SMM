import crypto from "node:crypto";
import Decimal from "decimal.js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { getConfiguredSmmMode, getStorefrontProviders } from "@/lib/env";
import { computeOrderTotal, computeRetailUnitPrice } from "@/lib/pricing";
import { submitOrderToProvider } from "@/lib/fulfillment";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { serializeCustomerOrder } from "@/lib/serializers";

const massOrderSchema = z.object({
  checkoutToken: z.string().trim().min(8).max(120),
  lines: z.string().trim().min(3).max(20_000),
});

function generateOrderNumber(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `KT-${y}${m}${d}-${rand}`;
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`mass-order:${user.id}:${ip}`, 8, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many mass order requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = massOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please enter at least one valid mass order line." },
      { status: 400 }
    );
  }

  const rawLines = parsed.data.lines
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length === 0 || rawLines.length > 50) {
    return NextResponse.json(
      { error: "Mass order supports between 1 and 50 lines per submission." },
      { status: 400 }
    );
  }

  const settings = await prisma.storeSettings.upsert({
    where: { id: "default" },
    create: { id: "default", brandName: "Khmer Tech SMM" },
    update: {},
  });

  const activeServices = await prisma.service.findMany({
    where: {
      provider: { in: getStorefrontProviders(settings.activeProvider) },
      isActive: true,
      isProviderAvailable: true,
      isTypeSupported: true,
    },
  });

  const sortedForMap = [...activeServices].sort((a, b) => {
    const aPrimary = a.provider === settings.activeProvider ? 1 : 0;
    const bPrimary = b.provider === settings.activeProvider ? 1 : 0;
    return aPrimary - bPrimary;
  });
  const serviceByNumber = new Map(
    sortedForMap.map((s) => [s.providerServiceId, s])
  );

  const prepared: Array<{
    lineNumber: number;
    service: (typeof activeServices)[number];
    link: string;
    quantity: number;
    unitRetail: Decimal;
    retailTotal: Decimal;
    wholesaleTotal: Decimal;
  }> = [];

  let grandTotal = new Decimal(0);

  for (let i = 0; i < rawLines.length; i++) {
    const lineNum = i + 1;
    const parts = rawLines[i].split("|").map((p) => p.trim());
    if (parts.length < 3) {
      return NextResponse.json(
        {
          error: `Line ${lineNum}: Expected format "service_id | link | quantity".`,
        },
        { status: 400 }
      );
    }

    const serviceNum = Number.parseInt(parts[0], 10);
    const link = parts[1];
    const quantity = Number.parseInt(parts[2], 10);

    const svc = serviceByNumber.get(serviceNum);
    if (!svc) {
      return NextResponse.json(
        {
          error: `Line ${lineNum}: Service #${parts[0]} is not active or does not exist.`,
        },
        { status: 400 }
      );
    }

    if (svc.type !== "Default" && svc.type !== "Package") {
      return NextResponse.json(
        {
          error: `Line ${lineNum}: Service #${serviceNum} (${svc.type}) is not supported in Mass Order.`,
        },
        { status: 400 }
      );
    }

    if (!link.startsWith("http://") && !link.startsWith("https://")) {
      return NextResponse.json(
        { error: `Line ${lineNum}: Link must start with http:// or https://.` },
        { status: 400 }
      );
    }

    const effQty = svc.type === "Package" ? 1 : quantity;
    if (!Number.isInteger(effQty) || effQty < svc.minQuantity || effQty > svc.maxQuantity) {
      return NextResponse.json(
        {
          error: `Line ${lineNum}: Quantity must be between ${svc.minQuantity} and ${svc.maxQuantity}.`,
        },
        { status: 400 }
      );
    }

    const unitRetail = computeRetailUnitPrice({
      providerRate: svc.providerRate.toString(),
      defaultMarkupPercent: settings.defaultMarkupPercent.toString(),
      customRetailPrice: svc.customRetailPrice?.toString() ?? null,
    });
    const retailTotal = computeOrderTotal({
      unitPrice: unitRetail,
      quantity: effQty,
      pricingUnit: svc.pricingUnit,
    });
    const wholesaleTotal = computeOrderTotal({
      unitPrice: svc.providerRate.toString(),
      quantity: effQty,
      pricingUnit: svc.pricingUnit,
    });

    grandTotal = grandTotal.plus(retailTotal);
    prepared.push({
      lineNumber: lineNum,
      service: svc,
      link,
      quantity: effQty,
      unitRetail,
      retailTotal,
      wholesaleTotal,
    });
  }

  try {
    const createdOrders = await prisma.$transaction(async (tx) => {
      const deducted = await tx.user.updateMany({
        where: {
          id: user.id,
          walletBalance: { gte: grandTotal.toFixed(4) },
        },
        data: {
          walletBalance: { decrement: grandTotal.toFixed(4) },
        },
      });

      if (deducted.count === 0) {
        throw new Error("INSUFFICIENT_WALLET");
      }

      const out = [];
      for (const item of prepared) {
        const orderNumber = generateOrderNumber();
        const ord = await tx.order.create({
          data: {
            orderNumber,
            checkoutToken: `${parsed.data.checkoutToken}_L${item.lineNumber}`,
            userId: user.id,
            serviceId: item.service.id,
            serviceNameSnapshot: item.service.customName || item.service.providerName,
            serviceTypeSnapshot: item.service.type,
            pricingUnitSnapshot: item.service.pricingUnit,
            unitRetailPriceSnapshot: item.unitRetail.toFixed(6),
            unitWholesalePriceSnapshot: item.service.providerRate.toString(),
            retailTotal: item.retailTotal.toFixed(4),
            estimatedWholesaleTotal: item.wholesaleTotal.toFixed(4),
            currency: settings.currency,
            supportsRefillSnapshot: item.service.supportsRefill,
            supportsCancelSnapshot: item.service.supportsCancel,
            targetLink: item.link,
            quantity: item.quantity,
            paymentStatus: "CONFIRMED",
            paymentMethod: "Wallet Balance",
            paymentReference: `MASS-${orderNumber}`,
            paymentReviewedAt: new Date(),
            provider: item.service.provider,
            fulfillmentStatus: "READY_TO_SUBMIT",
            providerMode: getConfiguredSmmMode(),
          },
        });
        out.push(ord);
      }
      return out;
    });

    const submitted = [];
    for (const ord of createdOrders) {
      const res = await submitOrderToProvider(ord.id);
      submitted.push(serializeCustomerOrder(res.order));
    }

    return NextResponse.json(
      {
        ok: true,
        count: submitted.length,
        totalCharged: grandTotal.toFixed(4),
        currency: settings.currency,
        orders: submitted,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof Error && err.message === "INSUFFICIENT_WALLET") {
      return NextResponse.json(
        {
          error: `Insufficient wallet balance. Total required is $${grandTotal.toFixed(2)}. Please add funds first.`,
        },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: "Could not process mass order. Please try again." },
      { status: 500 }
    );
  }
}
