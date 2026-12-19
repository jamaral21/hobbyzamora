import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Minus, Plus, RefreshCw } from 'lucide-react';
import { Badge } from '../design-system/Badge';
import { Button } from '../design-system/Button';
import { Card } from '../design-system/Card';
import { Input } from '../design-system/Input';

export type NegotiationReason = 'Cliente frecuente' | 'Volumen' | 'Condición' | 'Competencia' | 'Otro';

export interface NegotiablePOSItem {
  id: string;
  variantId?: string | null;
  name: string;
  variantLabel?: string;
  price?: number;
  listPrice: number;
  marketPrice?: number | null;
  marketPriceClp?: number | null;
  marketCurrency?: string | null;
  marketUpdatedAt?: string | null;
  floorPrice: number;
  finalPrice?: number;
  reason?: NegotiationReason | null;
}

interface NegotiatePricePanelProps {
  item: NegotiablePOSItem;
  onApply: (price: number, reason: NegotiationReason | null) => void;
  onClose: () => void;
  onNext?: () => void;
  onPrevious?: () => void;
  onRefreshMarketPrice?: () => Promise<{ marketPrice: number | null; marketPriceClp: number | null; marketCurrency: string | null; marketUpdatedAt: string | null }>;
  presentation?: 'fullscreen' | 'embedded';
}

const REASONS: NegotiationReason[] = ['Cliente frecuente', 'Volumen', 'Condición', 'Competencia', 'Otro'];
const formatPrice = (value: number) => `$${Math.round(value).toLocaleString('es-CL')}`;

function formatAge(updatedAt?: string | null) {
  if (!updatedAt) return 'Sin fecha';
  const updatedTime = new Date(updatedAt).getTime();
  if (!Number.isFinite(updatedTime)) return 'Fecha no disponible';
  const hours = Math.max(0, Math.floor((Date.now() - updatedTime) / 3_600_000));
  if (hours < 1) return 'hace menos de 1 h';
  if (hours === 1) return 'hace 1 h';
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'hace 1 día' : `hace ${days} días`;
}

