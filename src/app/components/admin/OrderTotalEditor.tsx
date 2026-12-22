import { useState } from 'react';
import { AlertCircle, Loader2, Pencil } from 'lucide-react';
import { Button } from '../design-system/Button';
import { Input } from '../design-system/Input';
import { ordersAPI, type Order } from '../../lib/api';

export function OrderTotalEditor({ order, onSaved }: { order: Order; onSaved: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(order.total));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const breakdownTotal = order.subtotal + order.shipping - order.discount;
  const paymentTotal = order.payments?.reduce((sum, payment) => sum + payment.amount, 0);
  const breakdownDiffers = Math.abs(breakdownTotal - order.total) > 0.001;
  const paymentsDiffer = paymentTotal !== undefined && (order.payments?.length ?? 0) > 0 &&
    Math.abs(paymentTotal - order.total) > 0.001;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const total = Number(value);
    if (!value.trim() || !Number.isSafeInteger(total) || total < 1) {
      setError('Ingresa un monto entero en pesos, mayor o igual a $1.');
      return;
    }
    if (total === order.total) {
      setEditing(false);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await ordersAPI.updateTotal(order.id, total, order.total);
      await onSaved();
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el total del pedido.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pt-2">
      {(breakdownDiffers || paymentsDiffer) && (
        <div role="status" className="mb-3 flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-foreground">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" />
          <p>
            {breakdownDiffers && 'El total no coincide con el desglose del pedido. '}
            {paymentsDiffer && 'La suma de los pagos no coincide con el total; revisa también los intercambios.'}
          </p>
        </div>
      )}
      {!editing ? (
        <Button size="sm" variant="outline" onClick={() => { setValue(String(order.total)); setError(null); setEditing(true); }}>
          <Pencil className="h-3.5 w-3.5" /> Editar total
        </Button>
      ) : (
        <form noValidate onSubmit={save} className="space-y-3 rounded-lg border border-border bg-secondary/30 p-4">
          <Input
            label="Nuevo total (CLP)"
            type="number"
            min="1"
            step="1"
            value={value}
            onChange={(event) => { setValue(event.target.value); setError(null); }}
            disabled={saving}
          />
          <p className="text-xs text-muted-foreground">
            Solo cambia el total del pedido. Los artículos, descuentos y pagos, incluidos los ya cobrados, no se modifican.
          </p>
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Guardar total'}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setEditing(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
