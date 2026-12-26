import crypto from "node:crypto";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { LiveSmmGenClient } from "@/lib/smmfollows/client";
import {
  activateSmmGenProvider,
  syncCatalogFromProvider,
} from "@/lib/catalog-sync";
import {
  refreshSingleOrderStatus,
  submitOrderToProvider,
} from "@/lib/fulfillment";
import type { SmmProvider } from "@prisma/client";
import type { SmmProviderClient } from "@/lib/smmfollows/types";

describe("SMMGen Migration, Shared Service IDs & Legacy Preservation", () => {
  const prefix = `smmgen_${crypto.randomBytes(4).toString("hex")}`;
  const SHARED_SERVICE_ID = 88000 + Math.floor(Math.random() * 900);
  let customerId = "";
  let legacyServiceId = "";
  let smmgenServiceId = "";
  let prevActiveProvider: SmmProvider = "SMMFOLLOWS";

  beforeAll(async () => {
    const currentSettings = await prisma.storeSettings.findUnique({
      where: { id: "default" },
    });
    prevActiveProvider = currentSettings?.activeProvider ?? "SMMFOLLOWS";

    const hash = await bcrypt.hash("TestPass123!", 8);
    const user = await prisma.user.create({
      data: {
        email: `${prefix}@test.local`,
        name: "SMMGen Test Customer",
        passwordHash: hash,
        role: "CUSTOMER",
      },
    });
    customerId = user.id;

    // Seed a legacy SMMFollows service with SHARED_SERVICE_ID
    const legacy = await prisma.service.create({
      data: {
        provider: "SMMFOLLOWS",
        providerServiceId: SHARED_SERVICE_ID,
        providerName: "Legacy SMMFollows Instagram Followers",
        platform: "Instagram",
        providerCategory: "Instagram Followers",
        type: "Default",
        pricingUnit: "PER_1000",
        isTypeSupported: true,
        providerRate: "1.500000",
        minQuantity: 50,
        maxQuantity: 10000,
        supportsRefill: true,
        supportsCancel: true,
        isActive: true,
        isProviderAvailable: true,
      },
    });
    legacyServiceId = legacy.id;
  });

  afterAll(async () => {
    await prisma.order.deleteMany({ where: { userId: customerId } });
    await prisma.service.deleteMany({
      where: { providerServiceId: SHARED_SERVICE_ID },
    });
    await prisma.user.deleteMany({ where: { id: customerId } });
    // Restore original activeProvider & demo SMMFollows active state
    await prisma.storeSettings.update({
      where: { id: "default" },
      data: { activeProvider: prevActiveProvider },
    });
    if (prevActiveProvider === "SMMFOLLOWS") {
      await prisma.service.updateMany({
        where: {
          provider: "SMMFOLLOWS",
          isProviderAvailable: true,
          isTypeSupported: true,
        },
        data: { isActive: true },
      });
    }
    await prisma.$disconnect();
  });

  it("sends form-encoded POST to https://my.smmgen.com/api/v2 and redacts SMMGEN_API_KEY", async () => {
    const SECRET = "smmgen-secret-key-abcdef123456";
    process.env.SMMGEN_API_KEY = SECRET;

    const mockFetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      expect(String(url)).toBe("https://my.smmgen.com/api/v2");
      expect(String(url)).not.toContain(SECRET);
      expect(init?.method).toBe("POST");
      expect((init?.headers as Record<string, string>)["Content-Type"]).toBe(
        "application/x-www-form-urlencoded"
      );

      const params = new URLSearchParams(String(init?.body));
      expect(params.get("key")).toBe(SECRET);
      expect(params.get("action")).toBe("balance");

      return new Response(JSON.stringify({ balance: "42.15000", currency: "USD" }), {
        status: 200,
      });
    });

    const client = new LiveSmmGenClient({
      apiKey: SECRET,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    const bal = await client.getBalance();
    expect(bal).toEqual({ balance: "42.15000", currency: "USD" });

    // Verify error redaction
    const badClient = new LiveSmmGenClient({
      apiKey: SECRET,
      fetchImpl: (async () =>
        new Response(JSON.stringify({ error: `Invalid API key ${SECRET}` }), {
          status: 401,
        })) as unknown as typeof fetch,
    });

    try {
      await badClient.getBalance();
      expect.unreachable("Should have thrown");
    } catch (err) {
      expect((err as Error).message).not.toContain(SECRET);
    } finally {
      process.env.SMMGEN_API_KEY = "";
    }
  });

  it("imports SMMGen service with the SAME numeric ID as SMMFollows as unpublished without collision", async () => {
    const mockSmmGenClient: SmmProviderClient = {
      provider: "SMMGEN",
      mode: "LIVE",
      getServices: async () => [
        {
          service: SHARED_SERVICE_ID,
          name: "SMMGen TikTok Views [Same Numeric ID]",
          type: "Default",
          category: "TikTok Views",
          rate: "0.25",
          min: "100",
          max: "500000",
          refill: true,
          cancel: true,
        },
      ],
      getBalance: async () => ({ balance: "42.15", currency: "USD" }),
      addOrder: async () => ({ order: "900101" }),
      getOrderStatus: async () => ({
        charge: "0.05000",
        start_count: "500",
        status: "Completed",
        remains: "0",
        currency: "USD",
      }),
      getMultiOrderStatus: async () => ({}),
      createRefill: async () => ({ refill: "1" }),
      getRefillStatus: async () => ({ status: "Completed" }),
      cancelOrders: async () => [],
    };

    const summary = await syncCatalogFromProvider(mockSmmGenClient, {
      provider: "SMMGEN",
      activateSupportedNew: false,
    });

    expect(summary.provider).toBe("SMMGEN");
    expect(summary.created).toBe(1);

    // Both rows coexist independently with the exact same providerServiceId!
    const both = await prisma.service.findMany({
      where: { providerServiceId: SHARED_SERVICE_ID },
    });
    expect(both).toHaveLength(2);

    const legacyRow = both.find((s) => s.provider === "SMMFOLLOWS")!;
    const smmgenRow = both.find((s) => s.provider === "SMMGEN")!;
    smmgenServiceId = smmgenRow.id;

    expect(legacyRow.providerName).toBe("Legacy SMMFollows Instagram Followers");
    expect(legacyRow.isActive).toBe(true);

    expect(smmgenRow.providerName).toBe("SMMGen TikTok Views [Same Numeric ID]");
    // Imported unpublished so admin can review wholesale rates & limits first!
    expect(smmgenRow.isActive).toBe(false);
  });

  it("activates SMMGen, retires SMMFollows services, flags unsubmitted legacy orders, and routes new orders to SMMGen", async () => {
    // 1. Create an unsubmitted legacy SMMFollows order + a submitted legacy SMMFollows order
    const unsubmittedLegacy = await prisma.order.create({
      data: {
        orderNumber: `KT-LEG-UNSUB-${crypto.randomBytes(2).toString("hex")}`,
        checkoutToken: `tok_${crypto.randomUUID()}`,
        userId: customerId,
        serviceId: legacyServiceId,
        provider: "SMMFOLLOWS",
        serviceNameSnapshot: "Legacy SMMFollows Instagram Followers",
        serviceTypeSnapshot: "Default",
        pricingUnitSnapshot: "PER_1000",
        unitRetailPriceSnapshot: "2.000000",
        unitWholesalePriceSnapshot: "1.500000",
        retailTotal: "1.0000",
        estimatedWholesaleTotal: "0.7500",
        currency: "USD",
        targetLink: "https://instagram.com/legacy_pending",
        quantity: 500,
        paymentStatus: "PENDING_REVIEW",
        paymentReference: "ABA-LEG-1",
        fulfillmentStatus: "AWAITING_PAYMENT",
        providerMode: "LIVE",
      },
    });

    const submittedLegacy = await prisma.order.create({
      data: {
        orderNumber: `KT-LEG-SUB-${crypto.randomBytes(2).toString("hex")}`,
        checkoutToken: `tok_${crypto.randomUUID()}`,
        userId: customerId,
        serviceId: legacyServiceId,
        provider: "SMMFOLLOWS",
        serviceNameSnapshot: "Legacy SMMFollows Instagram Followers",
        serviceTypeSnapshot: "Default",
        pricingUnitSnapshot: "PER_1000",
        unitRetailPriceSnapshot: "2.000000",
        unitWholesalePriceSnapshot: "1.500000",
        retailTotal: "1.0000",
        estimatedWholesaleTotal: "0.7500",
        currency: "USD",
        targetLink: "https://instagram.com/legacy_submitted",
        quantity: 500,
        paymentStatus: "CONFIRMED",
        paymentReference: "ABA-LEG-2",
        fulfillmentStatus: "IN_PROGRESS",
        providerMode: "LIVE",
        providerOrderId: "OLD-445566",
        remains: 200,
      },
    });

    // 2. Publish the reviewed SMMGen service and activate SMMGen
    await prisma.service.update({
      where: { id: smmgenServiceId },
      data: { isActive: true },
    });

    const actSummary = await activateSmmGenProvider();
    expect(actSummary.activeProvider).toBe("SMMGEN");
    expect(actSummary.deactivatedLegacyServices).toBeGreaterThanOrEqual(1);
    expect(actSummary.flaggedLegacyOrders).toBeGreaterThanOrEqual(1);

    // Legacy SMMFollows service must now be unpublished
    const legacySvcAfter = await prisma.service.findUniqueOrThrow({
      where: { id: legacyServiceId },
    });
    expect(legacySvcAfter.isActive).toBe(false);

    // Unsubmitted legacy order must be flagged for admin review (and never sent to SMMGen)
    const unsubAfter = await prisma.order.findUniqueOrThrow({
      where: { id: unsubmittedLegacy.id },
    });
    expect(unsubAfter.needsAdminReview).toBe(true);
    expect(unsubAfter.fulfillmentStatus).toBe("NEEDS_REVIEW");

    // Submitted legacy order keeps its last saved status when SMMFOLLOWS_API_KEY is unavailable
    const oldKey = process.env.SMMFOLLOWS_API_KEY;
    process.env.SMMFOLLOWS_API_KEY = "";
    const cachedRefresh = await refreshSingleOrderStatus(submittedLegacy.id);
    process.env.SMMFOLLOWS_API_KEY = oldKey ?? "";

    expect(cachedRefresh.usedCachedStatus).toBe(true);
    expect(cachedRefresh.order.fulfillmentStatus).toBe("IN_PROGRESS");
    expect(cachedRefresh.order.providerOrderId).toBe("OLD-445566");

    // 3. New approved SMMGen order submits via action=add and tracks status on SMMGen
    const smmgenAddSpy = vi.fn(async () => ({ order: "SMMGEN-9901" }));
    const smmgenStatusSpy = vi.fn(async () => ({
      charge: "0.05000",
      start_count: "1200",
      status: "Completed",
      remains: "0",
      currency: "USD",
    }));

    const mockSmmGenClient: SmmProviderClient = {
      provider: "SMMGEN",
      mode: "LIVE",
      getServices: async () => [],
      getBalance: async () => ({ balance: "42.15", currency: "USD" }),
      addOrder: smmgenAddSpy,
      getOrderStatus: smmgenStatusSpy,
      getMultiOrderStatus: async () => ({}),
      createRefill: async () => ({ refill: "1" }),
      getRefillStatus: async () => ({ status: "Completed" }),
      cancelOrders: async () => [],
    };

    const newSmmGenOrder = await prisma.order.create({
      data: {
        orderNumber: `KT-GEN-${crypto.randomBytes(2).toString("hex")}`,
        checkoutToken: `tok_${crypto.randomUUID()}`,
        userId: customerId,
        serviceId: smmgenServiceId,
        provider: "SMMGEN",
        serviceNameSnapshot: "SMMGen TikTok Views [Same Numeric ID]",
        serviceTypeSnapshot: "Default",
        pricingUnitSnapshot: "PER_1000",
        unitRetailPriceSnapshot: "0.350000",
        unitWholesalePriceSnapshot: "0.250000",
        retailTotal: "0.0700",
        estimatedWholesaleTotal: "0.0500",
        currency: "USD",
        targetLink: "https://tiktok.com/@khmertech/video/123",
        quantity: 200,
        paymentStatus: "CONFIRMED",
        paymentReference: "ABA-GEN-1",
        fulfillmentStatus: "READY_TO_SUBMIT",
        providerMode: "LIVE",
      },
    });

    const submitRes = await submitOrderToProvider(newSmmGenOrder.id, mockSmmGenClient);
    expect(submitRes.ok).toBe(true);
    expect(submitRes.providerOrderId).toBe("SMMGEN-9901");
    expect(smmgenAddSpy).toHaveBeenCalledTimes(1);

    const statusRes = await refreshSingleOrderStatus(newSmmGenOrder.id, mockSmmGenClient);
    expect(statusRes.usedCachedStatus).toBe(false);
    expect(statusRes.order.fulfillmentStatus).toBe("COMPLETED");
    expect(statusRes.order.remains).toBe(0);
    expect(smmgenStatusSpy).toHaveBeenCalledWith("SMMGEN-9901");
  });
});
