import { useState } from 'react';
import { Trash2, Minus, Plus, Pencil } from 'lucide-react';
import { Card } from '../design-system/Card';
import { Button } from '../design-system/Button';

interface POSCartItem {
  id: string;
  name: string;
  sku?: string;
  variantLabel?: string;
  price: number;
  listPrice?: number;
  originalPrice?: number;
  discountPercent?: number;
  finalPrice?: number;
  quantity: number;
  isPresale?: boolean;
}

export interface POSCartProps {
  items: POSCartItem[];
  onUpdateQuantity: (id: string, quantity: number) => void;
  onUpdatePrice?: (id: string, price: number) => void;
  onRemove: (id: string) => void;
  onCheckout: () => void;
  onNegotiate: (id?: string) => void;
  onClear: () => void;
  checkoutLabel?: string;
  showCheckoutActions?: boolean;
}

export function POSCart({ items, onUpdateQuantity, onUpdatePrice, onRemove, onCheckout, onNegotiate, onClear, checkoutLabel = 'Terminar orden', showCheckoutActions = true }: POSCartProps) {
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const subtotal = items.reduce((sum, item) => sum + (item.originalPrice ?? item.price) * item.quantity, 0);
  const discount = subtotal - total;
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <Card className="h-full min-h-0 flex flex-col">
      <div className="flex shrink-0 items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <h2 className="text-lg text-foreground">Venta Actual</h2>
          {itemCount > 0 && (
            <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
              {itemCount}
            </span>
          )}
        </div>
        {items.length > 0 && (
          <button
            onClick={onClear}
            className="text-xs text-muted-foreground hover:text-destructive transition-colors"
          >
            Limpiar
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto space-y-2 mb-4">
        {items.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-secondary flex items-center justify-center">
              <Plus className="w-5 h-5" />
            </div>
            <p className="text-sm">No hay artículos</p>
            <p className="text-xs mt-1 opacity-70">Escanea o busca productos</p>
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center gap-3 p-3 bg-secondary/50 rounded-lg group"
            >
              <button
                type="button"
                onClick={() => onNegotiate(item.id)}
                className="flex-1 min-w-0 text-left"
                aria-label={`Negociar precio de ${item.name}`}
              >
                <p className="text-sm text-foreground truncate">{item.name}</p>
                {item.variantLabel && <p className="text-xs font-medium text-primary">{item.variantLabel}</p>}
                {item.sku && <p className="text-[10px] text-muted-foreground">SKU: {item.sku}</p>}
                {item.finalPrice !== undefined && item.listPrice !== undefined && item.finalPrice !== item.listPrice ? (
                  <>
                    <p className="text-[10px] text-muted-foreground line-through">
                      ${item.listPrice.toLocaleString('es-CL')} lista
                    </p>
                    <p className="text-xs font-medium text-yellow-400">
                      ${item.price.toLocaleString('es-CL')} · {item.price < item.listPrice ? 'Negociado −' : 'Negociado +'}{item.listPrice > 0 ? Math.round((Math.abs(item.listPrice - item.price) / item.listPrice) * 100) : 0}%
                    </p>
                  </>
                ) : item.originalPrice != null && item.originalPrice > item.price ? (
                  <p className="text-[10px] text-muted-foreground line-through">
                    ${item.originalPrice.toLocaleString('es-CL')} c/u
                  </p>
                ) : null}
                {!(item.finalPrice !== undefined && item.listPrice !== undefined && item.finalPrice !== item.listPrice) && (
                  <p className={`text-xs ${item.discountPercent ? 'text-red-500' : 'text-muted-foreground'}`}>
                    ${item.price.toLocaleString('es-CL')} c/u
                    {item.discountPercent ? ` · -${item.discountPercent}%` : ''}
                  </p>
                )}
              </button>

              {/* Quantity Stepper */}
              <div className="flex items-center gap-0 bg-background rounded-lg border border-border overflow-hidden">
                <button
                  onClick={() => onUpdateQuantity(item.id, Math.max(1, item.quantity - 1))}
                  className="w-7 h-7 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="w-8 text-center text-sm text-foreground tabular-nums">
                  {item.quantity}
                </span>
                <button
                  onClick={() => onUpdateQuantity(item.id, item.quantity + 1)}
                  className="w-7 h-7 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>

              <span className="text-sm text-foreground min-w-[56px] text-right tabular-nums">
                ${(item.price * item.quantity).toLocaleString('es-CL', { minimumFractionDigits: 2 })}
              </span>

              <button
                onClick={() => onRemove(item.id)}
                aria-label={`Quitar ${item.name}`}
                className="p-1.5 text-muted-foreground/50 hover:text-destructive transition-colors opacity-0 group-hover:opacity-100"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              {onUpdatePrice && (
                item.isPresale
                  ? <p className="w-full text-xs text-muted-foreground">Preventa: se mantiene el precio reservado.</p>
                  : <POSItemPriceEditor item={item} onUpdatePrice={onUpdatePrice} />
              )}
            </div>
          ))
        )}
      </div>

      <div className="shrink-0 border-t border-border pt-4 space-y-3">
        {discount !== 0 && (
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between text-muted-foreground">
              <span>Subtotal</span>
              <span className="tabular-nums">${subtotal.toLocaleString('es-CL')}</span>
            </div>
            <div className={`flex justify-between ${discount > 0 ? 'text-emerald-600' : 'text-yellow-400'}`}>
              <span>{discount > 0 ? 'Descuento' : 'Recargo'}</span>
              <span className="tabular-nums">{discount > 0 ? '−' : '+'}${Math.abs(discount).toLocaleString('es-CL')}</span>
            </div>
          </div>
        )}
        <div className="flex justify-between items-baseline">
          <span className="text-sm text-muted-foreground">Total</span>
          <span className="text-2xl text-foreground tabular-nums">
            ${total.toLocaleString('es-CL', { minimumFractionDigits: 2 })}
          </span>
        </div>

        {showCheckoutActions && (
          <>
            <Button
              fullWidth
              size="lg"
              onClick={onCheckout}
              disabled={items.length === 0}
            >
              {checkoutLabel}
            </Button>
            <Button
              type="button"
              fullWidth
              variant="outline"
              size="lg"
              onClick={() => onNegotiate()}
              disabled={items.length === 0}
            >
              Negociar
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

function POSItemPriceEditor({ item, onUpdatePrice }: {
  item: POSCartItem;
  onUpdatePrice: (id: string, price: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(item.price));
  const [error, setError] = useState('');

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const price = Number(value);
    if (!value.trim() || !Number.isSafeInteger(price) || price < 1) {
      setError('Ingresa un precio entero mayor o igual a $1.');
      return;
    }
    onUpdatePrice(item.id, price);
    setEditing(false);
  };

  if (!editing) {
    return (
      <button
        type="button"
        className="inline-flex w-full items-center gap-1 text-xs font-medium text-primary hover:underline"
        aria-label={`Editar precio de ${item.name}${item.variantLabel ? `, ${item.variantLabel}` : ''}`}
        onClick={() => { setValue(String(item.price)); setError(''); setEditing(true); }}
      >
        <Pencil className="h-3 w-3" /> Editar precio unitario
      </button>
    );
  }

  return (
    <form noValidate onSubmit={save} className="w-full space-y-2 border-t border-border pt-3">
      <label className="block text-xs font-medium text-foreground" htmlFor={`pos-price-${item.id}`}>
        Precio unitario para esta venta
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={`pos-price-${item.id}`}
          type="number"
          min="1"
          step="1"
          value={value}
          onChange={(event) => { setValue(event.target.value); setError(''); }}
          className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
        />
        <Button type="submit" size="sm">Aplicar</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)}>Cancelar</Button>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">No modifica el precio del catálogo.</p>
    </form>
  );
}
