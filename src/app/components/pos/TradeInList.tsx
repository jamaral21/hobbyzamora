import { X } from 'lucide-react';
import { Badge } from '../design-system/Badge';
import { Button } from '../design-system/Button';
import { Card } from '../design-system/Card';
import { SegmentedControl } from '../design-system/SegmentedControl';
import type { POSTradeIn } from '../../lib/store';

const money = (value: number) => `$${value.toLocaleString('es-CL')}`;

export function TradeInList({
  items,
  onAdd,
  onChange,
  onRemove,
  onMovePersonalToInventory,
}: {
  items: POSTradeIn[];
  onAdd: () => void;
  onChange: (id: string, updates: Partial<POSTradeIn>) => void;
  onRemove: (id: string) => void;
  onMovePersonalToInventory: () => void;
}) {
  const inventoryTotal = items
    .filter((item) => item.destination === 'inventory')
    .reduce((sum, item) => sum + item.value, 0);
  const personalTotal = items
    .filter((item) => item.destination === 'personal')
    .reduce((sum, item) => sum + item.value, 0);
  const personalCount = items.filter((item) => item.destination === 'personal').length;

  return (
    <Card className="space-y-4 p-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-foreground">Intercambio</h2>
            <Badge variant="info">{items.length} {items.length === 1 ? 'artículo' : 'artículos'}</Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Lo que entrega el cliente</p>
        </div>
        <Button type="button" variant="outline" className="min-h-11 border-dashed px-3" onClick={onAdd}>
          + Agregar artículo recibido
        </Button>
      </header>

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-5 text-center text-sm text-muted-foreground">
          Todavía no hay artículos en el intercambio.
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id} className="rounded-lg border border-border bg-secondary/30 p-3">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{item.name}</p>
                  <p className="text-xs text-muted-foreground">{item.kind}</p>
                </div>
                <button
                  type="button"
                  aria-label={`Quitar ${item.name}`}
                  onClick={() => onRemove(item.id)}
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                <label className="block text-xs text-muted-foreground">
                  Valor acordado
                  <span className="relative mt-1 block">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={String(item.value)}
                      onChange={(event) => {
                        const digits = event.target.value.replace(/\D/g, '');
                        onChange(item.id, { value: digits ? Number(digits) : 0 });
                      }}
                      className="min-h-11 w-full rounded-lg border border-border bg-input-background pl-7 pr-3 font-mono text-foreground"
                    />
                  </span>
                </label>
                <SegmentedControl
                  ariaLabel={`Destino de ${item.name}`}
                  value={item.destination}
                  onChange={(destination) => onChange(item.id, { destination })}
                  options={[
                    { label: 'Para vender', value: 'inventory' },
                    { label: 'Me lo quedo', value: 'personal' },
                  ]}
                />
              </div>
              {!item.kind.startsWith('Carta TCG') && !item.kind.startsWith('Producto') && (
                <label className="mt-3 block text-xs text-muted-foreground">
                  Precio de reventa estimado (necesario para inventario)
                  <span className="relative mt-1 block">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={item.resalePrice ? String(item.resalePrice) : ''}
                      onChange={(event) => {
                        const digits = event.target.value.replace(/\D/g, '');
                        onChange(item.id, { resalePrice: digits ? Number(digits) : undefined });
                      }}
                      className="min-h-11 w-full rounded-lg border border-border bg-input-background pl-7 pr-3 font-mono text-foreground"
                    />
                  </span>
                </label>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-xs">
        <span className="text-emerald-400">Para vender (inventario) {money(inventoryTotal)}</span>
        <span className="text-amber-300">Me lo quedo (uso personal) {money(personalTotal)}</span>
      </div>
      {personalCount > 0 && (
        <Button type="button" variant="outline" className="min-h-11 w-full" onClick={onMovePersonalToInventory}>
          Pasar {personalCount} a la venta
        </Button>
      )}
    </Card>
  );
}
