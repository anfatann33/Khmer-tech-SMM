import crypto from "node:crypto";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { syncCatalogFromProvider } from "@/lib/catalog-sync";
import {
  refreshBatchOrderStatuses,
  requestOrderCancel,
  submitOrderToProvider,
} from "@/lib/fulfillment";
import { serializeCustomerOrder } from "@/lib/serializers";
import { SmmProviderError, type SmmProviderClient } from "@/lib/smmfollows/types";

describe("Database Workflow, Concurrency, Timeout Review & Ownership", () => {
  const testPrefix = `vitest_${crypto.randomBytes(4).toString("hex")}`;
  let userAId = "";
  let userBId = "";
  let testServiceId = "";
  const testProviderServiceId = 99000 + Math.floor(Math.random() * 900);

  beforeAll(async () => {
    const hash = await bcrypt.hash("TestPassword123!", 8);
    const userA = await prisma.user.create({
      data: {
        email: `${testPrefix}_a@test.local`,
        name: "Customer A",
        passwordHash: hash,
        role: "CUSTOMER",
      },
    });
    const userB = await prisma.user.create({
      data: {
        email: `${testPrefix}_b@test.local`,
        name: "Customer B",
        passwordHash: hash,
        role: "CUSTOMER",
      },
    });
    userAId = userA.id;
    userBId = userB.id;

    const svc = await prisma.service.create({
      data: {
        providerServiceId: testProviderServiceId,
        providerName: "Original Provider Name",
        customName: "My Custom Retail Name",
        platform: "Instagram",
        providerCategory: "Instagram Followers",
        type: "Default",
        pricingUnit: "PER_1000",
        isTypeSupported: true,
        providerRate: "1.000000",
        customRetailPrice: "2.500000",
        minQuantity: 50,
        maxQuantity: 5000,
        supportsRefill: true,
        supportsCancel: true,
        isActive: true,
        isProviderAvailable: true,
      },
    });
    testServiceId = svc.id;
  });

  afterAll(async () => {
    await prisma.order.deleteMany({
      where: { userId: { in: [userAId, userBId] } },
    });
    await prisma.service.deleteMany({
      where: { id: testServiceId },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [userAId, userBId] } },
    });
    await prisma.$disconnect();
  });

  it("preserves admin custom edits on catalog sync and marks missing services unavailable", async () => {
    const mockClient: SmmProviderClient = {
      provider: "SMMFOLLOWS",
      mode: "LIVE",
      getServices: async () => [
        {
          service: testProviderServiceId,
          name: "Updated Upstream Provider Name",
          type: "Default",
          category: "Instagram Followers",
          rate: "1.20",
          min: "100",
          max: "10000",
          refill: true,
          cancel: true,
        },
      ],
      getBalance: async () => ({ balance: "50.00", currency: "USD" }),
      addOrder: async () => ({ order: "1" }),
      getOrderStatus: async () => ({ status: "Pending" }),
      getMultiOrderStatus: async () => ({}),
      createRefill: async () => ({ refill: "1" }),
      getRefillStatus: async () => ({ status: "Completed" }),
      cancelOrders: async () => [],
    };

    // Sync with our service present: admin edits must survive!
    await syncCatalogFromProvider(mockClient);
    const afterSync = await prisma.service.findUniqueOrThrow({ where: { id: testServiceId } });
    expect(afterSync.providerName).toBe("Updated Upstream Provider Name");
    expect(afterSync.customName).toBe("My Custom Retail Name");
    expect(afterSync.customRetailPrice?.toString()).toBe("2.5");
    expect(afterSync.isActive).toBe(true);
    expect(afterSync.isProviderAvailable).toBe(true);
    expect(afterSync.minQuantity).toBe(100);

    // Restore demo services back to available afterwards
    const { DemoSmmProviderClient } = await import("@/lib/smmfollows/demo-provider");
    await syncCatalogFromProvider(new DemoSmmProviderClient("SMMFOLLOWS"));
    const afterMissing = await prisma.service.findUniqueOrThrow({ where: { id: testServiceId } });
    expect(afterMissing.isProviderAvailable).toBe(false);
  });

  it("prevents duplicate provider calls under concurrent submitOrderToProvider() via atomic claim", async () => {
    const addOrderSpy = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 40));
      return { order: "777001" };
    });

    const mockClient: SmmProviderClient = {
      provider: "SMMFOLLOWS",
      mode: "LIVE",
      getServices: async () => [],
      getBalance: async () => ({ balance: "50.00", currency: "USD" }),
      addOrder: addOrderSpy,
      getOrderStatus: async () => ({ status: "Pending" }),
      getMultiOrderStatus: async () => ({}),
      createRefill: async () => ({ refill: "1" }),
      getRefillStatus: async () => ({ status: "Completed" }),
      cancelOrders: async () => [],
    };

    const order = await prisma.order.create({
      data: {
        orderNumber: `KT-CONC-${crypto.randomBytes(3).toString("hex")}`,
        checkoutToken: `tok_${crypto.randomUUID()}`,
        userId: userAId,
        serviceId: testServiceId,
        serviceNameSnapshot: "My Custom Retail Name",
        serviceTypeSnapshot: "Default",
        pricingUnitSnapshot: "PER_1000",
        unitRetailPriceSnapshot: "2.500000",
        unitWholesalePriceSnapshot: "1.000000",
        retailTotal: "1.2500",
        estimatedWholesaleTotal: "0.5000",
        currency: "USD",
        supportsRefillSnapshot: true,
        supportsCancelSnapshot: true,
        targetLink: "https://instagram.com/khmertech",
        quantity: 500,
        paymentStatus: "CONFIRMED",
        paymentReference: "ABA-CONC-1",
        fulfillmentStatus: "READY_TO_SUBMIT",
      },
    });

    const [r1, r2, r3] = await Promise.all([
      submitOrderToProvider(order.id, mockClient),
      submitOrderToProvider(order.id, mockClient),
      submitOrderToProvider(order.id, mockClient),
    ]);

    expect(addOrderSpy).toHaveBeenCalledTimes(1);
    const successes = [r1, r2, r3].filter((r) => r.ok);
    expect(successes).toHaveLength(1);
    expect(successes[0].providerOrderId).toBe("777001");

    // Verify customer serializer omits wholesale fields
    const dto = serializeCustomerOrder(successes[0].order) as unknown as Record<string, unknown>;
    expect(dto.unitWholesalePriceSnapshot).toBeUndefined();
    expect(dto.estimatedWholesaleTotal).toBeUndefined();
    expect(dto.providerCharge).toBeUndefined();
  });

  it("flags provider timeout for admin review and blocks auto-resubmission until reconciled", async () => {
    const timeoutClient: SmmProviderClient = {
      provider: "SMMFOLLOWS",
      mode: "LIVE",
      getServices: async () => [],
      getBalance: async () => ({ balance: "50.00", currency: "USD" }),
      addOrder: async () => {
        throw new SmmProviderError("Request timed out", "TIMEOUT", { isUncertain: true });
      },
      getOrderStatus: async () => ({ status: "Pending" }),
      getMultiOrderStatus: async () => ({}),
      createRefill: async () => ({ refill: "1" }),
      getRefillStatus: async () => ({ status: "Completed" }),
      cancelOrders: async () => [],
    };

    const order = await prisma.order.create({
      data: {
        orderNumber: `KT-TMO-${crypto.randomBytes(3).toString("hex")}`,
        checkoutToken: `tok_${crypto.randomUUID()}`,
        userId: userAId,
        serviceId: testServiceId,
        serviceNameSnapshot: "My Custom Retail Name",
        serviceTypeSnapshot: "Default",
        pricingUnitSnapshot: "PER_1000",
        unitRetailPriceSnapshot: "2.500000",
        unitWholesalePriceSnapshot: "1.000000",
        retailTotal: "1.2500",
        estimatedWholesaleTotal: "0.5000",
        currency: "USD",
        supportsRefillSnapshot: true,
        supportsCancelSnapshot: true,
        targetLink: "https://instagram.com/khmertech",
        quantity: 500,
        paymentStatus: "CONFIRMED",
        paymentReference: "ABA-TMO-1",
        fulfillmentStatus: "READY_TO_SUBMIT",
      },
    });

    const first = await submitOrderToProvider(order.id, timeoutClient);
    expect(first.ok).toBe(false);
    expect(first.needsReview).toBe(true);
    expect(first.order.fulfillmentStatus).toBe("NEEDS_REVIEW");
    expect(first.order.needsAdminReview).toBe(true);
    expect(first.order.submissionClaimId).toBeTruthy();

    // Second attempt MUST be blocked without calling provider again!
    const retrySpy = vi.fn(async () => ({ order: "999999" }));
    const second = await submitOrderToProvider(order.id, {
      ...timeoutClient,
      addOrder: retrySpy,
    });
    expect(second.ok).toBe(false);
    expect(second.alreadyClaimedOrSubmitted).toBe(true);
    expect(retrySpy).not.toHaveBeenCalled();
  });

  it("keeps cancellation pending until confirmed by batch status refresh and handles per-order errors", async () => {
    const o1 = await prisma.order.create({
      data: {
        orderNumber: `KT-CAN-${crypto.randomBytes(3).toString("hex")}`,
        checkoutToken: `tok_${crypto.randomUUID()}`,
        userId: userAId,
        serviceId: testServiceId,
        serviceNameSnapshot: "My Custom Retail Name",
        serviceTypeSnapshot: "Default",
        pricingUnitSnapshot: "PER_1000",
        unitRetailPriceSnapshot: "2.500000",
        unitWholesalePriceSnapshot: "1.000000",
        retailTotal: "1.2500",
        estimatedWholesaleTotal: "0.5000",
        currency: "USD",
        supportsRefillSnapshot: true,
        supportsCancelSnapshot: true,
        targetLink: "https://instagram.com/khmertech",
        quantity: 500,
        paymentStatus: "CONFIRMED",
        paymentReference: "ABA-CAN-1",
        fulfillmentStatus: "PENDING",
        providerMode: "LIVE",
        providerOrderId: "55001",
      },
    });

    const o2 = await prisma.order.create({
      data: {
        orderNumber: `KT-ERR-${crypto.randomBytes(3).toString("hex")}`,
        checkoutToken: `tok_${crypto.randomUUID()}`,
        userId: userBId,
        serviceId: testServiceId,
        serviceNameSnapshot: "My Custom Retail Name",
        serviceTypeSnapshot: "Default",
        pricingUnitSnapshot: "PER_1000",
        unitRetailPriceSnapshot: "2.500000",
        unitWholesalePriceSnapshot: "1.000000",
        retailTotal: "1.2500",
        estimatedWholesaleTotal: "0.5000",
        currency: "USD",
        supportsRefillSnapshot: true,
        supportsCancelSnapshot: true,
        targetLink: "https://instagram.com/other",
        quantity: 500,
        paymentStatus: "CONFIRMED",
        paymentReference: "ABA-ERR-2",
        fulfillmentStatus: "PENDING",
        providerMode: "LIVE",
        providerOrderId: "55002",
      },
    });

    const mockClient: SmmProviderClient = {
      provider: "SMMFOLLOWS",
      mode: "LIVE",
      getServices: async () => [],
      getBalance: async () => ({ balance: "50.00", currency: "USD" }),
      addOrder: async () => ({ order: "1" }),
      getOrderStatus: async () => ({ status: "Canceled" }),
      getMultiOrderStatus: async () => ({
        "55001": {
          charge: "0.00000",
          start_count: "100",
          status: "Canceled",
          remains: "500",
          currency: "USD",
        },
        "55002": {
          error: "Incorrect order ID",
        },
      }),
      createRefill: async () => ({ refill: "1" }),
      getRefillStatus: async () => ({ status: "Completed" }),
      cancelOrders: async () => [{ order: "55001", accepted: true }],
    };

    // Request cancel -> stays CANCEL_PENDING / PENDING
    const afterCancelReq = await requestOrderCancel(o1.id, mockClient);
    expect(afterCancelReq.fulfillmentStatus).toBe("CANCEL_PENDING");
    expect(afterCancelReq.cancelStatus).toBe("PENDING");

    // Batch refresh confirms o1 Canceled while cleanly recording per-order error for o2
    const batch = await refreshBatchOrderStatuses([o1.id, o2.id], mockClient);
    expect(batch.checked).toBe(2);
    expect(batch.updated).toBe(1);
    expect(batch.errors).toHaveLength(1);
    expect(batch.errors[0].orderNumber).toBe(o2.orderNumber);

    const o1After = await prisma.order.findUniqueOrThrow({ where: { id: o1.id } });
    expect(o1After.fulfillmentStatus).toBe("CANCELED");
    expect(o1After.cancelStatus).toBe("CONFIRMED");
  });
});
