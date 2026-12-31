import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { getConfiguredSmmMode, isStorefrontProviderEnabled } from "@/lib/env";
import {
  computeOrderTotal,
  computeRetailUnitPrice,
  parseCustomComments,
} from "@/lib/pricing";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { serializeCustomerOrder } from "@/lib/serializers";
import { submitOrderToProvider } from "@/lib/fulfillment";
import { sendOrderCreatedEmail } from "@/lib/mailer";

const checkoutSchema = z.object({
  checkoutToken: z.string().trim().min(8).max(120),
  serviceId: z.string().trim().min(1),
  targetLink: z
    .string()
    .trim()
    .url("Please enter a valid http:// or https:// link")
    .refine((v) => v.startsWith("http://") || v.startsWith("https://"), {
      message: "Link must start with http:// or https://",
    }),
  quantity: z.coerce.number().int().positive().optional(),
  commentsText: z.string().max(10_000).optional(),
  paymentSource: z.enum(["MANUAL", "WALLET"]).default("MANUAL"),
  paymentMethod: z.string().trim().min(2).max(80).default("KHQR / Bank Transfer"),
  paymentReference: z.string().trim().max(120).optional(),
  paymentNotes: z.string().trim().max(400).optional(),
});

function generateOrderNumber(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `KT-${y}${m}${d}-${rand}`;
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const orders = await prisma.order.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return NextResponse.json({
    orders: orders.map(serializeCustomerOrder),
  });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`checkout:${user.id}:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many checkout requests. Please wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = checkoutSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid checkout input." },
      { status: 400 }
    );
  }

  const data = parsed.data;

  // Idempotency check by unique checkoutToken
  const existingByToken = await prisma.order.findUnique({
    where: { checkoutToken: data.checkoutToken },
  });
  if (existingByToken) {
    if (existingByToken.userId !== user.id) {
      return NextResponse.json(
        { error: "Invalid or expired checkout token." },
        { status: 409 }
      );
    }
    return NextResponse.json(
      {
        order: serializeCustomerOrder(existingByToken),
        deduplicated: true,
      },
      { status: 200 }
    );
  }

  const [service, settings] = await Promise.all([
    prisma.service.findUnique({ where: { id: data.serviceId } }),
    prisma.storeSettings.upsert({
      where: { id: "default" },
      create: { id: "default", brandName: "Khmer Tech SMM" },
      update: {},
    }),
  ]);

  if (
    !service ||
    !isStorefrontProviderEnabled(service.provider, settings.activeProvider) ||
    !service.isActive ||
    !service.isProviderAvailable ||
    !service.isTypeSupported
  ) {
    return NextResponse.json(
      { error: "This service is currently unavailable for checkout." },
      { status: 400 }
    );
  }

  let effectiveQuantity = 1;
  let cleanedComments: string | null = null;

  if (service.type === "Package") {
    effectiveQuantity = 1;
  } else if (service.type === "Custom Comments") {
    const lines = parseCustomComments(data.commentsText || "");
    if (lines.length === 0) {
      return NextResponse.json(
        { error: "Please enter at least one comment (one per line)." },
        { status: 400 }
      );
    }
    effectiveQuantity = lines.length;
    cleanedComments = lines.join("\n");
  } else {
    if (!data.quantity || !Number.isInteger(data.quantity)) {
      return NextResponse.json(
        { error: "Please enter a valid integer quantity." },
        { status: 400 }
      );
    }
    effectiveQuantity = data.quantity;
  }

  if (effectiveQuantity < service.minQuantity || effectiveQuantity > service.maxQuantity) {
    return NextResponse.json(
      {
        error: `Quantity must be between ${service.minQuantity} and ${service.maxQuantity}.`,
      },
      { status: 400 }
    );
  }

  const unitRetailPrice = computeRetailUnitPrice({
    providerRate: service.providerRate.toString(),
    defaultMarkupPercent: settings.defaultMarkupPercent.toString(),
    customRetailPrice: service.customRetailPrice?.toString() ?? null,
  });

  const retailTotal = computeOrderTotal({
    unitPrice: unitRetailPrice,
    quantity: effectiveQuantity,
    pricingUnit: service.pricingUnit,
  });

  const estimatedWholesaleTotal = computeOrderTotal({
    unitPrice: service.providerRate.toString(),
    quantity: effectiveQuantity,
    pricingUnit: service.pricingUnit,
  });

  const isWallet = data.paymentSource === "WALLET";
  if (!isWallet && (!data.paymentReference || data.paymentReference.trim().length < 3)) {
    return NextResponse.json(
      { error: "Please enter your payment transaction reference." },
      { status: 400 }
    );
  }

  try {
    if (isWallet) {
      const orderNumber = generateOrderNumber();
      const created = await prisma.$transaction(async (tx) => {
        const deducted = await tx.user.updateMany({
          where: {
            id: user.id,
            walletBalance: { gte: retailTotal.toFixed(4) },
          },
          data: {
            walletBalance: { decrement: retailTotal.toFixed(4) },
          },
        });

        if (deducted.count === 0) {
          throw new Error("INSUFFICIENT_WALLET");
        }

        return tx.order.create({
          data: {
            orderNumber,
            checkoutToken: data.checkoutToken,
            userId: user.id,
            serviceId: service.id,
            serviceNameSnapshot: service.customName || service.providerName,
            serviceTypeSnapshot: service.type,
            pricingUnitSnapshot: service.pricingUnit,
            unitRetailPriceSnapshot: unitRetailPrice.toFixed(6),
            unitWholesalePriceSnapshot: service.providerRate.toString(),
            retailTotal: retailTotal.toFixed(4),
            estimatedWholesaleTotal: estimatedWholesaleTotal.toFixed(4),
            currency: settings.currency,
            supportsRefillSnapshot: service.supportsRefill,
            supportsCancelSnapshot: service.supportsCancel,
            targetLink: data.targetLink,
            quantity: effectiveQuantity,
            commentsText: cleanedComments,
            paymentStatus: "CONFIRMED",
            paymentMethod: "Wallet Balance",
            paymentReference: `WALLET-${orderNumber}`,
            paymentNotes: data.paymentNotes || null,
            paymentReviewedAt: new Date(),
            provider: service.provider,
            fulfillmentStatus: "READY_TO_SUBMIT",
            providerMode: getConfiguredSmmMode(),
          },
        });
      });

      const fulfillment = await submitOrderToProvider(created.id);
      if (user.email) {
        void sendOrderCreatedEmail({
          to: user.email,
          brandName: settings.brandName,
          orderId: created.id,
          orderNumber: created.orderNumber,
          serviceName: created.serviceNameSnapshot,
          quantity: created.quantity,
          amount: created.retailTotal.toString(),
          currency: created.currency,
        });
      }
      return NextResponse.json(
        {
          order: serializeCustomerOrder(fulfillment.order),
          deduplicated: false,
        },
        { status: 201 }
      );
    }

    const order = await prisma.order.create({
      data: {
        orderNumber: generateOrderNumber(),
        checkoutToken: data.checkoutToken,
        userId: user.id,
        serviceId: service.id,
        serviceNameSnapshot: service.customName || service.providerName,
        serviceTypeSnapshot: service.type,
        pricingUnitSnapshot: service.pricingUnit,
        unitRetailPriceSnapshot: unitRetailPrice.toFixed(6),
        unitWholesalePriceSnapshot: service.providerRate.toString(),
        retailTotal: retailTotal.toFixed(4),
        estimatedWholesaleTotal: estimatedWholesaleTotal.toFixed(4),
        currency: settings.currency,
        supportsRefillSnapshot: service.supportsRefill,
        supportsCancelSnapshot: service.supportsCancel,
        targetLink: data.targetLink,
        quantity: effectiveQuantity,
        commentsText: cleanedComments,
        paymentStatus: "PENDING_REVIEW",
        paymentMethod: data.paymentMethod,
        paymentReference: data.paymentReference!.trim(),
        paymentNotes: data.paymentNotes || null,
        provider: service.provider,
        fulfillmentStatus: "AWAITING_PAYMENT",
        providerMode: getConfiguredSmmMode(),
      },
    });

    if (user.email) {
      void sendOrderCreatedEmail({
        to: user.email,
        brandName: settings.brandName,
        orderId: order.id,
        orderNumber: order.orderNumber,
        serviceName: order.serviceNameSnapshot,
        quantity: order.quantity,
        amount: order.retailTotal.toString(),
        currency: order.currency,
      });
    }

    return NextResponse.json(
      { order: serializeCustomerOrder(order), deduplicated: false },
      { status: 201 }
    );
  } catch (err: unknown) {
    if (err instanceof Error && err.message === "INSUFFICIENT_WALLET") {
      return NextResponse.json(
        {
          error:
            "Insufficient wallet balance. Please add funds first or use Manual Payment Review.",
        },
        { status: 400 }
      );
    }
    // Handle race condition where two identical checkoutToken requests hit DB simultaneously
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: string }).code === "P2002"
    ) {
      const winner = await prisma.order.findUnique({
        where: { checkoutToken: data.checkoutToken },
      });
      if (winner && winner.userId === user.id) {
        return NextResponse.json(
          { order: serializeCustomerOrder(winner), deduplicated: true },
          { status: 200 }
        );
      }
    }
    return NextResponse.json(
      { error: "Could not create order. Please try again." },
      { status: 500 }
    );
  }
}
