BEGIN;

-- Enums
CREATE TYPE "DeliveryChannel" AS ENUM ('DIRECT', 'WHATSAPP', 'IFOOD', 'RAPPI', 'AIQFOME', 'OTHER');
CREATE TYPE "DeliveryStatus" AS ENUM ('PENDING_ACCEPTANCE', 'ACCEPTED', 'PREPARING', 'READY_FOR_DISPATCH', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELED');
CREATE TYPE "TaxRegime" AS ENUM ('SIMPLES_NACIONAL', 'LUCRO_PRESUMIDO', 'LUCRO_REAL', 'MEI');
CREATE TYPE "FiscalEnvironment" AS ENUM ('HOMOLOGATION', 'PRODUCTION');
CREATE TYPE "FiscalProvider" AS ENUM ('SIMULATED', 'FOCUS_NFE', 'NUVEM_FISCAL');
CREATE TYPE "FiscalEmissionModel" AS ENUM ('NFCE', 'NFE');
CREATE TYPE "FiscalEmissionStatus" AS ENUM ('PENDING', 'AUTHORIZED', 'REJECTED', 'CANCELED');

-- Order: offline sync fields
ALTER TABLE "Order"
  ADD COLUMN "clientRequestId" TEXT,
  ADD COLUMN "offlineCreatedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Order_organizationId_clientRequestId_key"
  ON "Order"("organizationId", "clientRequestId")
  WHERE "clientRequestId" IS NOT NULL;

-- Order: delivery fields
ALTER TABLE "Order"
  ADD COLUMN "deliveryChannel" "DeliveryChannel",
  ADD COLUMN "externalOrderId" TEXT,
  ADD COLUMN "deliveryStatus" "DeliveryStatus",
  ADD COLUMN "deliveryFee" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "deliveryAddressSnapshot" TEXT,
  ADD COLUMN "courierName" TEXT,
  ADD COLUMN "dispatchedAt" TIMESTAMP(3),
  ADD COLUMN "deliveredAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Order_organizationId_deliveryChannel_externalOrderId_key"
  ON "Order"("organizationId", "deliveryChannel", "externalOrderId")
  WHERE "deliveryChannel" IS NOT NULL AND "externalOrderId" IS NOT NULL;

-- FiscalConfig
CREATE TABLE "FiscalConfig" (
  "id"                TEXT NOT NULL,
  "organizationId"    TEXT NOT NULL,
  "cnpj"              TEXT NOT NULL,
  "inscricaoEstadual" TEXT,
  "regimeTributario"  "TaxRegime" NOT NULL,
  "environment"       "FiscalEnvironment" NOT NULL DEFAULT 'HOMOLOGATION',
  "provider"          "FiscalProvider" NOT NULL DEFAULT 'SIMULATED',
  "nfceSeries"        INTEGER NOT NULL DEFAULT 1,
  "nextNfceNumber"    INTEGER NOT NULL DEFAULT 1,
  "nfeSeries"         INTEGER NOT NULL DEFAULT 1,
  "nextNfeNumber"     INTEGER NOT NULL DEFAULT 1,
  "defaultCfop"       TEXT NOT NULL DEFAULT '5102',
  "defaultNcm"        TEXT NOT NULL DEFAULT '21069090',
  "defaultCsosn"      TEXT NOT NULL DEFAULT '102',
  "createdAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"         TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FiscalConfig_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FiscalConfig_organizationId_key" ON "FiscalConfig"("organizationId");

ALTER TABLE "FiscalConfig"
  ADD CONSTRAINT "FiscalConfig_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "FiscalConfig_cnpj_check" CHECK ("cnpj" ~ '^[0-9]{14}$'),
  ADD CONSTRAINT "FiscalConfig_cfop_check" CHECK ("defaultCfop" ~ '^[0-9]{4}$'),
  ADD CONSTRAINT "FiscalConfig_ncm_check" CHECK ("defaultNcm" ~ '^[0-9]{8}$'),
  ADD CONSTRAINT "FiscalConfig_series_check" CHECK ("nfceSeries" >= 1 AND "nfeSeries" >= 1 AND "nextNfceNumber" >= 1 AND "nextNfeNumber" >= 1);

-- FiscalEmission
CREATE TABLE "FiscalEmission" (
  "id"               TEXT NOT NULL,
  "organizationId"   TEXT NOT NULL,
  "orderId"          TEXT NOT NULL,
  "model"            "FiscalEmissionModel" NOT NULL,
  "series"           INTEGER NOT NULL,
  "number"           INTEGER NOT NULL,
  "status"           "FiscalEmissionStatus" NOT NULL DEFAULT 'PENDING',
  "accessKey"        TEXT,
  "protocol"         TEXT,
  "customerDocument" TEXT,
  "totalAmount"      DECIMAL(14,2) NOT NULL,
  "payloadJson"      JSONB NOT NULL,
  "responseJson"     JSONB,
  "errorMessage"     TEXT,
  "issuedById"       TEXT NOT NULL,
  "issuedAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "canceledAt"       TIMESTAMP(3),
  "cancelReason"     TEXT,
  CONSTRAINT "FiscalEmission_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FiscalEmission_id_organizationId_key" ON "FiscalEmission"("id", "organizationId");
CREATE UNIQUE INDEX "FiscalEmission_organizationId_model_series_number_key" ON "FiscalEmission"("organizationId", "model", "series", "number");
CREATE INDEX "FiscalEmission_organizationId_orderId_idx" ON "FiscalEmission"("organizationId", "orderId");
CREATE INDEX "FiscalEmission_organizationId_status_issuedAt_idx" ON "FiscalEmission"("organizationId", "status", "issuedAt");

ALTER TABLE "FiscalEmission"
  ADD CONSTRAINT "FiscalEmission_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "FiscalEmission_orderId_organizationId_fkey"
    FOREIGN KEY ("orderId", "organizationId") REFERENCES "Order"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "FiscalEmission_issuedById_organizationId_fkey"
    FOREIGN KEY ("issuedById", "organizationId") REFERENCES "User"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "FiscalEmission_total_check" CHECK ("totalAmount" > 0),
  ADD CONSTRAINT "FiscalEmission_series_check" CHECK ("series" >= 1 AND "number" >= 1);

-- DeliveryIntegration
CREATE TABLE "DeliveryIntegration" (
  "id"                      TEXT NOT NULL,
  "organizationId"          TEXT NOT NULL,
  "channel"                 "DeliveryChannel" NOT NULL,
  "enabled"                 BOOLEAN NOT NULL DEFAULT false,
  "webhookSecretEncrypted"  TEXT,
  "label"                   TEXT,
  "createdAt"               TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"               TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DeliveryIntegration_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DeliveryIntegration_id_organizationId_key" ON "DeliveryIntegration"("id", "organizationId");
CREATE UNIQUE INDEX "DeliveryIntegration_organizationId_channel_key" ON "DeliveryIntegration"("organizationId", "channel");

ALTER TABLE "DeliveryIntegration"
  ADD CONSTRAINT "DeliveryIntegration_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
