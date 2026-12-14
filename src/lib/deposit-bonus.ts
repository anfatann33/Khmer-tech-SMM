import Decimal from "decimal.js";

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export interface DepositBonusTier {
  minAmount: string;
  bonusPercent: string;
}

export interface ComputedDepositBonus {
  baseAmount: Decimal;
  bonusPercent: Decimal;
  bonusAmount: Decimal;
  creditedTotal: Decimal;
  matchedTier: DepositBonusTier | null;
}

/**
 * Parses and normalizes deposit bonus tiers from JSON or an array.
 * Keeps valid positive tiers (minAmount >= 1, 0 < bonusPercent <= 100) sorted by minAmount ascending.
 */
export function normalizeDepositBonusTiers(raw: unknown): DepositBonusTier[] {
  let list: unknown[] = [];
  if (typeof raw === "string") {
    if (!raw.trim()) return [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      return [];
    }
  } else if (Array.isArray(raw)) {
    list = raw;
  }

  const byMinAmount = new Map<string, DepositBonusTier>();
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const rec = item as { minAmount?: unknown; bonusPercent?: unknown };
    try {
      const min = new Decimal(String(rec.minAmount ?? "").trim());
      const pct = new Decimal(String(rec.bonusPercent ?? "").trim());
      if (
        !min.isFinite() ||
        !pct.isFinite() ||
        min.lt(1) ||
        min.gt(10_000) ||
        pct.lte(0) ||
        pct.gt(100)
      ) {
        continue;
      }
      const minKey = min.toDecimalPlaces(2).toString();
      byMinAmount.set(minKey, {
        minAmount: min.toDecimalPlaces(2).toString(),
        bonusPercent: pct.toDecimalPlaces(2).toString(),
      });
    } catch {
      continue;
    }
  }

  return Array.from(byMinAmount.values()).sort((a, b) =>
    new Decimal(a.minAmount).cmp(new Decimal(b.minAmount))
  );
}

/**
 * Computes the matching bonus for a deposit amount using the highest tier whose minAmount <= amount.
 */
export function computeDepositBonus(
  amount: Decimal.Value,
  tiers: DepositBonusTier[]
): ComputedDepositBonus {
  const base = new Decimal(amount || 0).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const sorted = normalizeDepositBonusTiers(tiers);

  let matched: DepositBonusTier | null = null;
  for (const tier of sorted) {
    if (base.gte(new Decimal(tier.minAmount))) {
      matched = tier;
    }
  }

  if (!matched || base.lte(0)) {
    return {
      baseAmount: base,
      bonusPercent: new Decimal(0),
      bonusAmount: new Decimal(0),
      creditedTotal: base,
      matchedTier: null,
    };
  }

  const pct = new Decimal(matched.bonusPercent);
  const bonusAmount = base.mul(pct).div(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const creditedTotal = base.plus(bonusAmount).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  return {
    baseAmount: base,
    bonusPercent: pct,
    bonusAmount,
    creditedTotal,
    matchedTier: matched,
  };
}
