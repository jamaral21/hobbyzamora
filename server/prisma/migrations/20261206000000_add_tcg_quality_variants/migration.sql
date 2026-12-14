ALTER TABLE "product_variants" ADD COLUMN "barcode" TEXT;
ALTER TABLE "product_variants" ADD COLUMN "barcodeFormat" TEXT DEFAULT 'CODE128';
ALTER TABLE "product_variants" ADD COLUMN "qualityCode" TEXT;
ALTER TABLE "product_variants" ADD COLUMN "imageUrl" TEXT;

CREATE UNIQUE INDEX "product_variants_sku_key" ON "product_variants"("sku");
CREATE UNIQUE INDEX "product_variants_barcode_key" ON "product_variants"("barcode");
CREATE UNIQUE INDEX "product_variants_productId_qualityCode_key" ON "product_variants"("productId", "qualityCode");
