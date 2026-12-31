import { describe, it, expect, vi } from "vitest";
import { LiveSmmFollowsClient, LiveSmmLargeClient } from "@/lib/smmfollows/client";
import { getStorefrontProviders, isStorefrontProviderEnabled } from "@/lib/env";
import { SmmProviderError } from "@/lib/smmfollows/types";
import {
  computeOrderTotal,
  computeRetailUnitPrice,
  getPricingUnitForType,
  isSupportedServiceType,
} from "@/lib/pricing";
import { formatPhnomPenhDateTime } from "@/lib/datetime";

describe("Pricing, Service Types, and Timezone", () => {
  it("computes exact decimal retail prices with markup and custom overrides", () => {
    const auto = computeRetailUnitPrice({
      providerRate: "1.40",
      defaultMarkupPercent: "35",
      customRetailPrice: null,
    });
    expect(auto.toFixed(4)).toBe("1.8900");

    const override = computeRetailUnitPrice({
      providerRate: "1.40",
      defaultMarkupPercent: "35",
      customRetailPrice: "2.25",
    });
    expect(override.toFixed(4)).toBe("2.2500");
  });

  it("applies PER_1000 vs PER_PACKAGE pricing units accurately", () => {
    expect(getPricingUnitForType("Default")).toBe("PER_1000");
    expect(getPricingUnitForType("Custom Comments")).toBe("PER_1000");
    expect(getPricingUnitForType("Package")).toBe("PER_PACKAGE");

    expect(
      computeOrderTotal({ unitPrice: "1.89", quantity: 250, pricingUnit: "PER_1000" }).toFixed(4)
    ).toBe("0.4725");

    expect(
      computeOrderTotal({ unitPrice: "3.50", quantity: 1, pricingUnit: "PER_PACKAGE" }).toFixed(4)
    ).toBe("3.5000");
  });

  it("marks only documented implemented service types as supported", () => {
    expect(isSupportedServiceType("Default")).toBe(true);
    expect(isSupportedServiceType("Package")).toBe(true);
    expect(isSupportedServiceType("Custom Comments")).toBe(true);
    expect(isSupportedServiceType("Subscriptions")).toBe(false);
    expect(isSupportedServiceType("Poll")).toBe(false);
  });

  it("formats timestamps in Asia/Phnom_Penh (UTC+7)", () => {
    const formatted = formatPhnomPenhDateTime("2026-12-09T05:00:00.000Z", "en");
    expect(formatted).toContain("12:00");
    expect(formatted).toContain("PM");
  });
});

describe("LiveSmmFollowsClient (Mocked HTTP)", () => {
  const SECRET_KEY = "super-secret-smmfollows-key-99999";

  it("sends POST application/x-www-form-urlencoded with key & action in body, never in URL", async () => {
    const mockFetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      expect(String(url)).toBe("https://smmfollows.com/api/v2");
      expect(String(url)).not.toContain(SECRET_KEY);
      expect(init?.method).toBe("POST");
      expect((init?.headers as Record<string, string>)["Content-Type"]).toBe(
        "application/x-www-form-urlencoded"
      );

      const params = new URLSearchParams(String(init?.body));
      expect(params.get("key")).toBe(SECRET_KEY);
      expect(params.get("action")).toBe("balance");

      return new Response(JSON.stringify({ balance: "100.84292", currency: "USD" }), {
        status: 200,
      });
    });

    const client = new LiveSmmFollowsClient({
      apiKey: SECRET_KEY,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    const bal = await client.getBalance();
    expect(bal).toEqual({ balance: "100.84292", currency: "USD" });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("handles invalid credentials, insufficient balance, and redacts API key from errors", async () => {
    process.env.SMMFOLLOWS_API_KEY = SECRET_KEY;

    const badKeyClient = new LiveSmmFollowsClient({
      apiKey: SECRET_KEY,
      fetchImpl: (async () =>
        new Response(JSON.stringify({ error: `Invalid API key: ${SECRET_KEY}` }), {
          status: 200,
        })) as unknown as typeof fetch,
    });

    await expect(badKeyClient.getBalance()).rejects.toMatchObject({
      code: "INVALID_CREDENTIALS",
      isUncertain: false,
    });

    try {
      await badKeyClient.getBalance();
    } catch (e) {
      expect((e as Error).message).not.toContain(SECRET_KEY);
    }

    const lowBalClient = new LiveSmmFollowsClient({
      apiKey: SECRET_KEY,
      fetchImpl: (async () =>
        new Response(JSON.stringify({ error: "Not enough funds on balance" }), {
          status: 200,
        })) as unknown as typeof fetch,
    });

    await expect(
      lowBalClient.addOrder({ service: 1, link: "https://example.com", quantity: 100 })
    ).rejects.toMatchObject({
      code: "INSUFFICIENT_BALANCE",
      isUncertain: false,
    });

    process.env.SMMFOLLOWS_API_KEY = "";
  });

  it("marks timeouts as uncertain errors (isUncertain: true)", async () => {
    const abortingFetch = vi.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        })
    );

    const client = new LiveSmmFollowsClient({
      apiKey: SECRET_KEY,
      timeoutMs: 30,
      fetchImpl: abortingFetch as unknown as typeof fetch,
    });

    await expect(
      client.addOrder({ service: 1, link: "https://example.com", quantity: 100 })
    ).rejects.toSatisfy((err: unknown) => {
      return err instanceof SmmProviderError && err.code === "TIMEOUT" && err.isUncertain === true;
    });
  });

  it("parses batch status responses with per-order errors and cancel responses", async () => {
    const mockFetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const params = new URLSearchParams(String(init?.body));
      if (params.get("action") === "status") {
        expect(params.get("orders")).toBe("101,102");
        return new Response(
          JSON.stringify({
            "101": {
              charge: "0.27819",
              start_count: "3572",
              status: "Partial",
              remains: "157",
              currency: "USD",
            },
            "102": {
              error: "Incorrect order ID",
            },
          }),
          { status: 200 }
        );
      }
      if (params.get("action") === "cancel") {
        return new Response(
          JSON.stringify([
            { order: 101, cancel: 1 },
            { order: 102, cancel: { error: "Incorrect order ID" } },
          ]),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 200 });
    });

    const client = new LiveSmmFollowsClient({
      apiKey: SECRET_KEY,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    const multi = await client.getMultiOrderStatus(["101", "102"]);
    expect(multi["101"].status).toBe("Partial");
    expect(multi["102"].error).toBe("Incorrect order ID");

    const cancels = await client.cancelOrders(["101", "102"]);
    expect(cancels).toEqual([
      { order: "101", accepted: true },
      { order: "102", accepted: false, error: "Incorrect order ID" },
    ]);
  });
});

