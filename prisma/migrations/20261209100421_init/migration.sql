-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('CUSTOMER', 'ADMIN');

-- CreateEnum
CREATE TYPE "PricingUnit" AS ENUM ('PER_1000', 'PER_PACKAGE');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING_REVIEW', 'CONFIRMED', 'REJECTED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "FulfillmentStatus" AS ENUM ('AWAITING_PAYMENT', 'READY_TO_SUBMIT', 'SUBMITTING', 'PENDING', 'IN_PROGRESS', 'PROCESSING', 'COMPLETED', 'PARTIAL', 'CANCELED', 'CANCEL_PENDING', 'FAILED', 'NEEDS_REVIEW');

-- CreateEnum
CREATE TYPE "ProviderMode" AS ENUM ('DEMO', 'LIVE');

-- CreateEnum
CREATE TYPE "CancelStatus" AS ENUM ('NONE', 'PENDING', 'CONFIRMED', 'REJECTED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'CUSTOMER',
    "locale" TEXT NOT NULL DEFAULT 'en',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "brandName" TEXT NOT NULL DEFAULT 'Khmer Tech SMM',
    "defaultMarkupPercent" DECIMAL(10,4) NOT NULL DEFAULT 35.0000,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "paymentInstructionsEn" TEXT NOT NULL DEFAULT 'Transfer via ABA Pay / KHQR or Wing and enter your transaction reference ID below. Our team reviews payments promptly.',
    "paymentInstructionsKm" TEXT NOT NULL DEFAULT 'សូមផ្ទេរប្រាក់តាម ABA Pay / KHQR ឬ Wing រួចបញ្ចូលលេខយោងប្រតិបត្តិការខាងក្រោម។ ក្រុមការងារយើងនឹងពិនិត្យ និងអនុម័តយ៉ាងឆាប់រហ័ស។',
    "lastProviderSyncAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Service" (
    "id" TEXT NOT NULL,
    "providerServiceId" INTEGER NOT NULL,
    "providerName" TEXT NOT NULL,
    "customName" TEXT,
    "customDescriptionEn" TEXT,
    "customDescriptionKm" TEXT,
    "platform" TEXT NOT NULL DEFAULT 'Other',
    "providerCategory" TEXT NOT NULL,
    "customCategory" TEXT,
    "type" TEXT NOT NULL DEFAULT 'Default',
    "pricingUnit" "PricingUnit" NOT NULL DEFAULT 'PER_1000',
    "isTypeSupported" BOOLEAN NOT NULL DEFAULT true,
    "providerRate" DECIMAL(12,6) NOT NULL,
    "customRetailPrice" DECIMAL(12,6),
    "minQuantity" INTEGER NOT NULL,
    "maxQuantity" INTEGER NOT NULL,
    "supportsRefill" BOOLEAN NOT NULL DEFAULT false,
    "supportsCancel" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "isProviderAvailable" BOOLEAN NOT NULL DEFAULT true,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "checkoutToken" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "serviceNameSnapshot" TEXT NOT NULL,
    "serviceTypeSnapshot" TEXT NOT NULL,
    "pricingUnitSnapshot" "PricingUnit" NOT NULL,
    "unitRetailPriceSnapshot" DECIMAL(12,6) NOT NULL,
    "unitWholesalePriceSnapshot" DECIMAL(12,6) NOT NULL,
    "retailTotal" DECIMAL(12,4) NOT NULL,
    "estimatedWholesaleTotal" DECIMAL(12,4) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "supportsRefillSnapshot" BOOLEAN NOT NULL DEFAULT false,
    "supportsCancelSnapshot" BOOLEAN NOT NULL DEFAULT false,
    "targetLink" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "commentsText" TEXT,
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "paymentMethod" TEXT NOT NULL DEFAULT 'KHQR / Bank Transfer',
    "paymentReference" TEXT NOT NULL,
    "paymentNotes" TEXT,
    "paymentReviewedAt" TIMESTAMP(3),
    "paymentReviewedById" TEXT,
    "fulfillmentStatus" "FulfillmentStatus" NOT NULL DEFAULT 'AWAITING_PAYMENT',
    "submissionClaimId" TEXT,
    "submissionAttemptedAt" TIMESTAMP(3),
    "providerMode" "ProviderMode" NOT NULL DEFAULT 'DEMO',
    "providerOrderId" TEXT,
    "providerStatusRaw" TEXT,
    "providerCharge" DECIMAL(12,6),
    "providerCurrency" TEXT,
    "startCount" INTEGER,
    "remains" INTEGER,
    "lastStatusSyncAt" TIMESTAMP(3),
    "lastError" TEXT,
    "needsAdminReview" BOOLEAN NOT NULL DEFAULT false,
    "reviewReason" TEXT,
    "providerRefillId" TEXT,
    "refillStatus" TEXT,
    "cancelRequestedAt" TIMESTAMP(3),
    "cancelStatus" "CancelStatus" NOT NULL DEFAULT 'NONE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminAuditLog" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "detailsJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Service_providerServiceId_key" ON "Service"("providerServiceId");

-- CreateIndex
CREATE INDEX "Service_platform_isActive_isProviderAvailable_idx" ON "Service"("platform", "isActive", "isProviderAvailable");

-- CreateIndex
CREATE INDEX "Service_providerCategory_idx" ON "Service"("providerCategory");

-- CreateIndex
CREATE UNIQUE INDEX "Order_orderNumber_key" ON "Order"("orderNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Order_checkoutToken_key" ON "Order"("checkoutToken");

-- CreateIndex
CREATE UNIQUE INDEX "Order_submissionClaimId_key" ON "Order"("submissionClaimId");

-- CreateIndex
CREATE INDEX "Order_userId_createdAt_idx" ON "Order"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Order_paymentStatus_fulfillmentStatus_idx" ON "Order"("paymentStatus", "fulfillmentStatus");

-- CreateIndex
CREATE INDEX "Order_needsAdminReview_idx" ON "Order"("needsAdminReview");

-- CreateIndex
CREATE INDEX "Order_providerOrderId_idx" ON "Order"("providerOrderId");

-- CreateIndex
CREATE INDEX "AdminAuditLog_createdAt_idx" ON "AdminAuditLog"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "AdminAuditLog_entityType_entityId_idx" ON "AdminAuditLog"("entityType", "entityId");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminAuditLog" ADD CONSTRAINT "AdminAuditLog_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
