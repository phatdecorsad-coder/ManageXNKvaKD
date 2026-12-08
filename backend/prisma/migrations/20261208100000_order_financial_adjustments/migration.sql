ALTER TABLE "TradeOrder"
    ADD COLUMN "orderTaxRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
    ADD COLUMN "orderTaxNote" TEXT,
    ADD COLUMN "otherCharges" JSONB;
