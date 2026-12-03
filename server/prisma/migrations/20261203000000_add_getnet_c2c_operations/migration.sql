ALTER TABLE "payments" ADD COLUMN "getnetOperationId" TEXT;
ALTER TABLE "payments" ADD COLUMN "getnetSaleType" INTEGER;
ALTER TABLE "payments" ADD COLUMN "getnetPrintOnPos" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "getnet_c2c_operation_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT,
    "orderNumber" TEXT,
    "paymentId" TEXT,
    "action" TEXT NOT NULL,
    "idPosTxs" TEXT,
    "operationId" TEXT,
    "saleType" INTEGER,
    "printOnPos" BOOLEAN NOT NULL DEFAULT false,
    "requestJson" TEXT,
    "responseJson" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "responseCode" TEXT,
    "responseMessage" TEXT,
    "errorMessage" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "getnet_c2c_operation_logs_orderId_createdAt_idx" ON "getnet_c2c_operation_logs"("orderId", "createdAt");
CREATE INDEX "getnet_c2c_operation_logs_paymentId_createdAt_idx" ON "getnet_c2c_operation_logs"("paymentId", "createdAt");
CREATE INDEX "getnet_c2c_operation_logs_action_createdAt_idx" ON "getnet_c2c_operation_logs"("action", "createdAt");
