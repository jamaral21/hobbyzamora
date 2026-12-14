ALTER TABLE "orders" ADD COLUMN "origin" TEXT;
ALTER TABLE "order_items" ADD COLUMN "listPrice" DECIMAL;
ALTER TABLE "order_items" ADD COLUMN "finalPrice" DECIMAL;
ALTER TABLE "order_items" ADD COLUMN "reason" TEXT;
ALTER TABLE "order_items" ADD COLUMN "approvedBy" TEXT;

CREATE TABLE "trade_ins" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "value" DECIMAL NOT NULL,
    "destination" TEXT NOT NULL,
    "resalePrice" DECIMAL,
    "photoUrl" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "trade_ins_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "trade_ins_orderId_idx" ON "trade_ins"("orderId");