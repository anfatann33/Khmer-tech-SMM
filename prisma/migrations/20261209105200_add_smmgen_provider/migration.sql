-- CreateEnum
CREATE TYPE "SmmProvider" AS ENUM ('SMMFOLLOWS', 'SMMGEN');

-- DropIndex
DROP INDEX "Order_providerOrderId_idx";

-- DropIndex
DROP INDEX "Service_providerServiceId_key";

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "provider" "SmmProvider" NOT NULL DEFAULT 'SMMFOLLOWS';

-- AlterTable
ALTER TABLE "Service" ADD COLUMN     "provider" "SmmProvider" NOT NULL DEFAULT 'SMMFOLLOWS';

-- AlterTable
ALTER TABLE "StoreSettings" ADD COLUMN     "activeProvider" "SmmProvider" NOT NULL DEFAULT 'SMMFOLLOWS',
ADD COLUMN     "smmgenActivatedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Order_provider_providerOrderId_idx" ON "Order"("provider", "providerOrderId");

-- CreateIndex
CREATE INDEX "Service_provider_isActive_isProviderAvailable_idx" ON "Service"("provider", "isActive", "isProviderAvailable");

-- CreateIndex
CREATE UNIQUE INDEX "Service_provider_providerServiceId_key" ON "Service"("provider", "providerServiceId");
