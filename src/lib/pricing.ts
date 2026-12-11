import Decimal from "decimal.js";
import type { PricingUnit } from "@prisma/client";

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export const SUPPORTED_SERVICE_TYPES = [
  "Default",
  "Package",
  "Custom Comments",
] as const;

export type SupportedServiceType = (typeof SUPPORTED_SERVICE_TYPES)[number];

export function normalizeServiceType(rawType: string | null | undefined): string {
  const trimmed = (rawType || "Default").trim();
  const lower = trimmed.toLowerCase();
  if (lower === "default") return "Default";
  if (lower === "package") return "Package";
  if (lower === "custom comments") return "Custom Comments";
  return trimmed;
}

export function isSupportedServiceType(rawType: string | null | undefined): boolean {
  const normalized = normalizeServiceType(rawType);
  return (SUPPORTED_SERVICE_TYPES as readonly string[]).includes(normalized);
}

export function getPricingUnitForType(rawType: string | null | undefined): PricingUnit {
  const normalized = normalizeServiceType(rawType);
  if (normalized === "Package") {
    return "PER_PACKAGE";
  }
  return "PER_1000";
}

export function detectPlatform(category: string, name: string): string {
  const haystack = `${category} ${name}`.toLowerCase();
  if (haystack.includes("instagram") || haystack.includes("ig ")) return "Instagram";
  if (haystack.includes("tiktok") || haystack.includes("tik tok")) return "TikTok";
  if (haystack.includes("facebook") || haystack.includes("fb ")) return "Facebook";
  if (haystack.includes("youtube") || haystack.includes("yt ")) return "YouTube";
  if (haystack.includes("telegram") || haystack.includes("tg ")) return "Telegram";
  if (haystack.includes("twitter") || haystack.includes(" x ") || haystack.startsWith("x ")) return "X";
  if (haystack.includes("spotify")) return "Spotify";
  if (haystack.includes("twitch")) return "Twitch";
  if (haystack.includes("linkedin")) return "LinkedIn";
  return "Other";
}

/**
 * Computes the effective retail unit price using exact decimal arithmetic.
 * If admin set customRetailPrice, that override wins; otherwise providerRate * (1 + markup/100).
 */
export function computeRetailUnitPrice(params: {
  providerRate: Decimal.Value;
  defaultMarkupPercent: Decimal.Value;
  customRetailPrice?: Decimal.Value | null;
}): Decimal {
  if (params.customRetailPrice !== null && params.customRetailPrice !== undefined) {
    return new Decimal(params.customRetailPrice).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  }
  const base = new Decimal(params.providerRate);
  const markup = new Decimal(params.defaultMarkupPercent);
  const multiplier = new Decimal(1).plus(markup.div(100));
  return base.mul(multiplier).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

/**
 * Computes order total using the documented provider pricing unit:
 * - PER_1000: (unitPrice / 1000) * quantity
 * - PER_PACKAGE: unitPrice (quantity must be 1)
 */
export function computeOrderTotal(params: {
  unitPrice: Decimal.Value;
  quantity: number;
  pricingUnit: PricingUnit;
}): Decimal {
  const price = new Decimal(params.unitPrice);
  if (params.pricingUnit === "PER_PACKAGE") {
    return price.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  }
  return price.mul(params.quantity).div(1000).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

export function formatMoney(value: Decimal.Value, currency = "USD"): string {
  const num = new Decimal(value);
  const decimals = num.abs().lt(0.01) && !num.isZero() ? 4 : 2;
  const formatted = num.toFixed(decimals);
  if (currency.toUpperCase() === "USD") {
    return `$${formatted}`;
  }
  return `${formatted} ${currency.toUpperCase()}`;
}

export function parseCustomComments(raw: string): string[] {
  return raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}
