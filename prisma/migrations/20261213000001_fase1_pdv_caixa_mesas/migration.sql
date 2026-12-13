BEGIN;

-- CreateEnum
CREATE TYPE "OrderPaymentStatus" AS ENUM ('PENDING', 'PAID', 'CANCELED');

-- CreateEnum
CREATE TYPE "DiningTableStatus" AS ENUM ('FREE', 'OCCUPIED', 'RESERVED');

-- CreateEnum
CREATE TYPE "CashSessionStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'CREDIT', 'DEBIT', 'PIX');

-- AlterTable Order: add tableId (FK added after DiningTable is created), paymentStatus, paidAt
ALTER TABLE "Order" ADD COLUMN "tableId" TEXT;
ALTER TABLE "Order" ADD COLUMN "paymentStatus" "OrderPaymentStatus" NOT NULL DEFAULT 'PENDING';
ALTER TABLE "Order" ADD COLUMN "paidAt" TIMESTAMP(3);

-- CreateTable DiningTable
CREATE TABLE "DiningTable" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "label" TEXT,
    "capacity" INTEGER,
    "status" "DiningTableStatus" NOT NULL DEFAULT 'FREE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DiningTable_pkey" PRIMARY KEY ("id")
);

-- CreateTable CashSession
CREATE TABLE "CashSession" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "openedById" TEXT NOT NULL,
    "closedById" TEXT,
    "status" "CashSessionStatus" NOT NULL DEFAULT 'OPEN',
    "openingBalance" DECIMAL(14,2) NOT NULL,
    "expectedBalance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "closingBalance" DECIMAL(14,2),
    "notes" TEXT,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    CONSTRAINT "CashSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable OrderPayment
CREATE TABLE "OrderPayment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "cashSessionId" TEXT NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "receivedAmount" DECIMAL(14,2),
    "changeAmount" DECIMAL(14,2),
    "splitIndex" INTEGER,
    "splitTotal" INTEGER,
    "paidById" TEXT NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrderPayment_pkey" PRIMARY KEY ("id")
);

-- Unique indexes DiningTable
CREATE UNIQUE INDEX "DiningTable_id_organizationId_key" ON "DiningTable"("id", "organizationId");
CREATE UNIQUE INDEX "DiningTable_organizationId_number_key" ON "DiningTable"("organizationId", "number");
CREATE INDEX "DiningTable_organizationId_status_idx" ON "DiningTable"("organizationId", "status");

-- Unique indexes CashSession
CREATE UNIQUE INDEX "CashSession_id_organizationId_key" ON "CashSession"("id", "organizationId");
CREATE INDEX "CashSession_organizationId_status_idx" ON "CashSession"("organizationId", "status");

-- Unique indexes OrderPayment
CREATE UNIQUE INDEX "OrderPayment_id_organizationId_key" ON "OrderPayment"("id", "organizationId");
CREATE INDEX "OrderPayment_organizationId_orderId_idx" ON "OrderPayment"("organizationId", "orderId");
CREATE INDEX "OrderPayment_organizationId_cashSessionId_idx" ON "OrderPayment"("organizationId", "cashSessionId");

-- Index Order.paymentStatus
CREATE INDEX "Order_organizationId_paymentStatus_idx" ON "Order"("organizationId", "paymentStatus");

-- FK DiningTable -> Organization
ALTER TABLE "DiningTable" ADD CONSTRAINT "DiningTable_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- FK Order -> DiningTable (compound, same org)
ALTER TABLE "Order" ADD CONSTRAINT "Order_tableId_organizationId_fkey"
  FOREIGN KEY ("tableId", "organizationId") REFERENCES "DiningTable"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- FK CashSession -> Organization
ALTER TABLE "CashSession" ADD CONSTRAINT "CashSession_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- FK CashSession -> User (opener, compound)
ALTER TABLE "CashSession" ADD CONSTRAINT "CashSession_openedById_organizationId_fkey"
  FOREIGN KEY ("openedById", "organizationId") REFERENCES "User"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- FK CashSession -> User (closer, compound, nullable)
ALTER TABLE "CashSession" ADD CONSTRAINT "CashSession_closedById_organizationId_fkey"
  FOREIGN KEY ("closedById", "organizationId") REFERENCES "User"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- FK OrderPayment -> Organization
ALTER TABLE "OrderPayment" ADD CONSTRAINT "OrderPayment_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- FK OrderPayment -> Order (compound)
ALTER TABLE "OrderPayment" ADD CONSTRAINT "OrderPayment_orderId_organizationId_fkey"
  FOREIGN KEY ("orderId", "organizationId") REFERENCES "Order"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- FK OrderPayment -> CashSession (compound)
ALTER TABLE "OrderPayment" ADD CONSTRAINT "OrderPayment_cashSessionId_organizationId_fkey"
  FOREIGN KEY ("cashSessionId", "organizationId") REFERENCES "CashSession"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- FK OrderPayment -> User (payer, compound)
ALTER TABLE "OrderPayment" ADD CONSTRAINT "OrderPayment_paidById_organizationId_fkey"
  FOREIGN KEY ("paidById", "organizationId") REFERENCES "User"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
