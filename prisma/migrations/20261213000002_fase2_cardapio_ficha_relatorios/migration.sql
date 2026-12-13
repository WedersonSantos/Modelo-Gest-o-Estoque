BEGIN;

-- Organization: slug + publicMenuEnabled
ALTER TABLE "Organization"
  ADD COLUMN "slug" TEXT,
  ADD COLUMN "publicMenuEnabled" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Organization" ADD CONSTRAINT "Organization_slug_key" UNIQUE ("slug");

ALTER TABLE "Organization" ADD CONSTRAINT "org_public_menu_requires_slug" CHECK (
  "publicMenuEnabled" = false
  OR ("slug" IS NOT NULL AND length(trim("slug")) >= 3)
);

-- MenuItem: category
ALTER TABLE "MenuItem" ADD COLUMN "category" TEXT;

-- MenuItemIngredient
CREATE TABLE "MenuItemIngredient" (
  "id"             TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "menuItemId"     TEXT NOT NULL,
  "productId"      TEXT NOT NULL,
  "quantity"       DECIMAL(14,4) NOT NULL,
  "unit"           "Unit" NOT NULL,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MenuItemIngredient_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "MenuItemIngredient"
  ADD CONSTRAINT "MenuItemIngredient_quantity_check" CHECK ("quantity" > 0),
  ADD CONSTRAINT "MenuItemIngredient_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "MenuItemIngredient_menuItemId_organizationId_fkey"
    FOREIGN KEY ("menuItemId", "organizationId") REFERENCES "MenuItem"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "MenuItemIngredient_productId_organizationId_fkey"
    FOREIGN KEY ("productId", "organizationId") REFERENCES "Product"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "MenuItemIngredient_id_organizationId_key"
  ON "MenuItemIngredient"("id", "organizationId");

CREATE UNIQUE INDEX "MenuItemIngredient_organizationId_menuItemId_productId_key"
  ON "MenuItemIngredient"("organizationId", "menuItemId", "productId");

CREATE INDEX "MenuItemIngredient_organizationId_menuItemId_idx"
  ON "MenuItemIngredient"("organizationId", "menuItemId");

-- Order: stockDeductedAt
ALTER TABLE "Order" ADD COLUMN "stockDeductedAt" TIMESTAMP(3);

-- N2: Relax stock constraints to allow negative balance from recipe deduction
-- Drop the existing check that blocks currentStock < 0 in Product
ALTER TABLE "Product" DROP CONSTRAINT IF EXISTS "product_stock_limits";
ALTER TABLE "Product" ADD CONSTRAINT "product_stock_limits" CHECK (
  "minimumStock" >= 0 AND "idealStock" >= "minimumStock" AND "averageCost" >= 0
);

-- Drop the existing check that blocks stockAfter < 0 in StockMovement
ALTER TABLE "StockMovement" DROP CONSTRAINT IF EXISTS "movement_values";
ALTER TABLE "StockMovement" ADD CONSTRAINT "movement_values" CHECK (
  "quantity" > 0 AND "unitCost" >= 0 AND "totalCost" >= 0
  AND (("direction" = 'IN' AND "stockAfter" = "stockBefore" + "quantity")
    OR ("direction" = 'OUT' AND "stockAfter" = "stockBefore" - "quantity"))
  AND ("type" NOT IN ('PURCHASE', 'ADJUSTMENT_IN') OR "direction" = 'IN')
  AND ("type" NOT IN ('CONSUMPTION', 'ADJUSTMENT_OUT', 'LOSS') OR "direction" = 'OUT')
);

COMMIT;
