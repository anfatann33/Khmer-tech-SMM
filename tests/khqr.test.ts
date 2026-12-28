import crypto from "node:crypto";
import { describe, it, expect, vi } from "vitest";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { computeEmvCrc16, generateDynamicKhqr, generateDynamicKhqrWithImage } from "@/lib/khqr";
import { checkBakongTransactionByMd5 } from "@/lib/bakong";
import { verifyAndCreditKhqrTopUp } from "@/lib/bakong-verify";

describe("NBC Bakong EMVCo Dynamic KHQR Generator", () => {
  it("generates a valid dynamic KHQR string with locked USD amount, bill number, and valid CRC16", () => {
    const res = generateDynamicKhqr({
      bakongAccountId: "khmertech@abaa",
      merchantName: "Khmer Tech SMM",
      merchantCity: "Phnom Penh",
      amount: "15.5",
      currency: "USD",
      billNumber: "KT-TEST01",
    });

    expect(res.qrString.startsWith("000201010212")).toBe(true);
    expect(res.qrString).toContain("khmertech@abaa");
    expect(res.qrString).toContain("5303840"); // USD
    expect(res.qrString).toContain("540515.50"); // Locked amount 15.50
    expect(res.qrString).toContain("5802KH");
    expect(res.qrString).toContain("KT-TEST01");
    expect(res.md5).toMatch(/^[0-9a-f]{32}$/);

    // Verify CRC16 checksum at end of payload
    const bodyWithoutCrc = res.qrString.slice(0, -4);
    const actualCrc = res.qrString.slice(-4);
    expect(actualCrc).toBe(computeEmvCrc16(bodyWithoutCrc));
  });

  it("renders a PNG data URL QR image", async () => {
    const res = await generateDynamicKhqrWithImage({
      bakongAccountId: "khmertech@wing",
      merchantName: "Khmer Tech SMM",
      amount: 10,
    });
    expect(res.qrDataUrl.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("verifies Bakong transaction by MD5 and atomically credits wallet only once under concurrent polls", async () => {
    const mockFetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      expect(String(url)).toContain("/check_transaction_by_md5");
      expect((init?.headers as Record<string, string>).Authorization).toBe(
        "Bearer test-bakong-token"
      );
      return new Response(
        JSON.stringify({
          responseCode: 0,
          data: {
            hash: "abcdef1234567890",
            currency: "USD",
            amount: 12.5,
          },
        }),
        { status: 200 }
      );
    });

    const direct = await checkBakongTransactionByMd5("deadbeef", {
      token: "test-bakong-token",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(direct.paid).toBe(true);

    // End-to-end atomic credit test with 3 concurrent verification calls
    const email = `bakong_${crypto.randomBytes(4).toString("hex")}@test.local`;
    const hash = await bcrypt.hash("TestPass123!", 8);
    const user = await prisma.user.create({
      data: { email, name: "Bakong Test User", passwordHash: hash, role: "CUSTOMER" },
    });
    const topUp = await prisma.walletTopUp.create({
      data: {
        userId: user.id,
        amount: "12.5000",
        currency: "USD",
        paymentMethod: "KHQR (Bakong Auto)",
        paymentReference: "KT-BKG-1",
        khqrMd5: crypto.randomBytes(16).toString("hex"),
        status: "PENDING_REVIEW",
      },
    });

    try {
      const [r1, r2, r3] = await Promise.all([
        verifyAndCreditKhqrTopUp(topUp.id, user.id, {
          token: "test-bakong-token",
          fetchImpl: mockFetch as unknown as typeof fetch,
        }),
        verifyAndCreditKhqrTopUp(topUp.id, user.id, {
          token: "test-bakong-token",
          fetchImpl: mockFetch as unknown as typeof fetch,
        }),
        verifyAndCreditKhqrTopUp(topUp.id, user.id, {
          token: "test-bakong-token",
          fetchImpl: mockFetch as unknown as typeof fetch,
        }),
      ]);

      expect(r1.status).toBe("APPROVED");
      expect(r2.status).toBe("APPROVED");
      expect(r3.status).toBe("APPROVED");

      // Wallet must be credited EXACTLY ONCE ($12.50, never $37.50!)
      const finalUser = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(Number(finalUser.walletBalance)).toBe(12.5);
    } finally {
      await prisma.walletTopUp.deleteMany({ where: { userId: user.id } });
      await prisma.user.deleteMany({ where: { id: user.id } });
    }
  });

  it("classifies HTTP 200 token-expired / unauthorized messages as TOKEN_INVALID instead of NOT_FOUND", async () => {
    const res1 = await checkBakongTransactionByMd5("00000000000000000000000000000000", {
      token: "expired-jwt",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            responseCode: 1,
            errorCode: 6,
            responseMessage: "Your token has expired",
            data: null,
          }),
          { status: 200 }
        )) as unknown as typeof fetch,
    });
    expect(res1.paid).toBe(false);
    if (!res1.paid) {
      expect(res1.reason).toBe("TOKEN_INVALID");
    }

    const res2 = await checkBakongTransactionByMd5("00000000000000000000000000000000", {
      token: "valid-jwt",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            responseCode: 1,
            errorCode: 1,
            responseMessage: "Transaction could not be found.",
            data: null,
          }),
          { status: 200 }
        )) as unknown as typeof fetch,
    });
    expect(res2.paid).toBe(false);
    if (!res2.paid) {
      expect(res2.reason).toBe("NOT_FOUND");
    }
  });
});
