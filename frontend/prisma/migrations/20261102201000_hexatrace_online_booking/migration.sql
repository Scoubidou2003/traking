-- AlterTable
ALTER TABLE "shipments" ADD COLUMN     "bookingSource" "BookingSource" NOT NULL DEFAULT 'BACKOFFICE',
ADD COLUMN     "currency" TEXT,
ADD COLUMN     "pickupAddress" JSONB,
ADD COLUMN     "pickupRequested" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "quotedPriceMinor" INTEGER,
ADD COLUMN     "serviceLevel" "ServiceLevel" NOT NULL DEFAULT 'STANDARD';

-- CreateIndex
CREATE INDEX "shipments_tenantId_bookingSource_idx" ON "shipments"("tenantId", "bookingSource");

