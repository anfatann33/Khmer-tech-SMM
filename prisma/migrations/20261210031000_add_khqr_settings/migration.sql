-- AlterTable
ALTER TABLE "StoreSettings"
  ADD COLUMN "khqrBakongAccountId" TEXT,
  ADD COLUMN "khqrMerchantName" TEXT NOT NULL DEFAULT 'Khmer Tech SMM',
  ADD COLUMN "khqrMerchantCity" TEXT NOT NULL DEFAULT 'Phnom Penh';

-- AlterTable
ALTER TABLE "WalletTopUp"
  ADD COLUMN "khqrMd5" TEXT;
