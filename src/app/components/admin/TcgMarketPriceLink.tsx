import { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { tcgVariantAPI } from '../../lib/api';

export function TcgMarketPriceLink({ productId, variantId }: { productId: string; variantId: string }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [marketPrice, setMarketPrice] = useState('');
  const [currency, setCurrency] = useState<'USD' | 'EUR' | 'CLP'>('USD');
  const [externalId, setExternalId] = useState('');
  const [priceClp, setPriceClp] = useState<number | null>(null);
  const [history, setHistory] = useState<Array<{ marketPrice: number; currency: string; capturedAt: string }>>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    tcgVariantAPI.getMarketPrice(productId, variantId)
      .then((result) => {
        if (cancelled) return;
        setMarketPrice(result.market.price === null ? '' : String(result.market.price));
        setCurrency(result.market.currency === 'CLP' ? 'CLP' : result.market.currency === 'EUR' ? 'EUR' : 'USD');
        setExternalId(result.market.externalId || result.market.priceChartingId || '');
        setPriceClp(result.market.priceClp);
        setHistory(result.history.map(({ marketPrice, currency, capturedAt }) => ({ marketPrice, currency, capturedAt })));
      })
      .catch((requestError) => {
        if (!cancelled) setError(requestError instanceof Error ? requestError.message : 'No se pudo cargar el precio de mercado');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    const handleMarketPriceUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ productId: string; variantId: string }>).detail;
      if (detail?.productId !== productId || detail?.variantId !== variantId) return;
      setLoading(true);
      tcgVariantAPI.getMarketPrice(productId, variantId)
        .then((result) => {
          if (cancelled) return;
          setMarketPrice(result.market.price === null ? '' : String(result.market.price));
          setCurrency(result.market.currency === 'CLP' ? 'CLP' : result.market.currency === 'EUR' ? 'EUR' : 'USD');
          setExternalId(result.market.externalId || result.market.priceChartingId || '');
          setPriceClp(result.market.priceClp);
          setHistory(result.history.map(({ marketPrice, currency, capturedAt }) => ({ marketPrice, currency, capturedAt })));
        })
        .catch((requestError) => {
          if (!cancelled) setError(requestError instanceof Error ? requestError.message : 'No se pudo cargar el precio de mercado');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    };
    window.addEventListener('tcg-market-price-updated', handleMarketPriceUpdated);

    return () => {
      cancelled = true;
      window.removeEventListener('tcg-market-price-updated', handleMarketPriceUpdated);
    };
  }, [productId, variantId]);

  const save = async () => {
    const value = Number(marketPrice);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Ingresa un precio de mercado mayor a cero.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await tcgVariantAPI.setManualMarketPrice(productId, variantId, {
        marketPrice: value,
        currency,
        externalId: externalId.trim() || null,
      });
      setPriceClp(result.market.priceClp);
      setHistory((current) => [{ marketPrice: result.market.price, currency: result.market.currency, capturedAt: result.market.updatedAt }, ...current].slice(0, 50));
      window.dispatchEvent(new CustomEvent('tcg-market-price-updated', { detail: { productId, variantId } }));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo guardar el precio de mercado');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 border-t border-border pt-3">
      {loading ? (
        <p className="inline-flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando precio de mercado</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="text-xs text-muted-foreground">Precio de mercado
              <input type="number" min="0.01" step="0.01" value={marketPrice} onChange={(event) => setMarketPrice(event.target.value)} className="mt-1 w-full rounded border border-border bg-input-background px-2 py-1.5 text-sm text-foreground" />
            </label>
            <label className="text-xs text-muted-foreground">Moneda
              <select value={currency} onChange={(event) => setCurrency(event.target.value as 'USD' | 'EUR' | 'CLP')} className="mt-1 w-full rounded border border-border bg-input-background px-2 py-1.5 text-sm text-foreground">
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="CLP">CLP</option>
              </select>
            </label>
            <label className="text-xs text-muted-foreground">ID externo
              <input value={externalId} onChange={(event) => setExternalId(event.target.value)} maxLength={256} placeholder="Opcional" className="mt-1 w-full rounded border border-border bg-input-background px-2 py-1.5 text-sm text-foreground" />
            </label>
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              {priceClp != null
                ? `Equivalente CLP: $${priceClp.toLocaleString('es-CL')}`
                : 'Sin tipo de cambio disponible para convertir a CLP.'}
            </p>
            <button type="button" disabled={saving} onClick={() => void save()} className="inline-flex items-center gap-1 rounded border border-primary/30 px-3 py-1.5 text-sm text-primary disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Guardar
            </button>
          </div>
          {history.length > 0 && (
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer">Historial ({history.length})</summary>
              <ul className="mt-2 space-y-1">
                {history.slice(0, 10).map((entry, index) => (
                  <li key={`${entry.capturedAt}-${index}`}>{new Date(entry.capturedAt).toLocaleString('es-CL')}: {entry.marketPrice.toLocaleString('es-CL')} {entry.currency}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
