-- AlterTable
ALTER TABLE "Service"
  ALTER COLUMN "providerRate" TYPE DECIMAL(18,6),
  ALTER COLUMN "customRetailPrice" TYPE DECIMAL(18,6);

-- AlterTable
ALTER TABLE "Order"
  ALTER COLUMN "unitRetailPriceSnapshot" TYPE DECIMAL(18,6),
  ALTER COLUMN "unitWholesalePriceSnapshot" TYPE DECIMAL(18,6),
  ALTER COLUMN "retailTotal" TYPE DECIMAL(18,4),
  ALTER COLUMN "estimatedWholesaleTotal" TYPE DECIMAL(18,4),
  ALTER COLUMN "providerCharge" TYPE DECIMAL(18,6);
