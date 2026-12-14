ALTER TABLE "product_variants" ADD COLUMN "marketProvider" TEXT;
ALTER TABLE "product_variants" ADD COLUMN "marketExternalId" TEXT;
ALTER TABLE "product_variants" ADD COLUMN "marketPrice" DECIMAL;
ALTER TABLE "product_variants" ADD COLUMN "marketCurrency" TEXT DEFAULT 'USD';
ALTER TABLE "product_variants" ADD COLUMN "marketPriceUpdatedAt" DATETIME;

CREATE TABLE "tcg_market_price_history" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "variantId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "externalId" TEXT,
    "marketPrice" DECIMAL NOT NULL,
    "currency" TEXT NOT NULL,
    "sourceStatus" TEXT NOT NULL DEFAULT 'MANUAL',
    "capturedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "tcg_market_price_history_variantId_capturedAt_idx" ON "tcg_market_price_history"("variantId", "capturedAt");
CREATE INDEX "tcg_market_price_history_provider_capturedAt_idx" ON "tcg_market_price_history"("provider", "capturedAt");
