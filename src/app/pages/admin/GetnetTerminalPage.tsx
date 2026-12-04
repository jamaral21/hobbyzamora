import { useEffect, useState } from 'react';
import { Activity, Download, Loader2, Printer, RefreshCw, RotateCcw, Search } from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import { Card } from '../../components/design-system/Card';
import { Button } from '../../components/design-system/Button';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { posAPI } from '../../lib/api';

const SALE_TYPES = [
  { value: 1, label: 'Compra afecta' },
  { value: 2, label: 'Factura afecta' },
  { value: 3, label: 'Compra exenta' },
  { value: 4, label: 'Factura exenta' },
  { value: 5, label: 'Recaudación afecta' },
  { value: 6, label: 'Recaudación exenta' },
];

type C2COperation = {
  id: string;
  action: string;
  idPosTxs: string | null;
  operationId: string | null;
  saleType: number | null;
  printOnPos: boolean;
  status: string;
  responseCode: string | null;
  responseMessage: string | null;
  requestJson: unknown;
  responseJson: unknown;
  createdAt: string;
};

function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2) || '{}';
}

export default function GetnetTerminalPage() {
  const { isAuthenticated } = useAdminAuth();
  const [operations, setOperations] = useState<C2COperation[]>([]);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedOperation, setSelectedOperation] = useState<C2COperation | null>(null);
  const [printOnPos, setPrintOnPos] = useState(false);
  const [operationId, setOperationId] = useState('');
  const [authorizationCode, setAuthorizationCode] = useState('');
  const [returnAmount, setReturnAmount] = useState('');
  const [idPosTxs, setIdPosTxs] = useState('');

  const loadOperations = async () => {
    if (!isAuthenticated) return;
    setLoading(true);
    setError(null);
    try {
      const data = await posAPI.getGetnetOperations({ limit: 25 });
      setOperations(data.operations);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo cargar el historial C2C');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOperations();
  }, [isAuthenticated]);

  const execute = async (action: 'POLL' | 'REFUND' | 'CLOSE' | 'DETAILS' | 'RETURN' | 'DUPLICATE' | 'GET_TRANSACTION' | 'C2C_MODE', data: Record<string, unknown> = {}) => {
    setRunning(action);
    setError(null);
    try {
      const result = await posAPI.executeGetnetCommand({
        action,
        printOnPos,
        ...data,
      } as Parameters<typeof posAPI.executeGetnetCommand>[0]);
      await loadOperations();
      setSelectedOperation({
        id: `${action}-${Date.now()}`,
        action,
        idPosTxs: result.idPosTxs,
        operationId: operationId || null,
        saleType: null,
        printOnPos,
        status: result.status,
        responseCode: result.responseCode,
        responseMessage: result.responseMessage,
        requestJson: data,
        responseJson: result.getnet,
        createdAt: new Date().toISOString(),
      });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No fue posible ejecutar la operación C2C');
    } finally {
      setRunning(null);
    }
  };

  const exportOperation = (operation: C2COperation) => {
    const blob = new Blob([JSON.stringify(operation, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `getnet-${operation.action.toLowerCase()}-${operation.createdAt.slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AdminLayout>
      <div className="mb-8 flex items-start justify-between gap-4">
        <div>
          <h1 className="mb-2 text-3xl text-foreground">Terminal Getnet</h1>
          <p className="text-muted-foreground">Operaciones C2C, estados y evidencia de certificación</p>
        </div>
        <Button variant="outline" onClick={() => void loadOperations()} disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Actualizar
        </Button>
      </div>

      {error && <div className="mb-6 rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div>}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="mb-4 text-lg font-semibold text-foreground">Operaciones obligatorias</h2>
          <div className="mb-4 flex items-center gap-3">
            <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-foreground">
              <input type="checkbox" checked={printOnPos} onChange={(event) => setPrintOnPos(event.target.checked)} className="h-4 w-4 accent-primary" />
              Imprimir en POS
            </label>
            <span className="text-xs text-muted-foreground">Aplica a cierre, detalle, anulación y devolución</span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Button variant="outline" disabled={running !== null} onClick={() => void execute('C2C_MODE', { c2cMode: false })}>
              {running === 'C2C_MODE' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Activity className="h-4 w-4" />}
              Salir modo C2C
            </Button>
            <Button variant="outline" disabled={running !== null} onClick={() => void execute('C2C_MODE', { c2cMode: true })}>
              {running === 'C2C_MODE' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Activity className="h-4 w-4" />}
              Entrar modo C2C
            </Button>
            <Button variant="outline" disabled={running !== null} onClick={() => void execute('POLL')}>
              {running === 'POLL' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Activity className="h-4 w-4" />}
              Reconocer terminal
            </Button>
            <Button variant="outline" disabled={running !== null} onClick={() => void execute('CLOSE')}>
              {running === 'CLOSE' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
              Cierre
            </Button>
            <Button variant="outline" disabled={running !== null} onClick={() => void execute('DETAILS')}>
              {running === 'DETAILS' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Detalle de ventas
            </Button>
            <Button variant="outline" disabled={running !== null} onClick={() => void execute('DUPLICATE', { operationId: Number(operationId) || undefined })}>
              <RotateCcw className="h-4 w-4" />
              Duplicado
            </Button>
          </div>

          <div className="mt-6 grid gap-3 border-t border-border pt-5 sm:grid-cols-2">
            <label className="text-sm text-muted-foreground">Operation ID
              <input value={operationId} onChange={(event) => setOperationId(event.target.value)} inputMode="numeric" className="mt-1 w-full rounded-lg border border-border bg-input px-3 py-2 text-foreground" placeholder="Ej: 123456" />
            </label>
            <label className="text-sm text-muted-foreground">Código de autorización
              <input value={authorizationCode} onChange={(event) => setAuthorizationCode(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-input px-3 py-2 text-foreground" placeholder="Solo para devolución" />
            </label>
            <label className="text-sm text-muted-foreground">Monto devolución
              <input value={returnAmount} onChange={(event) => setReturnAmount(event.target.value)} inputMode="numeric" className="mt-1 w-full rounded-lg border border-border bg-input px-3 py-2 text-foreground" placeholder="CLP" />
            </label>
            <label className="text-sm text-muted-foreground">IdPosTxs
              <input value={idPosTxs} onChange={(event) => setIdPosTxs(event.target.value)} inputMode="numeric" className="mt-1 w-full rounded-lg border border-border bg-input px-3 py-2 text-foreground" placeholder="Consulta directa" />
            </label>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Button variant="outline" disabled={!operationId || running !== null} onClick={() => void execute('REFUND', { operationId: Number(operationId) })}>Anular venta</Button>
            <Button variant="outline" disabled={!authorizationCode || !returnAmount || running !== null} onClick={() => void execute('RETURN', { authorizationCode, amount: Number(returnAmount) })}>Devolver monto</Button>
            <Button variant="outline" disabled={!idPosTxs || running !== null} onClick={() => void execute('GET_TRANSACTION', { idPosTxs })}>Consultar ID</Button>
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 text-lg font-semibold text-foreground">Resultado</h2>
          {selectedOperation ? (
            <div className="space-y-3">
              <p className="text-sm font-medium text-foreground">{selectedOperation.action}</p>
              {selectedOperation.idPosTxs && <p className="break-all text-xs text-muted-foreground">IdPosTxs: {selectedOperation.idPosTxs}</p>}
              {selectedOperation.responseCode && <p className="text-sm text-foreground">Código: {selectedOperation.responseCode}</p>}
              {selectedOperation.responseMessage && <p className="text-sm text-muted-foreground">Mensaje: {selectedOperation.responseMessage}</p>}
              <div className="space-y-2">
                <p className="text-xs font-medium uppercase text-muted-foreground">Request</p>
                <pre className="max-h-[220px] overflow-auto rounded-lg border border-border bg-secondary/40 p-3 text-xs text-foreground">{formatJson(selectedOperation.requestJson)}</pre>
                <p className="text-xs font-medium uppercase text-muted-foreground">Response inicial / final</p>
                <pre className="max-h-[220px] overflow-auto rounded-lg border border-border bg-secondary/40 p-3 text-xs text-foreground">{formatJson(selectedOperation.responseJson)}</pre>
              </div>
              <Button variant="outline" fullWidth onClick={() => exportOperation(selectedOperation)}>
                <Download className="h-4 w-4" /> Descargar evidencia
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Ejecuta una operación para ver su respuesta.</p>
          )}
        </Card>
      </div>

      <Card className="mt-6" padding="none">
        <div className="border-b border-border p-5">
          <h2 className="text-lg font-semibold text-foreground">Historial C2C</h2>
        </div>
        {loading ? (
          <div className="flex items-center justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
        ) : operations.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">Aún no hay operaciones C2C registradas.</p>
        ) : (
          <div className="divide-y divide-border">
            {operations.map((operation) => (
              <button key={operation.id} type="button" onClick={() => setSelectedOperation(operation)} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-secondary/40">
                <div>
                  <p className="text-sm font-medium text-foreground">{operation.action}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{new Date(operation.createdAt).toLocaleString('es-CL')}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm text-foreground">{operation.responseCode || operation.status}</p>
                  {operation.responseMessage && <p className="max-w-xs truncate text-xs text-muted-foreground">{operation.responseMessage}</p>}
                </div>
              </button>
            ))}
          </div>
        )}
      </Card>
    </AdminLayout>
  );
}