export function NegotiatePricePanel({
  item,
  onApply,
  onClose,
  onNext,
  onPrevious,
  onRefreshMarketPrice,
  presentation = 'fullscreen',
}: NegotiatePricePanelProps) {
  const [priceInput, setPriceInput] = useState(String(Math.round(item.finalPrice ?? item.price ?? item.listPrice)));
  const [reason, setReason] = useState<NegotiationReason | null>(item.reason ?? null);
  const [refreshingMarket, setRefreshingMarket] = useState(false);
  const [marketError, setMarketError] = useState('');
  const price = Number(priceInput);
  const validPrice = priceInput.length > 0 && Number.isSafeInteger(price) && price > 0;
  const difference = item.listPrice - price;
  const percentage = item.listPrice > 0 ? Math.round((Math.abs(difference) / item.listPrice) * 100) : 0;
  const belowFloor = validPrice && price < item.floorPrice;
  const clpMarketPrice = item.marketPriceClp ?? (item.marketCurrency === 'CLP' ? item.marketPrice : null);
  const belowMarket = validPrice && clpMarketPrice != null && price < clpMarketPrice;
  const marketUpdatedTime = item.marketUpdatedAt ? new Date(item.marketUpdatedAt).getTime() : Number.NaN;
  const marketIsStale = item.marketPrice != null &&
    (!Number.isFinite(marketUpdatedTime) || Date.now() - marketUpdatedTime > 24 * 60 * 60 * 1000);

  useEffect(() => {
    setPriceInput(String(Math.round(item.finalPrice ?? item.price ?? item.listPrice)));
    setReason(item.reason ?? null);
  }, [item.id, item.finalPrice, item.listPrice, item.price, item.reason]);

  const chartRange = useMemo(() => {
    const values = [item.listPrice, item.floorPrice, price, clpMarketPrice ?? 0];
    return Math.max(1, ...values) * 1.15;
  }, [clpMarketPrice, item.floorPrice, item.listPrice, price]);
  const markerPosition = (value: number) => `${Math.max(0, Math.min(100, (value / chartRange) * 100))}%`;

  const setPrice = (nextPrice: number) => {
    setPriceInput(String(Math.max(1, Math.round(nextPrice))));
  };

  const refreshMarketPrice = async () => {
    if (!onRefreshMarketPrice) return;
    setRefreshingMarket(true);
    setMarketError('');
    try {
      const market = await onRefreshMarketPrice();
      if (market.marketPriceClp != null) {
        setPrice(Math.round(market.marketPriceClp));
      } else if (market.marketCurrency === 'CLP' && market.marketPrice != null) {
        setPrice(Math.round(market.marketPrice));
      } else {
        setMarketError('El proveedor no devolvió un precio convertible a CLP.');
      }
    } catch (error) {
      setMarketError(error instanceof Error ? error.message : 'No se pudo actualizar el precio de mercado.');
    } finally {
      setRefreshingMarket(false);
    }
  };

  const apply = () => {
    if (validPrice) onApply(price, reason);
  };

  return (
    <div className={presentation === 'fullscreen'
      ? 'fixed inset-0 z-50 overflow-y-auto bg-background'
      : 'relative min-h-full overflow-y-auto bg-background'}>
      <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-4 p-4 sm:p-6 lg:max-w-none">
        <header className="flex items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            className="min-h-11 px-3"
            aria-label="Volver al POS"
          >
            <ChevronLeft className="h-5 w-5" /> Volver
          </Button>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">Negociar precio</p>
            <h2 className="truncate text-lg font-semibold text-foreground">{item.name}</h2>
            {item.variantLabel && <p className="text-sm text-muted-foreground">{item.variantLabel}</p>}
          </div>
          <div className="hidden gap-2 lg:flex">
            <Button type="button" variant="outline" className="min-h-11" onClick={onPrevious} disabled={!onPrevious} aria-label="Artículo anterior">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={onNext} disabled={!onNext} aria-label="Artículo siguiente">
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </header>

        <div className="grid gap-3 sm:grid-cols-3">
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">Lista</p>
            <p className="mt-1 font-mono text-lg text-primary">{formatPrice(item.listPrice)}</p>
            <p className="text-xs text-muted-foreground">Precio de inventario</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">Mercado</p>
            <p className="mt-1 font-mono text-lg text-accent">
              {clpMarketPrice != null
                ? formatPrice(clpMarketPrice)
                : item.marketPrice == null
                ? 'Sin dato'
                : `${formatPrice(item.marketPrice)}${item.marketCurrency && item.marketCurrency !== 'CLP' ? ` ${item.marketCurrency}` : ''}`}
            </p>
            <p className="text-xs text-muted-foreground">
              {item.marketPrice == null ? 'Sin dato de mercado' : `Mercado · ${formatAge(item.marketUpdatedAt)}`}
              {clpMarketPrice != null && item.marketCurrency && item.marketCurrency !== 'CLP' ? ` · convertido desde ${item.marketCurrency}` : ''}
            </p>
            {onRefreshMarketPrice && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3 min-h-10 w-full"
                disabled={refreshingMarket || !item.variantId}
                onClick={() => void refreshMarketPrice()}
              >
                {refreshingMarket ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                Actualizar mercado
              </Button>
            )}
          </Card>
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">Piso</p>
            <p className="mt-1 font-mono text-lg text-primary">{formatPrice(item.floorPrice)}</p>
            <p className="text-xs text-muted-foreground">Costo y margen mínimo</p>
          </Card>
        </div>

        <Card className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="negotiated-price" className="text-sm font-medium text-foreground">Precio final de esta venta</label>
            <div className="flex flex-wrap gap-2">
              {belowFloor ? (
                <Badge variant="warning">Bajo el piso</Badge>
              ) : belowMarket ? (
                <Badge variant="info">Bajo mercado, sobre el piso</Badge>
              ) : clpMarketPrice == null && item.marketPrice != null ? (
                <Badge variant="info">Mercado sin conversión CLP</Badge>
              ) : (
                <Badge variant="success">Sobre mercado</Badge>
              )}
              {marketIsStale && <Badge variant="warning">Mercado desactualizado</Badge>}
            </div>
          </div>

          <div className="grid grid-cols-[48px_1fr_48px] gap-2">
            <Button
              type="button"
              variant="secondary"
              className="min-h-12 px-2"
              aria-label="Restar mil pesos"
              onClick={() => setPrice(price - 1000)}
            >
              <Minus className="h-4 w-4" /> 1.000
            </Button>
            <Input
              id="negotiated-price"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={priceInput}
              onChange={(event) => setPriceInput(event.target.value.replace(/\D/g, ''))}
              className="h-12 text-center font-mono text-2xl tabular-nums text-primary"
              aria-label="Precio final en pesos chilenos"
            />
            <Button
              type="button"
              variant="secondary"
              className="min-h-12 px-2"
              aria-label="Sumar mil pesos"
              onClick={() => setPrice(price + 1000)}
            >
              <Plus className="h-4 w-4" /> 1.000
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setPrice(Math.floor((item.listPrice * 0.95) / 500) * 500)}>−5%</Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setPrice(Math.floor((item.listPrice * 0.9) / 500) * 500)}>−10%</Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={clpMarketPrice == null}
              title={item.marketCurrency === 'CLP' ? undefined : 'Falta convertir el precio de mercado a pesos chilenos'}
              onClick={() => setPrice(clpMarketPrice ?? item.listPrice)}
            >
              Igualar mercado
            </Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setPrice(Math.floor(price / 1000) * 1000)}>Redondear a mil</Button>
          </div>

          <div className="rounded-lg border border-border bg-secondary/40 p-3">
            <div className="relative h-3 rounded-full bg-secondary">
              <div
                className="absolute inset-y-0 left-0 rounded-l-full bg-orange-500/60"
                style={{ width: markerPosition(item.floorPrice) }}
                aria-hidden="true"
              />
              {clpMarketPrice != null && <span className="absolute -top-1 h-5 w-0.5 bg-accent" style={{ left: markerPosition(clpMarketPrice) }} title="Mercado" />}
              <span className="absolute -top-1 h-5 w-0.5 bg-foreground" style={{ left: markerPosition(item.listPrice) }} title="Lista" />
              <span className="absolute -top-1.5 h-6 w-3 -translate-x-1/2 rounded-full border-2 border-background bg-primary shadow" style={{ left: markerPosition(price) }} title="Precio final" />
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-orange-500" />Piso {formatPrice(item.floorPrice)}</span>
              <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-accent" />Mercado</span>
              <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-foreground" />Lista</span>
              <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-primary" />Final</span>
            </div>
          </div>

          {marketError && <p role="alert" className="text-sm text-destructive">{marketError}</p>}

          <p className="min-h-5 text-sm text-muted-foreground" aria-live="polite">
            {!validPrice ? 'Ingresa un precio válido.' : difference > 0
              ? `Descuento −${formatPrice(difference)} (${percentage}%)`
              : difference < 0
                ? `Recargo +${formatPrice(-difference)} (${percentage}%)`
                : 'Precio de lista'}
          </p>

          <div>
            <p className="mb-2 text-sm font-medium text-foreground">Motivo <span className="font-normal text-muted-foreground">· opcional</span></p>
            <div className="flex flex-wrap gap-2">
              {REASONS.map((value) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={reason === value}
                  onClick={() => setReason((current) => current === value ? null : value)}
                  className={`min-h-11 rounded-full border px-3 text-sm transition-colors ${
                    reason === value
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground hover:bg-secondary'
                  }`}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>

          {belowFloor && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-400">
              <span className="mt-0.5 h-4 w-4 shrink-0 text-center font-bold">!</span>
              Precio bajo el piso. Se aplicará solo a esta venta; el precio de inventario no cambia.
            </div>
          )}

          <p className="rounded-lg bg-secondary/50 p-3 text-xs leading-relaxed text-muted-foreground">
            Este precio vale solo para esta venta. El precio de inventario de la carta no cambia.
          </p>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => {
              setPriceInput(String(Math.round(item.listPrice)));
              setReason(null);
              onApply(item.listPrice, null);
            }}>
              Precio de lista
            </Button>
            <Button type="button" className="min-h-11" onClick={apply} disabled={!validPrice}>
              Aplicar precio
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
