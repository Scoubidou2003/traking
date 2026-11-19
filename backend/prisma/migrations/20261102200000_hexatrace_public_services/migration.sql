-- CreateEnum
CREATE TYPE "ServiceLevel" AS ENUM ('STANDARD', 'EXPRESS', 'RELAY');

-- CreateEnum
CREATE TYPE "BookingSource" AS ENUM ('BACKOFFICE', 'ONLINE');

-- CreateEnum
CREATE TYPE "DeliveryRequestType" AS ENUM ('RESCHEDULE', 'HOLD_AT_AGENCY', 'INSTRUCTIONS');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('PENDING', 'HANDLED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ContactKind" AS ENUM ('SUPPORT', 'BUSINESS', 'CLAIM');

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "userId" TEXT;

-- CreateTable
CREATE TABLE "delivery_requests" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "shipmentId" TEXT NOT NULL,
    "type" "DeliveryRequestType" NOT NULL,
    "requestedDate" DATE,
    "agencyId" TEXT,
    "instructions" TEXT,
    "status" "RequestStatus" NOT NULL DEFAULT 'PENDING',
    "handledBy" TEXT,
    "handledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact_requests" (
    "id" TEXT NOT NULL,
    "kind" "ContactKind" NOT NULL,
    "tenantId" TEXT,
    "trackingNumber" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "company" TEXT,
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'PENDING',
    "handledBy" TEXT,
    "handledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contact_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "delivery_requests_tenantId_status_idx" ON "delivery_requests"("tenantId", "status");

-- CreateIndex
CREATE INDEX "delivery_requests_shipmentId_idx" ON "delivery_requests"("shipmentId");

-- CreateIndex
CREATE INDEX "contact_requests_kind_status_idx" ON "contact_requests"("kind", "status");

-- CreateIndex
CREATE INDEX "contact_requests_tenantId_status_idx" ON "contact_requests"("tenantId", "status");

-- CreateIndex
CREATE INDEX "customers_userId_idx" ON "customers"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "customers_tenantId_userId_key" ON "customers"("tenantId", "userId");

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_requests" ADD CONSTRAINT "delivery_requests_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_requests" ADD CONSTRAINT "delivery_requests_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "shipments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_requests" ADD CONSTRAINT "delivery_requests_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "agencies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_requests" ADD CONSTRAINT "contact_requests_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

