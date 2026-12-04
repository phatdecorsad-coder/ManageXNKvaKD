CREATE TYPE "Role" AS ENUM ('ADMIN', 'DIRECTOR', 'ACCOUNTANT', 'WAREHOUSE', 'SALES', 'TRADE');

CREATE TYPE "Status" AS ENUM ('DRAFT', 'TRANSIT', 'COMPLETED', 'CANCELLED');

CREATE TYPE "Direction" AS ENUM ('IMPORT', 'EXPORT', 'DOMESTIC');

CREATE TABLE "User" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "role" "Role" NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Audit" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "entity" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Audit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Product" (
  "id" TEXT NOT NULL,
  "sku" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "category" TEXT,
  "hsCode" TEXT,
  "origin" TEXT,
  "unit" TEXT,
  "minimumStock" DECIMAL(20,4),
  "imageUrl" TEXT,
  CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Partner" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "supplier" BOOLEAN NOT NULL DEFAULT false,
  "customer" BOOLEAN NOT NULL DEFAULT false,
  "country" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "address" TEXT,
  CONSTRAINT "Partner_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TradeOrder" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "direction" "Direction" NOT NULL,
  "partnerId" TEXT NOT NULL,
  "recognizedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dueAt" TIMESTAMP(3),
  "currency" TEXT NOT NULL DEFAULT 'VND',
  "exchangeRate" DECIMAL(20,6) NOT NULL,
  "incoterm" TEXT,
  "status" "Status" NOT NULL DEFAULT 'DRAFT',
  CONSTRAINT "TradeOrder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OrderLine" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "quantity" DECIMAL(20,4) NOT NULL,
  "unitPrice" DECIMAL(20,4) NOT NULL,
  "discountVnd" DECIMAL(20,2) NOT NULL DEFAULT 0) @db.Decimal(20,2,
  "lockedUnitCost" DECIMAL(20,4),
  CONSTRAINT "OrderLine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ImportTax" (
  "id" TEXT NOT NULL,
  "lineId" TEXT NOT NULL,
  "customsValue" DECIMAL(20,2) NOT NULL,
  "dutyRate" DECIMAL(9,6) NOT NULL,
  "otherTax" DECIMAL(20,2) NOT NULL DEFAULT 0) @db.Decimal(20,2,
  "vatRate" DECIMAL(9,6) NOT NULL,
  "nonDeductibleVat" DECIMAL(20,2) NOT NULL DEFAULT 0) @db.Decimal(20,2,
  CONSTRAINT "ImportTax_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Logistics" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL,
  "description" TEXT NOT NULL,
  "amountVnd" DECIMAL(20,2) NOT NULL,
  CONSTRAINT "Logistics_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Shipment" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "forwarder" TEXT,
  "container" TEXT,
  "billOfLading" TEXT,
  "departure" TIMESTAMP(3),
  "eta" TIMESTAMP(3),
  "arrivedAt" TIMESTAMP(3),
  CONSTRAINT "Shipment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Document" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "dueAt" TIMESTAMP(3),
  CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Warehouse" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  CONSTRAINT "Warehouse_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StockMovement" (
  "id" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "warehouseId" TEXT NOT NULL,
  "lineId" TEXT,
  "date" TIMESTAMP(3) NOT NULL,
  "quantitySigned" DECIMAL(20,4) NOT NULL,
  "unitCost" DECIMAL(20,4) NOT NULL,
  CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Payment" (
  "id" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL,
  "amountVnd" DECIMAL(20,2) NOT NULL,
  CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OperatingExpense" (
  "id" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL,
  "category" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "netAmount" DECIMAL(20,2) NOT NULL,
  "nonDeductibleVat" DECIMAL(20,2) NOT NULL DEFAULT 0) @db.Decimal(20,2,
  "paidAmount" DECIMAL(20,2) NOT NULL DEFAULT 0) @db.Decimal(20,2,
  CONSTRAINT "OperatingExpense_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IncomeTax" (
  "month" TEXT NOT NULL,
  "amount" DECIMAL(20,2) NOT NULL,
  CONSTRAINT "IncomeTax_pkey" PRIMARY KEY ("month")
);

CREATE TABLE "Setting" (
  "key" TEXT NOT NULL,
  "value" JSONB NOT NULL,
  CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

CREATE UNIQUE INDEX "Product_sku_key" ON "Product"("sku");

CREATE UNIQUE INDEX "Partner_code_key" ON "Partner"("code");

CREATE UNIQUE INDEX "TradeOrder_code_key" ON "TradeOrder"("code");

CREATE UNIQUE INDEX "ImportTax_lineId_key" ON "ImportTax"("lineId");

CREATE UNIQUE INDEX "Warehouse_code_key" ON "Warehouse"("code");

CREATE UNIQUE INDEX "StockMovement_reference_key" ON "StockMovement"("reference");

CREATE INDEX "StockMovement_productId_warehouseId_date_idx" ON "StockMovement"("productId","warehouseId","date");

CREATE UNIQUE INDEX "Payment_reference_key" ON "Payment"("reference");

CREATE UNIQUE INDEX "OperatingExpense_reference_key" ON "OperatingExpense"("reference");

ALTER TABLE "Audit" ADD CONSTRAINT "Audit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TradeOrder" ADD CONSTRAINT "TradeOrder_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "OrderLine" ADD CONSTRAINT "OrderLine_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "TradeOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "OrderLine" ADD CONSTRAINT "OrderLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ImportTax" ADD CONSTRAINT "ImportTax_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "OrderLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Logistics" ADD CONSTRAINT "Logistics_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "TradeOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "TradeOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Document" ADD CONSTRAINT "Document_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "TradeOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "OrderLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Payment" ADD CONSTRAINT "Payment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "TradeOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
