-- Add configurable admin deposit bonus tiers and snapshot bonus fields on wallet top-ups
ALTER TABLE "StoreSettings" ADD COLUMN IF NOT EXISTS "depositBonusTiersJson" TEXT;

ALTER TABLE "WalletTopUp"
  ADD COLUMN IF NOT EXISTS "bonusPercent" DECIMAL(10,4) NOT NULL DEFAULT 0.0000,
  ADD COLUMN IF NOT EXISTS "bonusAmount" DECIMAL(18,4) NOT NULL DEFAULT 0.0000,
  ADD COLUMN IF NOT EXISTS "creditedTotal" DECIMAL(18,4) NOT NULL DEFAULT 0.0000;
