import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router';
import { ArrowLeft, Loader2, Plus, Save, Trash2, Upload } from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import { Button } from '../../components/design-system/Button';
import { Card } from '../../components/design-system/Card';
import { TcgBarcodePrintButton } from '../../components/admin/TcgBarcodePrintButton';
import { TcgMarketPriceLink } from '../../components/admin/TcgMarketPriceLink';
import { PriceChartingLink } from '../../components/admin/PriceChartingLink';
import { productsAPI, tcgQualityConfigAPI, tcgVariantAPI, type TcgQualityConfigItem, type TcgVariant } from '../../lib/api';
import { printTcgBarcodeLabels } from '../../lib/tcgBarcodePrinting';

export default function TcgVariantAdminPage() {
  const { id } = useParams<{ id: string }>();
  const [product, setProduct] = useState<any>(null);
  const [qualities, setQualities] = useState<TcgQualityConfigItem[]>([]);
  const [variants, setVariants] = useState<TcgVariant[]>([]);
  const [draft, setDraft] = useState<{ qualityCode: string; price: string; stock: string; imageUrl: string }>({ qualityCode: '', price: '', stock: '0', imageUrl: '' });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [printQuantities, setPrintQuantities] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const [productData, qualityData, variantData] = await Promise.all([
        productsAPI.getByIdAdmin(id),
        tcgQualityConfigAPI.get(),
        tcgVariantAPI.listAdmin(id),
      ]);
      setProduct(productData);
      setQualities(qualityData.qualities.filter((quality) => quality.active));
      setVariants(variantData.variants);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo cargar la configuración TCG');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [id]);

  const resetDraft = () => {
    setEditingId(null);
    setDraft({ qualityCode: '', price: '', stock: '0', imageUrl: '' });
  };

  const editVariant = (variant: TcgVariant) => {
    setEditingId(variant.id);
    setDraft({
      qualityCode: variant.qualityCode,
      price: String(variant.price),
      stock: String(variant.stock),
      imageUrl: variant.imageUrl,
    });
  };

  const uploadImage = async (file: File) => {
    setUploading(true);
    setError('');
    try {
      const data = await productsAPI.uploadImage(file);
      setDraft((current) => ({ ...current, imageUrl: data.url }));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo subir la foto');
    } finally {
      setUploading(false);
    }
  };

  const saveVariant = async () => {
    if (!id) return;
    setSaving(true);
    setError('');
    try {
      if (editingId) {
        await tcgVariantAPI.update(id, editingId, {
          qualityCode: draft.qualityCode,
          price: Number(draft.price),
          stock: Number(draft.stock),
          imageUrl: draft.imageUrl,
        });
      } else {
        await tcgVariantAPI.create(id, {
          qualityCode: draft.qualityCode,
          price: Number(draft.price),
          stock: Number(draft.stock),
          imageUrl: draft.imageUrl,
        });
      }
      await load();
      resetDraft();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo guardar la variante');
    } finally {
      setSaving(false);
    }
  };

  const removeVariant = async (variant: TcgVariant) => {
    if (!id || !window.confirm(`¿Eliminar la variante ${variant.qualityCode}?`)) return;
    setError('');
    try {
      await tcgVariantAPI.remove(id, variant.id);
      await load();
      if (editingId === variant.id) resetDraft();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo eliminar la variante');
    }
  };

  const printSelectedLabels = () => {
    printTcgBarcodeLabels(variants
      .filter((variant) => (printQuantities[variant.id] || 0) > 0)
      .map((variant) => ({
        value: variant.barcode || variant.sku,
        product: product?.name || 'TCG',
        quality: variant.options?.[0] || variant.qualityCode,
        price: variant.price,
        quantity: printQuantities[variant.id] || 0,
      })));
  };

  return (
    <AdminLayout>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex items-center gap-3">
          <Link to={`/admin/store/product/${id}`} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-primary"><ArrowLeft className="h-4 w-4" /> Producto</Link>
          <span className="text-muted-foreground">/</span>
          <span className="text-sm text-foreground">Variantes TCG</span>
        </div>

        <header>
          <h1 className="mb-2 text-3xl text-foreground">Variantes TCG</h1>
          <p className="text-muted-foreground">{product?.name || 'Producto'} — precio, stock, SKU y foto por calidad.</p>
        </header>

        {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

        <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
          <Card className="h-fit space-y-4 p-5">
            <h2 className="text-lg font-semibold text-foreground">{editingId ? 'Editar variante' : 'Nueva variante'}</h2>
            <label className="block text-sm text-muted-foreground">Calidad
              <select value={draft.qualityCode} onChange={(event) => setDraft((current) => ({ ...current, qualityCode: event.target.value }))} className="mt-1 w-full rounded-lg border border-border bg-input px-3 py-2 text-foreground">
                <option value="">Selecciona calidad</option>
                {qualities.map((quality) => <option key={quality.code} value={quality.code}>{quality.name} ({quality.code})</option>)}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm text-muted-foreground">Precio
                <input type="number" min="1" value={draft.price} onChange={(event) => setDraft((current) => ({ ...current, price: event.target.value }))} className="mt-1 w-full rounded-lg border border-border bg-input px-3 py-2 text-foreground" />
              </label>
              <label className="text-sm text-muted-foreground">Stock
                <input type="number" min="0" step="1" value={draft.stock} onChange={(event) => setDraft((current) => ({ ...current, stock: event.target.value }))} className="mt-1 w-full rounded-lg border border-border bg-input px-3 py-2 text-foreground" />
              </label>
            </div>

            <div>
              <p className="mb-2 text-sm text-muted-foreground">Foto real de la variante</p>
              {draft.imageUrl && <img src={draft.imageUrl} alt="Vista previa" className="mb-3 aspect-square w-full rounded-lg object-cover" />}
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-border px-4 py-5 text-sm text-muted-foreground hover:border-primary/50">
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {draft.imageUrl ? 'Cambiar foto' : 'Subir foto'}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadImage(file); }} />
              </label>
            </div>

            <div className="flex gap-2">
              {editingId && <Button variant="ghost" onClick={resetDraft}>Cancelar</Button>}
              <Button className="ml-auto" onClick={() => void saveVariant()} disabled={saving || uploading || !draft.qualityCode || !draft.price || !draft.imageUrl}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Guardar variante
              </Button>
            </div>
          </Card>

          <Card padding="none">
            <div className="flex items-center justify-between border-b border-border p-5">
              <h2 className="text-lg font-semibold text-foreground">Variantes creadas</h2>
              <div className="flex items-center gap-3">
                {loading && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!variants.some((variant) => (printQuantities[variant.id] || 0) > 0)}
                  onClick={printSelectedLabels}
                >
                  Imprimir selección
                </Button>
              </div>
            </div>
            {variants.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">Este producto no tiene variantes TCG.</p>
            ) : (
              <div className="divide-y divide-border">
                {variants.map((variant) => (
                  <div key={variant.id} className="grid grid-cols-[72px_1fr] items-center gap-4 p-4 sm:grid-cols-[72px_1fr_auto]">
                    <img src={variant.imageUrl} alt={variant.qualityCode} className="aspect-square w-[72px] rounded-lg object-cover" />
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">{variant.options?.[0] || variant.qualityCode}</p>
                      <p className="text-xs text-muted-foreground">SKU/Barcode: {variant.sku}</p>
                      <p className="text-sm text-foreground">${variant.price.toLocaleString('es-CL')} · Stock {variant.stock}</p>
                    </div>
                    <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-1">
                      <label className="flex items-center gap-1 text-xs text-muted-foreground">
                        Cantidad
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={printQuantities[variant.id] || 0}
                          onChange={(event) => setPrintQuantities((current) => ({
                            ...current,
                            [variant.id]: Math.max(0, Math.min(100, Number(event.target.value) || 0)),
                          }))}
                          className="w-16 rounded border border-border bg-input px-2 py-1 text-center text-foreground"
                        />
                      </label>
                      <TcgBarcodePrintButton value={variant.barcode || variant.sku} title={`${product?.name || 'TCG'} · ${variant.options?.[0] || variant.qualityCode}`} price={variant.price} />
                      <Button variant="outline" size="sm" onClick={() => editVariant(variant)}>Editar</Button>
                      <button type="button" aria-label="Eliminar variante" onClick={() => void removeVariant(variant)} className="rounded p-2 text-muted-foreground hover:bg-secondary hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
                    </div>
                    <TcgMarketPriceLink productId={id!} variantId={variant.id} />
                    <div className="col-span-full">
                      <PriceChartingLink productId={id!} variantId={variant.id} productName={product?.name || ''} initialId={variant.priceChartingId} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </AdminLayout>
  );
}
