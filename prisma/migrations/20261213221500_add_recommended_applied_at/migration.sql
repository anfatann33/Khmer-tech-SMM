-- Track one-time automatic publishing of curated recommended SMMGen services
ALTER TABLE "StoreSettings" ADD COLUMN IF NOT EXISTS "recommendedAppliedAt" TIMESTAMP(3);