describe("LiveSmmLargeClient API Integration (Mocked)", () => {
  it("targets https://smmlarge.com/api/v2 with form-encoded POST for balance, services, add, refill, cancel, and redacts API key", async () => {
    const SECRET_KEY = "SMMLARGE_SECRET_123";
    const capturedUrls: string[] = [];

    const mockFetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      capturedUrls.push(String(url));
      expect(init?.method).toBe("POST");
      const params = new URLSearchParams(String(init?.body));
      expect(params.get("key")).toBe(SECRET_KEY);

      const action = params.get("action");
      if (action === "balance") {
        return new Response(JSON.stringify({ balance: "42.15000", currency: "USD" }), {
          status: 200,
        });
      }
      if (action === "services") {
        return new Response(
          JSON.stringify([
            {
              service: 501,
              name: "SMMLarge TikTok Views",
              type: "Default",
              category: "TikTok Views",
              rate: "0.25",
              min: "100",
              max: "1000000",
              refill: true,
              cancel: true,
            },
          ]),
          { status: 200 }
        );
      }
      if (action === "add") {
        expect(params.get("service")).toBe("501");
        expect(params.get("link")).toBe("https://tiktok.com/@user/video/999");
        expect(params.get("quantity")).toBe("1000");
        return new Response(JSON.stringify({ order: 88001 }), { status: 200 });
      }
      if (action === "refill") {
        return new Response(JSON.stringify({ refill: 9102 }), { status: 200 });
      }
      if (action === "cancel") {
        return new Response(JSON.stringify([{ order: 88001, cancel: 1 }]), { status: 200 });
      }
      return new Response(JSON.stringify({ error: `Bad key ${SECRET_KEY}` }), { status: 400 });
    });

    const client = new LiveSmmLargeClient({
      apiKey: SECRET_KEY,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    const bal = await client.getBalance();
    expect(bal).toEqual({ balance: "42.15000", currency: "USD" });

    const services = await client.getServices();
    expect(services).toHaveLength(1);
    expect(services[0].service).toBe(501);

    const added = await client.addOrder({
      service: 501,
      link: "https://tiktok.com/@user/video/999",
      quantity: 1000,
    });
    expect(added.order).toBe("88001");

    const refill = await client.createRefill("88001");
    expect(refill.refill).toBe("9102");

    const cancels = await client.cancelOrders(["88001"]);
    expect(cancels).toEqual([{ order: "88001", accepted: true }]);

    expect(capturedUrls.every((u) => u === "https://smmlarge.com/api/v2")).toBe(true);

    // Ensure secret key redaction when server echoes it in an error
    process.env.SMMLARGE_API_KEY = SECRET_KEY;
    try {
      await client.getOrderStatus("99999");
      expect.unreachable("Should have thrown SmmProviderError");
    } catch (err) {
      expect(err).toBeInstanceOf(SmmProviderError);
      expect((err as Error).message).not.toContain(SECRET_KEY);
    } finally {
      delete process.env.SMMLARGE_API_KEY;
    }
  });

  it("enables both SMMGen and SMMLarge simultaneously on the storefront while isolating legacy SMMFollows", () => {
    expect(getStorefrontProviders("SMMGEN")).toEqual(["SMMGEN", "SMMLARGE"]);
    expect(getStorefrontProviders("SMMLARGE")).toEqual(["SMMGEN", "SMMLARGE"]);
    expect(getStorefrontProviders("SMMFOLLOWS")).toEqual(["SMMFOLLOWS"]);

    expect(isStorefrontProviderEnabled("SMMGEN", "SMMLARGE")).toBe(true);
    expect(isStorefrontProviderEnabled("SMMLARGE", "SMMGEN")).toBe(true);
    expect(isStorefrontProviderEnabled("SMMFOLLOWS", "SMMGEN")).toBe(false);
    expect(isStorefrontProviderEnabled("SMMFOLLOWS", "SMMLARGE")).toBe(false);
  });
});
