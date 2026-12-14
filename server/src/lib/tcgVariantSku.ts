export function createTcgVariantSku(productSku: string, qualityCode: string): string {
  const productSegment = productSku
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const qualitySegment = qualityCode.trim().toUpperCase();
  if (!productSegment || !/^[A-Z0-9][A-Z0-9_-]{0,11}$/.test(qualitySegment)) {
    throw new Error('SKU base o código de calidad inválido');
  }
  const sku = `${productSegment}-${qualitySegment}`;
  if (sku.length > 64) throw new Error('El SKU generado supera 64 caracteres');
  return sku;
}
