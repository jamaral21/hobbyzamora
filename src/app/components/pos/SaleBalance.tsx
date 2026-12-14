import { useEffect, useState } from 'react';
import { Banknote, CreditCard, Smartphone } from 'lucide-react';
import { Button } from '../design-system/Button';
import { Card } from '../design-system/Card';
import type { POSPayments } from '../../lib/store';

const money = (value: number) => `$${Math.abs(value).toLocaleString('es-CL')}`;

export function SaleBalance({
  listTotal,
  total,
  tradeInTotal,
  tradeInCount,
  payments,
  onPaymentsChange,
  onCompleteCash,
  onConfirm,
  isSubmitting = false,
  isOnline = true,
  isCardPaymentEnabled = true,
  stickyMobile = false,
}: {
  listTotal: number;
  total: number;
  tradeInTotal: number;
  tradeInCount: number;
  payments: POSPayments;
  onPaymentsChange: (payments: POSPayments) => void;
  onCompleteCash: () => void;
  onConfirm: () => void;
  isSubmitting?: boolean;
  isOnline?: boolean;
  isCardPaymentEnabled?: boolean;
  stickyMobile?: boolean;
}) {
  const paymentTotal = payments.cash + payments.card + payments.transfer;
  const balance = Math.round(total - tradeInTotal - paymentTotal);
  const negotiatedDifference = listTotal - total;
  const balanced = balance === 0;
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const updateOnline = () => setBrowserOnline(navigator.onLine);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);
  const canSubmit = isOnline && browserOnline;
  const paymentMethods = [
    { key: 'cash' as const, label: 'Efectivo', icon: Banknote },
    { key: 'card' as const, label: 'Tarjeta · Getnet', icon: CreditCard },
    { key: 'transfer' as const, label: 'Transferencia', icon: Smartphone },
  ];

  return (
    <Card className={`space-y-4 p-4 ${stickyMobile ? 'sticky bottom-0 z-20 max-h-[48vh] overflow-y-auto shadow-xl lg:static lg:max-h-none lg:shadow-none' : ''}`}>
      <header>
        <h2 className="text-base font-semibold text-foreground">Pagos y saldo</h2>
        <p className="mt-1 text-xs text-muted-foreground">Puedes combinar más de una forma de pago.</p>
      </header>

      <div className="space-y-2 border-b border-border pb-3 text-sm">
        <div className="flex justify-between gap-3 text-muted-foreground">
          <span>Total a precio de lista</span><span className="font-mono">{money(listTotal)}</span>
        </div>
        {negotiatedDifference !== 0 && (
          <div className="flex justify-between gap-3 text-muted-foreground">
            <span>{negotiatedDifference > 0 ? 'Descuento negociado' : 'Recargo negociado'}</span>
            <span className="font-mono">{negotiatedDifference > 0 ? '−' : '+'}{money(negotiatedDifference)}</span>
          </div>
        )}
        <div className="flex justify-between gap-3 font-semibold text-foreground">
          <span>Total final</span><span className="font-mono">{money(total)}</span>
        </div>
      </div>

      <div className="space-y-3">
        {paymentMethods.map(({ key, label, icon: Icon }) => (
          <label key={key} className="flex items-center gap-3 text-sm text-foreground">
            <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="w-32 shrink-0">{label}</span>
            <span className="relative min-w-0 flex-1">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={payments[key] ? String(payments[key]) : ''}
                disabled={key === 'card' && !isCardPaymentEnabled}
                onChange={(event) => {
                  const digits = event.target.value.replace(/\D/g, '');
                  onPaymentsChange({ ...payments, [key]: digits ? Number(digits) : 0 });
                }}
                aria-label={`Monto de ${label}`}
                className="min-h-11 w-full rounded-lg border border-border bg-input-background pl-7 pr-3 text-right font-mono text-foreground disabled:cursor-not-allowed disabled:opacity-50"
              />
            </span>
          </label>
        ))}
        {!isCardPaymentEnabled && <p className="text-xs text-muted-foreground">El pago mixto con Getnet estará disponible al completar la integración C2C.</p>}
        <div className="flex items-center justify-between gap-3 rounded-lg border border-accent/20 bg-accent/5 px-3 py-2 text-sm">
          <span className="text-accent">Intercambio · {tradeInCount} {tradeInCount === 1 ? 'artículo' : 'artículos'} <span className="text-xs uppercase">auto</span></span>
          <span className="font-mono text-accent">{money(tradeInTotal)}</span>
        </div>
      </div>

      <div className={`rounded-xl border p-4 ${balanced ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-amber-500/30 bg-amber-500/10'}`}>
        <p className="text-xs text-muted-foreground">Saldo</p>
        {balanced ? (
          <p className="mt-1 font-mono text-xl font-semibold text-emerald-400">Cuadrado: se puede confirmar</p>
        ) : balance > 0 ? (
          <p className="mt-1 text-sm font-medium text-amber-300">Falta cobrar {money(balance)} · Agrega un pago o un intercambio</p>
        ) : (
          <p className="mt-1 text-sm font-medium text-amber-300">Sobra {money(balance)} · Baja un pago o entrega vuelto</p>
        )}
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <Button
          type="button"
          variant="secondary"
          className="min-h-11"
          onClick={onCompleteCash}
          disabled={balance <= 0}
        >
          Completar saldo con efectivo
        </Button>
        <Button
          type="button"
          className="min-h-11"
          onClick={onConfirm}
          disabled={!balanced || isSubmitting || !canSubmit}
        >
          {isSubmitting ? 'Registrando venta…' : 'Confirmar venta'}
        </Button>
      </div>
      {!canSubmit && <p role="status" className="text-xs text-destructive">Sin conexión: no se puede confirmar la venta.</p>}
    </Card>
  );
}
