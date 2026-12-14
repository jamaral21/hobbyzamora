import JsBarcode from 'jsbarcode';

export interface TcgBarcodeLabel {
  value: string;
  product: string;
  quality: string;
  price: number;
  quantity: number;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character);
}

function createLabelMarkup(label: TcgBarcodeLabel): string {
  const barcode = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  JsBarcode(barcode, label.value, {
    format: 'CODE128',
    displayValue: true,
    font: 'monospace',
    fontSize: 10,
    height: 48,
    margin: 4,
    background: '#ffffff',
    lineColor: '#111111',
  });

  return `<article class="label"><div class="product">${escapeHtml(label.product)}</div>${barcode.outerHTML}<div class="meta">${escapeHtml(label.quality)} · $${Math.round(label.price).toLocaleString('es-CL')}</div></article>`;
}

export function printTcgBarcodeLabels(labels: TcgBarcodeLabel[]): boolean {
  const printableLabels = labels.flatMap((label) => {
    const count = Math.max(0, Math.min(100, Math.floor(label.quantity)));
    return Array.from({ length: count }, () => createLabelMarkup(label));
  });

  if (printableLabels.length === 0) return false;

  const sheets: string[] = [];
  for (let index = 0; index < printableLabels.length; index += 21) {
    sheets.push(`<section class="sheet">${printableLabels.slice(index, index + 21).join('')}</section>`);
  }

  const printWindow = window.open('', '_blank', 'width=900,height=700');
  if (!printWindow) {
    window.alert('Permite ventanas emergentes para imprimir las etiquetas.');
    return false;
  }

  printWindow.document.open();
  printWindow.document.write(`<!doctype html><html><head><title>Etiquetas TCG</title><style>
    @page { size: A4 portrait; margin: 5mm; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #111; font-family: Arial, sans-serif; }
    .sheet { width: 200mm; min-height: 287mm; display: grid; grid-template-columns: repeat(3, 60mm); grid-auto-rows: 35mm; gap: 2mm; justify-content: center; align-content: start; page-break-after: always; }
    .sheet:last-child { page-break-after: auto; }
    .label { width: 60mm; height: 35mm; overflow: hidden; border: 0.2mm solid #ddd; padding: 1mm; display: flex; flex-direction: column; justify-content: center; align-items: center; }
    .product { width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: center; font-size: 7pt; font-weight: 600; }
    .label svg { width: 100%; max-height: 22mm; }
    .meta { width: 100%; text-align: center; font-size: 7pt; }
  </style></head><body>${sheets.join('')}</body></html>`);
  printWindow.document.close();
  printWindow.focus();
  window.setTimeout(() => printWindow.print(), 250);
  return true;
}
