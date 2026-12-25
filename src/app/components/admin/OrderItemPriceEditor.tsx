import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '../design-system/Button';
import { Input } from '../design-system/Input';
import { ordersAPI, type Order, type OrderItem } from '../../lib/api';

export function OrderItemPriceEditor({ order, item, onSaved }: {
  order: Order;
  item: OrderItem;
  onSaved: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(item.price));
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const price = Number(value);
  const validPrice = value.trim() !== '' && Number.isSafeInteger(price) && price >= 1;
  const nextTotal = order.items.reduce((sum, entry) => sum + (entry.id === item.id ? price : entry.price) * entry.quantity, order.shipping);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!validPrice || !Number.isFinite(nextTotal) || nextTotal < 1) {
      setError('Ingresa un precio entero mayor o igual a $1.');
      return;
    }
    if (!confirmed) {
      setError('Confirma que entiendes los efectos del recálculo.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await ordersAPI.updateItemPrice(order.id, item.id, {
        price, expectedPrice: item.price, expectedUpdatedAt: order.updatedAt,
      });
      await onSaved();
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el precio.');
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    return (
      <button type="button" className="w-full inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        aria-label={`Editar precio de ${item.name}${item.variantName ? `, ${item.variantName}` : ''}`}
        onClick={() => { setValue(String(item.price)); setConfirmed(false); setError(null); setEditing(true); }}>
        <Pencil className="h-3 w-3" /> Editar precio unitario
      </button>
    );
  }

  return (
    <form noValidate onSubmit={save} className="w-full space-y-3 rounded-lg border border-border bg-secondary/30 p-4">
      <Input label="Nuevo precio unitario (CLP)" id={`order-item-price-${item.id}`} type="number" min="1" step="1"
        value={value} onChange={(event) => { setValue(event.target.value); setError(null); }} disabled={saving} />
      {validPrice && <p className="text-sm text-foreground">Nuevo total: <strong>${nextTotal.toLocaleString('es-CL')}</strong></p>}
      <label className="flex items-start gap-2 text-xs text-foreground">
        <input type="checkbox" checked={confirmed} disabled={saving} onChange={(event) => setConfirmed(event.target.checked)} />
        <span>El total se recalculará con los artículos y el envío, eliminando descuentos y ajustes anteriores. Los pagos, incluso los aprobados, y los precios del catálogo no cambiarán.</span>
      </label>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving}>Guardar precio</Button>
        <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setEditing(false)}>Cancelar</Button>
      </div>
    </form>
  );
}
