import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { Badge } from '../design-system/Badge';
import { buildProductImageVariantUrl } from '../../lib/productImageVariants';
import { getDiscountedPrice, getProductDiscountPercent } from '../../lib/productPricing';

interface Product {
  id: string;
  name: string;
  price: number;
  discountPercent?: number;
  sku: string;
  category?: string;
  ean?: string | number | null;
  images: string[];
  stock: number;
  cost?: number;
  floorPrice?: number;
  isPresale?: boolean;
  variants?: Array<{ id: string; qualityCode?: string | null; stock: number }>;
}

export interface POSProductGridProps {
  products: Product[];
  onSelect: (product: Product, matchedVariantId?: string) => void;
}

function POSProductImage({ src, alt }: { src: string; alt: string }) {
  const original = String(src || '');
  const [imageSrc, setImageSrc] = useState(() => buildProductImageVariantUrl(original, 'card'));

  useEffect(() => {
    setImageSrc(buildProductImageVariantUrl(original, 'card'));
  }, [original]);

  return (
    <img
      src={imageSrc || original}
      alt={alt}
      loading="lazy"
      decoding="async"
      className="w-full h-full object-cover"
      onError={() => {
        if (imageSrc !== original) {
          setImageSrc(original);
          return;
        }
        setImageSrc('');
      }}
      style={imageSrc || original ? undefined : { display: 'none' }}
    />
  );
}

export function POSProductGrid({ products, onSelect }: POSProductGridProps) {
  if (products.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-muted-foreground">
        <Package className="w-10 h-10 mb-3 opacity-50" />
        <p className="text-sm">No se encontraron productos</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
      {products.map((product) => {
        const tcgVariants = (product.variants || []).filter((variant) => Boolean(variant.qualityCode));
        const availableTcgStock = tcgVariants.reduce((sum, variant) => sum + variant.stock, 0);
        const hasAvailableStock = product.stock > 0 || availableTcgStock > 0;
        const outOfStock = !product.isPresale && !hasAvailableStock;
        const lowStock = !product.isPresale && product.stock > 0 && product.stock < 10;
        const discountPercent = getProductDiscountPercent(product);
        const discountedPrice = getDiscountedPrice(product.price, discountPercent);

        return (
          <button
            key={product.id}
            onClick={() => !outOfStock && onSelect(product)}
            disabled={outOfStock}
            className={`p-3 bg-card rounded-xl border text-left transition-all ${
              outOfStock
                ? 'border-border opacity-50 cursor-not-allowed'
                : 'border-border hover:border-primary'
            }`}
          >
            <div className="aspect-square bg-secondary rounded-lg mb-2 overflow-hidden relative">
              <POSProductImage src={product.images[0]} alt={product.name} />
              {product.isPresale && (
                <span className="absolute top-1.5 left-1.5 text-[10px] bg-accent text-accent-foreground px-1.5 py-0.5 rounded">
                  Preventa
                </span>
              )}
              {outOfStock && (
                <div className="absolute inset-0 bg-background/60 flex items-center justify-center">
                  <span className="text-xs text-destructive font-medium">Agotado</span>
                </div>
              )}
            </div>
            <h3 className="text-xs text-foreground mb-1 line-clamp-2 leading-tight">
              {product.name}
            </h3>
            <div className="mb-2 space-y-0.5">
              <p className="text-[10px] text-muted-foreground font-medium">SKU: {product.sku}</p>
              {product.ean && (
                <p className="text-[10px] text-muted-foreground">EAN: {String(product.ean)}</p>
              )}
              {product.category && (
                <Badge variant="info" size="sm">{product.category}</Badge>
              )}
              {tcgVariants.length > 0 && (
                <Badge variant="default" size="sm">{tcgVariants.length} calidades</Badge>
              )}
            </div>
            <div className="flex items-center justify-between gap-1">
              <span className="flex flex-col text-sm font-medium tabular-nums">
                {discountPercent > 0 && (
                  <span className="text-[10px] text-muted-foreground line-through">
                    ${product.price.toLocaleString('es-CL')}
                  </span>
                )}
                <span className={discountPercent > 0 ? 'text-red-500' : 'text-foreground'}>
                  ${discountedPrice.toLocaleString('es-CL')}
                </span>
                {discountPercent > 0 && (
                  <span className="text-[9px] leading-tight font-semibold text-red-500">
                    -{discountPercent}%
                  </span>
                )}
              </span>
              <span className={`text-[10px] tabular-nums ${
                outOfStock ? 'text-destructive' : lowStock ? 'text-[#ffab00]' : 'text-muted-foreground'
              }`}>
                {product.isPresale ? 'Preventa' : tcgVariants.length > 0 ? `${product.stock} base · ${availableTcgStock} variantes` : `${product.stock} uds`}
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
