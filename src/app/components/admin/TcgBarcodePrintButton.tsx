import { Printer } from 'lucide-react';
import { Button } from '../design-system/Button';
import { printTcgBarcodeLabels } from '../../lib/tcgBarcodePrinting';

export function TcgBarcodePrintButton({
  value,
  title,
  price = 0,
  className,
}: {
  value: string;
  title: string;
  price?: number;
  className?: string;
}) {
  const print = () => {
    printTcgBarcodeLabels([{ value, product: title, quality: title, price, quantity: 1 }]);
  };

  return (
    <Button type="button" variant="outline" size="sm" className={className} disabled={!value} onClick={print} title="Imprimir etiqueta Code 128">
      <Printer className="h-4 w-4" />
      Imprimir barcode
    </Button>
  );
}
