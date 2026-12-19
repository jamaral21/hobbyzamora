import { useState } from 'react';
import { CreditCard, Banknote, Smartphone, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { Card } from '../design-system/Card';
import { Button } from '../design-system/Button';

export type PaymentMethod = 'card' | 'cash' | 'digital';

export interface PaymentSelectorProps {
  total: number;
  onSelectPayment: (method: PaymentMethod, amountPaid?: number, checkoutTotal?: number) => void;
  onCancel: () => void;
}

export function PaymentSelector({ total, onSelectPayment, onCancel }: PaymentSelectorProps) {
  const [step, setStep] = useState<'method' | 'cash'>('method');
  const [amountPaid, setAmountPaid] = useState('');
  const [totalInput, setTotalInput] = useState(String(total));

  const fmt = (n: number) => n.toLocaleString('es-CL', { minimumFractionDigits: 0 });

  const parsedAmount = parseFloat(amountPaid.replace(/\./g, '').replace(',', '.')) || 0;
  const adjustedTotal = Number(totalInput);
  const validTotal = totalInput.trim() !== '' && Number.isFinite(adjustedTotal) &&
    (adjustedTotal === total || (Number.isSafeInteger(adjustedTotal) && adjustedTotal >= 1 && adjustedTotal <= total));
  const change = parsedAmount > 0 ? parsedAmount - adjustedTotal : 0;
  const cashIsValid = validTotal && parsedAmount >= adjustedTotal;

  const totalField = (
    <div className="text-center mb-6">
      <label htmlFor="pos-checkout-total" className="block text-sm text-muted-foreground mb-2">Total a cobrar (CLP)</label>
      <input id="pos-checkout-total" type="number" min="1" max={total} step="1" value={totalInput}
        onChange={(event) => setTotalInput(event.target.value)}
        className="w-full rounded-lg border border-border bg-input-background px-4 py-3 text-center text-4xl text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30" />
      {validTotal ? (
        adjustedTotal < total && <p className="mt-2 text-sm text-emerald-600">Descuento adicional: ${fmt(total - adjustedTotal)} · Total original: ${fmt(total)}</p>
      ) : (
        <p role="alert" className="mt-2 text-sm text-destructive">Ingresa un monto entero entre $1 y ${fmt(total)}.</p>
      )}
      {adjustedTotal !== total && <button type="button" onClick={() => setTotalInput(String(total))} className="mt-2 text-sm text-primary hover:underline">Restablecer total</button>}
    </div>
  );

  const paymentMethods = [
    { id: 'cash' as PaymentMethod, label: 'Efectivo', icon: Banknote, hint: 'Pago en billetes/monedas' },
    { id: 'card' as PaymentMethod, label: 'Tarjeta', icon: CreditCard, hint: 'Débito o crédito' },
    { id: 'digital' as PaymentMethod, label: 'Transferencia / Digital', icon: Smartphone, hint: 'Transferencia bancaria' },
  ];

  if (step === 'cash') {
    return (
      <Card>
        <button
          onClick={() => { setStep('method'); setAmountPaid(''); }}
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Volver
        </button>

        {totalField}

        <div className="space-y-4 mb-6">
          <div>
            <label className="block text-sm text-muted-foreground mb-2">Monto recibido ($)</label>
            <input
              type="number"
              min={0}
              value={amountPaid}
              onChange={(e) => setAmountPaid(e.target.value)}
              placeholder={`Mínimo $${fmt(adjustedTotal)}`}
              className="w-full px-4 py-3 text-2xl rounded-lg border border-border bg-input-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 text-center"
              autoFocus
            />
          </div>

          {validTotal && parsedAmount > 0 && (
            <div className={`rounded-lg p-4 text-center ${cashIsValid ? 'bg-green-500/10 border border-green-500/20' : 'bg-red-500/10 border border-red-500/20'}`}>
              {cashIsValid ? (
                <>
                  <p className="text-sm text-muted-foreground">Vuelto</p>
                  <p className="text-3xl text-green-500">${fmt(change)}</p>
                </>
              ) : (
                <p className="text-sm text-red-500">Monto insuficiente (faltan ${fmt(adjustedTotal - parsedAmount)})</p>
              )}
            </div>
          )}

          {/* Quick amount buttons */}
          <div className="grid grid-cols-3 gap-2">
            {[1000, 2000, 5000, 10000, 20000, 50000].map(amt => (
              <button
                key={amt}
                onClick={() => setAmountPaid(String(amt))}
                className="py-2 px-3 text-sm bg-secondary rounded-lg hover:bg-primary/10 hover:text-primary transition-colors border border-border"
              >
                ${fmt(amt)}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Button
            fullWidth
            disabled={!cashIsValid}
            onClick={() => onSelectPayment('cash', parsedAmount, adjustedTotal)}
            className="flex items-center justify-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4" />
            Confirmar Pago en Efectivo
          </Button>
          <Button variant="outline" fullWidth onClick={onCancel}>Cancelar</Button>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      {totalField}

      <div className="space-y-3 mb-6">
        <p className="text-sm text-muted-foreground">Selecciona método de pago</p>
        <div className="grid grid-cols-1 gap-3">
          {paymentMethods.map((method) => {
            const Icon = method.icon;
            return (
              <button
                key={method.id}
                disabled={!validTotal}
                onClick={() => {
                  if (method.id === 'cash') {
                    setStep('cash');
                  } else {
                    onSelectPayment(method.id, undefined, adjustedTotal);
                  }
                }}
                className="flex items-center gap-4 p-4 bg-secondary rounded-lg hover:bg-primary/10 hover:border-primary border border-transparent transition-all text-left disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <div className="w-12 h-12 bg-card rounded-lg flex items-center justify-center shrink-0">
                  <Icon className="w-6 h-6 text-primary" />
                </div>
                <div>
                  <p className="text-foreground">{method.label}</p>
                  <p className="text-xs text-muted-foreground">{method.hint}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <Button variant="outline" fullWidth onClick={onCancel}>Cancelar</Button>
    </Card>
  );
}

