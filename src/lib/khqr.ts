import crypto from "node:crypto";
import Decimal from "decimal.js";
import QRCode from "qrcode";
import { BakongKHQR, IndividualInfo, khqrData } from "bakong-khqr";

/**
 * Computes CRC-16/CCITT-FALSE (polynomial 0x1021, initial value 0xFFFF)
 * as required by NBC Bakong KHQR / EMVCo Merchant-Presented QR specification.
 */
export function computeEmvCrc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export interface KhqrInput {
  bakongAccountId: string; // e.g. "yourname@abaa", "yourname@wing", "yourname@aclb", "yourname@bkrt"
  merchantName: string; // max 25 ASCII chars per EMVCo spec
  merchantCity?: string; // max 15 ASCII chars, default "Phnom Penh"
  amount: Decimal.Value; // USD or KHR amount
  currency?: "USD" | "KHR";
  billNumber?: string; // e.g. "KT-84219A"
  storeLabel?: string;
  expirationMinutes?: number; // default 10 minutes
}

export interface KhqrResult {
  qrString: string;
  md5: string;
  billNumber: string;
  amount: string;
  currency: "USD" | "KHR";
  merchantName: string;
  bakongAccountId: string;
  expiresAt: string;
}

function sanitizeAscii(input: string, maxLen: number, fallback: string): string {
  const cleaned = input.replace(/[^\x20-\x7E]/g, "").trim();
  return (cleaned || fallback).slice(0, maxLen);
}

/**
 * Generates an official NBC Bakong Individual Dynamic KHQR string using the official
 * `bakong-khqr` SDK (including required Tag 99 creation + expiration timestamps & CRC-16).
 * Scannable by ABA Mobile, ACLEDA Mobile, Wing, Bakong, Prince, Canadia, etc.
 */
export function generateDynamicKhqr(input: KhqrInput): KhqrResult {
  const bakongAccountId = input.bakongAccountId.trim();
  const merchantName = sanitizeAscii(input.merchantName, 25, "Khmer Tech SMM");
  const merchantCity = sanitizeAscii(input.merchantCity || "Phnom Penh", 15, "Phnom Penh");
  const currency: "USD" | "KHR" = input.currency === "KHR" ? "KHR" : "USD";
  const currencyCode =
    currency === "KHR" ? khqrData.currency.khr : khqrData.currency.usd;

  const decAmount = new Decimal(input.amount);
  const amountNum =
    currency === "KHR"
      ? decAmount.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber()
      : decAmount.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  const amountStr =
    currency === "KHR"
      ? decAmount.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0)
      : decAmount.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);

  const billNumber = sanitizeAscii(
    input.billNumber || `KT-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
    25,
    "KT-TOPUP"
  );

  const expMinutes = Math.max(1, input.expirationMinutes ?? 10);
  const expirationTimestamp = Date.now() + expMinutes * 60 * 1000;

  const info = new IndividualInfo(bakongAccountId, merchantName, merchantCity, {
    currency: currencyCode,
    amount: amountNum,
    billNumber,
    storeLabel: sanitizeAscii(input.storeLabel || "KhmerTechSMM", 25, "KhmerTechSMM"),
    expirationTimestamp,
  });

  const generator = new BakongKHQR();
  const response = generator.generateIndividual(info);

  if (response.status.code !== 0 || !response.data?.qr) {
    throw new Error(
      response.status.message || "Failed to generate valid Bakong KHQR code."
    );
  }

  const verified = BakongKHQR.verify(response.data.qr);
  if (!verified.isValid) {
    throw new Error("Generated KHQR failed CRC verification.");
  }

  return {
    qrString: response.data.qr,
    md5: response.data.md5,
    billNumber,
    amount: amountStr,
    currency,
    merchantName,
    bakongAccountId,
    expiresAt: new Date(expirationTimestamp).toISOString(),
  };
}

export async function generateDynamicKhqrWithImage(
  input: KhqrInput
): Promise<KhqrResult & { qrDataUrl: string }> {
  const result = generateDynamicKhqr(input);
  const qrDataUrl = await QRCode.toDataURL(result.qrString, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 320,
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });
  return { ...result, qrDataUrl };
}
