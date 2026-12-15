CREATE TABLE "price_review_states" (
    "variantId" TEXT NOT NULL PRIMARY KEY,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "previousPrice" DECIMAL,
    "resolvedPrice" DECIMAL,
    "resolvedBy" TEXT,
    "resolvedAt" DATETIME,
    "labelNeedsReprint" BOOLEAN NOT NULL DEFAULT false,
    "labelPrice" DECIMAL,
    CONSTRAINT "price_review_states_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "product_variants" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "price_review_states_status_idx" ON "price_review_states"("status");

CREATE TABLE "price_history_snapshots" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "variantId" TEXT NOT NULL,
    "marketPrice" DECIMAL,
    "marketCurrency" TEXT,
    "salePrice" DECIMAL NOT NULL,
    "cost" DECIMAL NOT NULL,
    "capturedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "price_history_snapshots_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "product_variants" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "price_history_snapshots_variantId_capturedAt_idx" ON "price_history_snapshots"("variantId", "capturedAt");
