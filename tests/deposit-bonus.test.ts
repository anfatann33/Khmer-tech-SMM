import { describe, expect, it } from "vitest";
import { computeDepositBonus, normalizeDepositBonusTiers } from "@/lib/deposit-bonus";

describe("Deposit Bonus Tiers", () => {
  it("normalizes, deduplicates, and sorts bonus tiers ascending", () => {
    const tiers = normalizeDepositBonusTiers(
      JSON.stringify([
        { minAmount: "50", bonusPercent: "10" },
        { minAmount: "10", bonusPercent: "5" },
        { minAmount: "50", bonusPercent: "12" },
        { minAmount: "0", bonusPercent: "5" },
        { minAmount: "100", bonusPercent: "150" },
      ])
    );

    expect(tiers).toEqual([
      { minAmount: "10", bonusPercent: "5" },
      { minAmount: "50", bonusPercent: "12" },
    ]);
  });

  it("picks the highest matching tier and calculates exact decimal bonus + credited total", () => {
    const tiers = [
      { minAmount: "10", bonusPercent: "5" },
      { minAmount: "50", bonusPercent: "10" },
    ];

    const below = computeDepositBonus("5", tiers);
    expect(below.bonusAmount.toFixed(2)).toBe("0.00");
    expect(below.creditedTotal.toFixed(2)).toBe("5.00");

    const tier1 = computeDepositBonus("25", tiers);
    expect(tier1.bonusPercent.toFixed(2)).toBe("5.00");
    expect(tier1.bonusAmount.toFixed(2)).toBe("1.25");
    expect(tier1.creditedTotal.toFixed(2)).toBe("26.25");

    const tier2 = computeDepositBonus("50", tiers);
    expect(tier2.bonusPercent.toFixed(2)).toBe("10.00");
    expect(tier2.bonusAmount.toFixed(2)).toBe("5.00");
    expect(tier2.creditedTotal.toFixed(2)).toBe("55.00");
  });
});
