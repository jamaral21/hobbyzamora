import { useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw, Save, Trash2, Upload } from 'lucide-react';
import { Badge } from '../design-system/Badge';
import { Button } from '../design-system/Button';
import { Card } from '../design-system/Card';
import { getCandidateMarketPrice, PriceChartingLink, type MarketPriceSelection } from './PriceChartingLink';
import { TcgBarcodePrintButton } from './TcgBarcodePrintButton';
import { TcgMarketPriceLink } from './TcgMarketPriceLink';
import { exchangeRateAPI, productsAPI, pricesAPI, tcgQualityConfigAPI, tcgVariantAPI, type Product, type TcgQualityConfigItem, type TcgVariant } from '../../lib/api';

const money = (value: number) => `$${Math.round(value).toLocaleString('es-CL')}`;

export function TcgVariantsInlineSection({ product, productName, productPrice, onCreateParent }: { product?: Product; productName: string; productPrice: number; onCreateParent?: (variantPrice: number) => Promise<Product> }) {
  const [activeProduct, setActiveProduct] = useState<Product | undefined>(product);
  const [qualities, setQualities] = useState<TcgQualityConfigItem[]>([]);
  const [variants, setVariants] = useState<TcgVariant[]>([]);
  const [qualityCode, setQualityCode] = useState('');
  const [stock, setStock] = useState('0');
  const [price, setPrice] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [selection, setSelection] = useState<MarketPriceSelection | null>(null);
  const [convertingPrice, setConvertingPrice] = useState(false);
  const [priceMessage, setPriceMessage] = useState('');
  const [priceNeedsInput, setPriceNeedsInput] = useState(false);
  const conversionVersion = useRef(0);
  const [searchKey, setSearchKey] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const imageInput = useRef<HTMLInputElement>(null);

  const load = async (targetProduct = product) => {
    if (!targetProduct) {
      setLoading(false);
      tcgQualityConfigAPI.get()
        .then((qualityResult) => setQualities(qualityResult.qualities.filter((quality) => quality.active)))
        .catch((requestError) => setError(requestError instanceof Error ? requestError.message : 'No se pudieron cargar las variantes TCG.'));
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [qualityResult, variantResult] = await Promise.all([
        tcgQualityConfigAPI.get(),
        tcgVariantAPI.listAdmin(targetProduct.id),
      ]);
      setQualities(qualityResult.qualities.filter((quality) => quality.active));
      setVariants(variantResult.variants);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudieron cargar las variantes TCG.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setActiveProduct(product);
    let cancelled = false;
    const targetProduct = product;

    if (!targetProduct) {
      setLoading(true);
      tcgQualityConfigAPI.get()
        .then((qualityResult) => {
          if (!cancelled) {
            setQualities(qualityResult.qualities.filter((quality) => quality.active));
            setLoading(false);
          }
        })
        .catch((requestError) => {
          if (!cancelled) {
            setError(requestError instanceof Error ? requestError.message : 'No se pudieron cargar las variantes TCG.');
            setLoading(false);
          }
        });
    } else {
      void load(targetProduct);
    }

    return () => { cancelled = true; };
  }, [product?.id]);

  useEffect(() => {
    const handlePriceUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ productId: string }>).detail;
      if (activeProduct && detail?.productId === activeProduct.id) void load(activeProduct);
    };
    window.addEventListener('tcg-market-price-updated', handlePriceUpdated);
    return () => window.removeEventListener('tcg-market-price-updated', handlePriceUpdated);
  }, [activeProduct?.id]);

  useEffect(() => () => { conversionVersion.current += 1; }, []);

  const selectMarketPrice = async (value: MarketPriceSelection | null) => {
    const version = ++conversionVersion.current;
    setSelection(value);
    setPriceMessage('');
    setPriceNeedsInput(false);
    setConvertingPrice(false);
    if (!value) return;
    const marketPrice = getCandidateMarketPrice(value.candidate);
    if (!marketPrice) {
      setPriceMessage('El resultado no tiene precio de mercado disponible. Ingresa el precio de la variante manualmente.');
      setPriceNeedsInput(true);
      return;
    }
    setConvertingPrice(true);
    try {
      const { rates } = await exchangeRateAPI.get();
      if (version !== conversionVersion.current) return;
      const rate = rates[marketPrice.currency];
      if (!Number.isFinite(rate) || rate <= 0) throw new Error('No hay tipo de cambio disponible.');
      const converted = Math.round(marketPrice.amount * rate / 500) * 500;
      if (converted <= 0) throw new Error('El precio convertido es menor al mínimo de redondeo.');
      setPrice(String(converted));
      setPriceMessage(`Precio de mercado: ${marketPrice.amount.toLocaleString('es-CL')} ${marketPrice.currency}, convertido y redondeado a CLP. Puedes modificarlo.`);
    } catch (requestError) {
      if (version !== conversionVersion.current) return;
      const message = requestError instanceof Error ? requestError.message : 'No se pudo convertir el precio.';
      setPriceMessage(`${message} Ingresa el precio de la variante manualmente.`);
      setPriceNeedsInput(true);
    } finally {
      if (version === conversionVersion.current) setConvertingPrice(false);
    }
  };

  const reset = () => {
    conversionVersion.current += 1;
    setConvertingPrice(false);
    setPriceMessage('');
    setPriceNeedsInput(false);
    setEditingId(null);
    setQualityCode('');
    setStock('0');
    setPrice('');
    setImageUrl(activeProduct?.images?.find((image) => image.startsWith('/uploads/products/')) || '');
    setSelection(null);
    setSearchKey((current) => current + 1);
  };

  const edit = (variant: TcgVariant) => {
    conversionVersion.current += 1;
    setConvertingPrice(false);
    setPriceMessage('');
    setPriceNeedsInput(false);
    setEditingId(variant.id);
    setQualityCode(variant.qualityCode);
    setStock(String(variant.stock));
    setPrice(String(variant.price));
    setImageUrl(variant.imageUrl);
    setSelection(null);
    setSearchKey((current) => current + 1);
  };

  const upload = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const result = await productsAPI.uploadImage(file);
      setImageUrl(result.url);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'No se pudo subir la foto.');
    } finally {
      setUploading(false);
      if (imageInput.current) imageInput.current.value = '';
    }
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const variantPrice = Number(price || productPrice);
      const resolvedProduct = activeProduct ?? (onCreateParent ? await onCreateParent(variantPrice) : null);
      if (!resolvedProduct) throw new Error('Crea el producto padre primero.');
      setActiveProduct(resolvedProduct);
      const payload = { qualityCode, stock: Number(stock), imageUrl, price: variantPrice };
      const created = editingId
        ? await tcgVariantAPI.update(resolvedProduct.id, editingId, payload)
        : await tcgVariantAPI.create(resolvedProduct.id, payload);
      setEditingId(created.variant.id);
      if (selection?.provider === 'POKEWALLET') {
        await tcgVariantAPI.setPokeWalletId(resolvedProduct.id, created.variant.id, selection.candidate.id, {
          searchQuery: selection.searchQuery,
          searchGame: selection.searchGame,
        });
      } else if (selection?.provider === 'PRICECHARTING') {
        await tcgVariantAPI.setPriceChartingId(resolvedProduct.id, created.variant.id, selection.candidate.id);
      }
      await load(resolvedProduct);
      reset();
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : 'No se pudo guardar la variante.';
      if (/Ya existe una variante|P2002|ya existe/i.test(message)) {
        setError('La variante ya existe en este producto. Verifica su calidad o actualiza el stock.');
      } else {
        setError(message);
      }
    } finally {
      setSaving(false);
    }
  };

  const remove = async (variant: TcgVariant) => {
    if (!window.confirm(`¿Eliminar la variante ${variant.qualityCode}?`)) return;
    setError('');
    try {
      if (!activeProduct) throw new Error('Crea el producto padre primero.');
      await tcgVariantAPI.remove(activeProduct.id, variant.id);
      await load(activeProduct);
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : 'No se pudo eliminar la variante.');
    }
  };

  const syncPrice = async (variant: TcgVariant) => {
    setSyncingId(variant.id);
    setError('');
    try {
      await pricesAPI.sync(variant.id);
      await load(activeProduct);
    } catch (syncError) {
      setError(syncError instanceof Error ? syncError.message : 'No se pudo actualizar el precio de mercado.');
    } finally {
      setSyncingId(null);
    }
  };

  return (
    <section className="space-y-4 border-t border-border pt-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-foreground">Variantes TCG</h3>
          <p className="mt-1 text-xs text-muted-foreground">El precio de cada calidad se guarda en CLP. El proveedor de mercado puede actualizarlo.</p>
        </div>
        <Badge variant="info">{variants.length} {variants.length === 1 ? 'calidad' : 'calidades'}</Badge>
      </header>

      <Card className="space-y-4 p-4">
        <h4 className="text-sm font-semibold text-foreground">{editingId ? 'Editar calidad' : 'Agregar calidad'}</h4>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm text-muted-foreground">Calidad
            <select value={qualityCode} onChange={(event) => setQualityCode(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-input px-3 text-foreground">
              <option value="">Selecciona calidad</option>
              {qualities.map((quality) => <option key={quality.code} value={quality.code}>{quality.name} ({quality.code})</option>)}
            </select>
          </label>
          <label className="block text-sm text-muted-foreground">Stock
            <input type="number" min="0" step="1" value={stock} onChange={(event) => setStock(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-input px-3 text-foreground" />
          </label>
          <label className="block text-sm text-muted-foreground">Precio de la variante (CLP)
            <input type="number" min="1" step="1" value={price} placeholder={productPrice > 0 ? String(productPrice) : 'Ingresa el precio'} onChange={(event) => {
              const value = event.target.value;
              conversionVersion.current += 1;
              setConvertingPrice(false);
              setPrice(value);
              if (Number(value) > 0) {
                setPriceNeedsInput(false);
                setPriceMessage('');
              }
            }} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-input px-3 text-foreground" />
          </label>
        </div>
        {convertingPrice && <p role="status" className="text-xs text-muted-foreground">Convirtiendo precio a CLP…</p>}
        {priceMessage && <p role={priceNeedsInput ? 'alert' : 'status'} className={`text-xs ${priceNeedsInput ? 'text-destructive' : 'text-muted-foreground'}`}>{priceMessage}</p>}
        <PriceChartingLink key={searchKey} productName={productName} onSelect={(value) => void selectMarketPrice(value)} />
        <div className="flex flex-wrap items-center gap-3">
          {imageUrl && <img src={imageUrl} alt="Foto de la variante" className="h-14 w-14 rounded object-cover" />}
          <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => void upload(event.target.files?.[0])} />
          <Button type="button" variant="outline" onClick={() => imageInput.current?.click()} disabled={uploading}>
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {imageUrl ? 'Cambiar foto real' : 'Subir foto real'}
          </Button>
          <span className="text-xs text-muted-foreground">
            {!price && productPrice > 0 ? `Si no indicas otro precio, se usará ${money(productPrice)}.` : !activeProduct ? 'El producto padre se creará al confirmar esta variante.' : ''}
          </span>
        </div>
        <div className="flex gap-2">
          {editingId && <Button type="button" variant="ghost" onClick={reset}>Cancelar</Button>}
          <Button type="button" className="ml-auto" onClick={() => void save()} disabled={saving || uploading || convertingPrice || priceNeedsInput || !qualityCode || !Number.isInteger(Number(stock)) || Number(stock) < 0 || !imageUrl || !Number.isFinite(Number(price || productPrice)) || Number(price || productPrice) <= 0}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {editingId ? 'Guardar cambios' : 'Crear variante'}
          </Button>
        </div>
      </Card>

      {error && <p role="alert" className="rounded border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {loading ? <p className="text-sm text-muted-foreground">Cargando calidades…</p> : variants.length === 0 ? (
        <p className="rounded border border-dashed border-border p-4 text-center text-sm text-muted-foreground">Todavía no hay calidades creadas para este producto.</p>
      ) : (
        <div className="divide-y divide-border rounded-lg border border-border">
          {variants.map((variant) => (
            <div key={variant.id} id={`tcg-price-link-${variant.id}`} className="space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <img src={variant.imageUrl} alt={variant.qualityCode} className="h-14 w-14 rounded object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-foreground">{variant.options?.[0] || variant.qualityCode}</p>
                  <p className="break-all text-xs text-muted-foreground">SKU {variant.sku} · Stock {variant.stock}</p>
                  <p className="font-mono text-sm text-primary">{money(Number(variant.price))}</p>
                </div>
                <TcgBarcodePrintButton value={variant.barcode || variant.sku} title={`${activeProduct?.name || 'TCG'} · ${variant.options?.[0] || variant.qualityCode}`} price={Number(variant.price)} />
                <Button type="button" variant="outline" size="sm" onClick={() => void syncPrice(variant)} disabled={syncingId !== null}>
                  {syncingId === variant.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  Actualizar precio
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => edit(variant)}>Editar</Button>
                <button type="button" aria-label={`Eliminar variante ${variant.qualityCode}`} onClick={() => void remove(variant)} className="rounded p-2 text-muted-foreground hover:bg-secondary hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
              </div>
              <TcgMarketPriceLink productId={activeProduct!.id} variantId={variant.id} />
              <PriceChartingLink productId={activeProduct!.id} variantId={variant.id} productName={activeProduct?.name || ''} initialProvider={variant.marketProvider === 'POKEWALLET' ? 'POKEWALLET' : 'PRICECHARTING'} initialId={variant.marketProvider === 'POKEWALLET' ? variant.marketExternalId : variant.priceChartingId} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
