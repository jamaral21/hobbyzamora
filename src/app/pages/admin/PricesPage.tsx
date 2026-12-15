import { useEffect, useMemo, useState } from 'react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import { Card } from '../../components/design-system/Card';
import { Badge } from '../../components/design-system/Badge';
import { Button } from '../../components/design-system/Button';
import { Modal } from '../../components/design-system/Modal';
import { marketProviderAPI, pricesAPI, type MarketProvider, type MarketProviderConfig, type PriceReviewRow } from '../../lib/api';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts';
import { Check, RotateCcw, Printer, RefreshCw, Settings, TrendingUp, TrendingDown, Minus, Search, X } from 'lucide-react';

const filters = [
  { id: 'review', label: 'Por revisar' },
  { id: 'up', label: 'Suben 5%+' },
  { id: 'down', label: 'Bajan 5%+' },
  { id: 'below_cost', label: 'Bajo costo' },
  { id: 'labels', label: 'Etiquetas' },
  { id: 'all', label: 'Todas' },
] as const;

type FilterId = typeof filters[number]['id'];

const money = (value: number) => `$${Math.round(value).toLocaleString('es-CL')}`;
const marketMoney = (row: PriceReviewRow) => row.marketPrice == null
  ? 'Sin dato'
  : `${row.marketPrice.toLocaleString('es-CL', { maximumFractionDigits: 2 })} ${row.marketCurrency || 'USD'}`;

export default function PricesPage() {
  const [filter, setFilter] = useState<FilterId>('review');
  const [rows, setRows] = useState<PriceReviewRow[]>([]);
  const [counters, setCounters] = useState<Record<FilterId, number>>({ review: 0, up: 0, down: 0, below_cost: 0, labels: 0, all: 0 });
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncingVariantId, setSyncingVariantId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selected, setSelected] = useState<PriceReviewRow | null>(null);
  const [history, setHistory] = useState<Array<{ date: string; market: number | null; salePrice: number; cost: number }>>([]);
  const [manualPrice, setManualPrice] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [providerConfig, setProviderConfig] = useState<MarketProviderConfig | null>(null);
  const [savingProvider, setSavingProvider] = useState(false);

  const load = async (nextFilter = filter) => {
    setLoading(true);
    setError('');
    try {
      const result = await pricesAPI.review(nextFilter);
      setRows(result.rows);
      setCounters(result.counters);
      setSelectedIds((current) => current.filter((id) => result.rows.some((row) => row.variantId === id)));
      setSelected((current) => current ? result.rows.find((row) => row.variantId === current.variantId) ?? null : null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo cargar la revisión de precios');
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(filter); }, [filter]);

  useEffect(() => {
    marketProviderAPI.get().then(setProviderConfig).catch(() => setError('No se pudo cargar el proveedor de precios.'));
  }, []);

  const changeProvider = async (provider: MarketProvider) => {
    setSavingProvider(true);
    setError('');
    try {
      setProviderConfig(await marketProviderAPI.save(provider));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo guardar el proveedor de precios.');
    } finally {
      setSavingProvider(false);
    }
  };

  useEffect(() => {
    if (!selected) return;
    setManualPrice(String(selected.actual));
    let active = true;
    pricesAPI.history(selected.variantId, 90)
      .then((result) => { if (active) setHistory(result.history.map((point) => ({ date: point.date, market: point.market, salePrice: point.salePrice, cost: point.cost }))); })
      .catch(() => { if (active) setHistory([]); });
    return () => { active = false; };
  }, [selected?.variantId, selected?.marketUpdatedAt]);

  const chartData = useMemo(() => history.map((point) => ({
    date: new Date(point.date).toLocaleDateString('es-CL', { day: '2-digit', month: 'short' }),
    market: point.market,
    actual: point.salePrice,
    cost: point.cost,
  })), [history]);

  const toggleSelected = (variantId: string) => {
    setSelectedIds((current) => current.includes(variantId) ? current.filter((id) => id !== variantId) : [...current, variantId]);
  };

  const actOnRow = async (row: PriceReviewRow, action: 'accept' | 'keep' | 'undo') => {
    setError('');
    try {
      if (action === 'accept') await pricesAPI.accept(row.variantId);
      if (action === 'keep') await pricesAPI.keep(row.variantId);
      if (action === 'undo') await pricesAPI.undo(row.variantId);
      await load(filter);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo aplicar la acción');
    }
  };

  const saveManual = async () => {
    if (!selected) return;
    const price = Number(manualPrice);
    if (!Number.isFinite(price) || price <= 0) {
      setError('Ingresa un precio manual válido');
      return;
    }
    setError('');
    try {
      await pricesAPI.manual(selected.variantId, Math.round(price));
      await load(filter);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo guardar el precio');
    }
  };

  const applyBulk = async (action: 'ACCEPT' | 'KEEP') => {
    const eligible = action === 'KEEP'
      ? selectedIds
      : rows.filter((row) => selectedIds.includes(row.variantId) && row.suggested >= row.cost).map((row) => row.variantId);
    if (eligible.length === 0) {
      setError('No hay variantes elegibles para aceptar en bloque');
      setBulkOpen(false);
      return;
    }
    try {
      await pricesAPI.bulk(eligible, action);
      setSelectedIds([]);
      setBulkOpen(false);
      await load(filter);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo aplicar la acción masiva');
    }
  };

  const sync = async () => {
    setSyncing(true);
    setError('');
    try {
      const result = await pricesAPI.sync();
      await load(filter);
      if (result.partial) setError(`No se pudo actualizar ${result.failed} variante(s).`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'La sincronización falló');
    } finally {
      setSyncing(false);
    }
  };

  const syncVariant = async (variantId: string) => {
    setSyncingVariantId(variantId);
    setError('');
    try {
      await pricesAPI.sync(variantId);
      await load(filter);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'La sincronización de la variante falló');
    } finally {
      setSyncingVariantId(null);
    }
  };

  const reprint = async (ids: string[]) => {
    if (ids.length === 0) return;
    try {
      await pricesAPI.reprintLabels(ids);
      await load(filter);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo marcar la reimpresión');
    }
  };

  const selectedBulk = rows.filter((row) => selectedIds.includes(row.variantId));
  const bulkAcceptCount = selectedBulk.filter((row) => row.suggested >= row.cost).length;

  return (
    <AdminLayout>
      <div className="space-y-5">
        <header className="flex flex-col gap-4 border-b border-border pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs uppercase text-muted-foreground">Control de catálogo</p>
            <h1 className="mt-1 text-2xl font-semibold text-foreground">Precios en vivo</h1>
            <p className="mt-1 text-sm text-muted-foreground">Historial local · ningún cambio se acepta automáticamente</p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-muted-foreground">Proveedor de precios
              <select aria-label="Proveedor de precios global" value={providerConfig?.provider ?? ''} disabled={!providerConfig || savingProvider} onChange={(event) => void changeProvider(event.target.value as MarketProvider)} className="mt-1 block min-h-10 rounded border border-border bg-input px-3 text-sm text-foreground">
                {!providerConfig && <option value="">Cargando...</option>}
                <option value="POKEWALLET" disabled={providerConfig ? !providerConfig.configured.POKEWALLET : true}>PokéWallet{providerConfig && !providerConfig.configured.POKEWALLET ? ' (sin credencial)' : ''}</option>
                <option value="PRICECHARTING" disabled={providerConfig ? !providerConfig.configured.PRICECHARTING : true}>PriceCharting{providerConfig && !providerConfig.configured.PRICECHARTING ? ' (sin credencial)' : ''}</option>
              </select>
            </label>
            <Button variant="outline" onClick={() => setError('Configuración de margen disponible próximamente')}><Settings className="h-4 w-4" /> Reglas</Button>
            <Button onClick={() => void sync()} disabled={syncing || syncingVariantId !== null}>{syncing ? <RefreshCw className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}{syncing ? 'Sincronizando' : 'Sincronizar ahora'}</Button>
          </div>
        </header>

        {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
          {filters.map((item) => (
            <button key={item.id} type="button" onClick={() => { setFilter(item.id); setSelected(null); setSelectedIds([]); }} className={`min-h-16 rounded-lg border p-3 text-left transition ${filter === item.id ? 'border-primary bg-primary/10' : 'border-border bg-card hover:border-primary/30'}`}>
              <span className="block font-mono text-xl text-foreground">{counters[item.id]}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{item.label}</span>
            </button>
          ))}
        </div>

        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
            <span className="mr-auto text-sm text-foreground">{selectedIds.length} seleccionadas</span>
            <Button variant="outline" onClick={() => setBulkOpen(true)}><Check className="h-4 w-4" /> Acción masiva</Button>
            <Button variant="ghost" onClick={() => setSelectedIds([])}><X className="h-4 w-4" /> Quitar selección</Button>
          </div>
        )}

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <Card padding="none" className="min-w-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-[950px] w-full text-sm">
                <thead className="border-b border-border bg-secondary/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="w-12 px-3 py-3"><input type="checkbox" checked={selectedIds.length > 0 && selectedIds.length === rows.length} onChange={(event) => setSelectedIds(event.target.checked ? rows.map((row) => row.variantId) : [])} /></th>
                    <th className="px-3 py-3 text-left">Carta</th>
                    <th className="px-3 py-3 text-right">Stock</th>
                    <th className="px-3 py-3 text-right">Costo</th>
                    <th className="px-3 py-3 text-right">Actual</th>
                    <th className="px-3 py-3 text-right">Mercado</th>
                    <th className="px-3 py-3 text-right">Sugerido CLP</th>
                    <th className="px-3 py-3 text-right">Cambio</th>
                    <th className="px-3 py-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan={9} className="p-12 text-center text-muted-foreground"><RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin" /> Cargando precios…</td></tr>
                  ) : rows.length === 0 ? (
                    <tr><td colSpan={9} className="p-12 text-center text-muted-foreground">Todo revisado o sin variantes para este filtro.</td></tr>
                  ) : rows.map((row) => (
                    <tr key={row.variantId} className={`border-b border-border/70 ${selected?.variantId === row.variantId ? 'bg-primary/5' : 'hover:bg-secondary/20'}`}>
                      <td className="px-3 py-3"><input type="checkbox" checked={selectedIds.includes(row.variantId)} onChange={() => toggleSelected(row.variantId)} /></td>
                      <td className="px-3 py-3"><button type="button" className="max-w-[260px] text-left" onClick={() => setSelected(row)}><span className="block truncate font-medium text-foreground">{row.name}</span><span className="text-xs text-muted-foreground">{row.state || 'Sin estado'} · {row.set || 'Sin set'}</span></button></td>
                      <td className="px-3 py-3 text-right font-mono">{row.stock}</td>
                      <td className="px-3 py-3 text-right font-mono">{money(row.cost)}</td>
                      <td className="px-3 py-3 text-right font-mono">{money(row.actual)}</td>
                      <td className="px-3 py-3 text-right font-mono text-accent"><div className="flex items-center justify-end gap-2"><span>{marketMoney(row)}</span><button type="button" title="Actualizar precio de mercado" aria-label={`Actualizar precio de mercado de ${row.name}`} disabled={syncing || syncingVariantId !== null} onClick={() => void syncVariant(row.variantId)} className="rounded p-2 text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${syncingVariantId === row.variantId ? 'animate-spin' : ''}`} /></button></div></td>
                      <td className={`px-3 py-3 text-right font-mono ${row.suggested < row.cost ? 'text-destructive' : 'text-primary'}`}>{money(row.suggested)}</td>
                      <td className="px-3 py-3 text-right"><Badge variant={row.suggested < row.cost ? 'danger' : row.delta >= 5 ? 'success' : row.delta <= -5 ? 'warning' : 'default'}>{row.delta > 0 ? '+' : ''}{row.delta.toFixed(1)}%</Badge></td>
                      <td className="px-3 py-3 text-right">
                        {row.resolved ? <button type="button" onClick={() => void actOnRow(row, 'undo')} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><RotateCcw className="h-3.5 w-3.5" /> {row.status === 'ACCEPTED' ? 'Aceptado' : row.status === 'KEPT' ? 'Mantenido' : 'Manual'} ↺</button> : <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => void actOnRow(row, 'keep')}><Minus className="h-3.5 w-3.5" /> Mantener</Button><Button size="sm" disabled={row.suggested < row.cost} onClick={() => void actOnRow(row, 'accept')}><Check className="h-3.5 w-3.5" /> Aceptar</Button></div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {selected && (
            <aside className="rounded-lg border border-border bg-card p-4">
              <div className="mb-4 border-b border-border pb-3">
                <p className="text-xs text-muted-foreground">Detalle</p>
                <h2 className="mt-1 text-lg font-semibold text-foreground">{selected.name}</h2>
                <p className="text-xs text-muted-foreground">{selected.state || 'Sin estado'} · {selected.set || 'Sin set'}</p>
              </div>

              <div className="mb-4 h-52 rounded-lg border border-border p-2">
                {chartData.length === 0 ? <div className="flex h-full items-center justify-center text-xs text-muted-foreground">Sin historial local</div> : <ResponsiveContainer width="100%" height="100%"><LineChart data={chartData}><XAxis dataKey="date" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} /><Tooltip /><ReferenceLine y={selected.cost} stroke="#f59e0b" strokeDasharray="4 4" /><Line type="monotone" dataKey="market" stroke="#22d3ee" strokeWidth={2} dot={false} /><Line type="monotone" dataKey="actual" stroke="#e5e7eb" strokeWidth={2} dot={false} /><Line type="monotone" dataKey="cost" stroke="#f59e0b" strokeWidth={1} dot={false} /></LineChart></ResponsiveContainer>}
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Costo</span><span className="font-mono">{money(selected.cost)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Actual</span><span className="font-mono">{money(selected.actual)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Mercado</span><span className="font-mono text-accent">{marketMoney(selected)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Sugerido CLP</span><span className={`font-mono ${selected.suggested < selected.cost ? 'text-destructive' : 'text-primary'}`}>{money(selected.suggested)}</span></div>
              </div>

              {selected.labelNeedsReprint && <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300"><p>La etiqueta impresa dice {money(selected.labelPrice)}. Ahora vale {money(selected.actual)}.</p><Button size="sm" variant="outline" className="mt-2" onClick={() => void reprint([selected.variantId])}><Printer className="h-3.5 w-3.5" /> Reimprimir</Button></div>}

              <label className="mt-4 block text-xs text-muted-foreground">Precio manual
                <div className="mt-1 flex gap-2"><input type="text" inputMode="numeric" value={manualPrice} onChange={(event) => setManualPrice(event.target.value.replace(/\D/g, ''))} className="min-h-11 min-w-0 flex-1 rounded border border-border bg-input px-3 font-mono text-foreground" /><Button onClick={() => void saveManual()}><Check className="h-4 w-4" /> Guardar</Button></div>
              </label>

              <div className="mt-4 grid grid-cols-2 gap-2"><Button variant="outline" onClick={() => void actOnRow(selected, 'keep')}><Minus className="h-4 w-4" /> Mantener</Button><Button disabled={selected.suggested < selected.cost} onClick={() => void actOnRow(selected, 'accept')}><Check className="h-4 w-4" /> Aceptar</Button></div>
            </aside>
          )}
        </div>
      </div>

      <Modal isOpen={bulkOpen} onClose={() => setBulkOpen(false)} title="Confirmar acción masiva" size="md">
        <div className="space-y-4"><p className="text-sm text-muted-foreground">Se aplicará sobre {selectedBulk.length} variantes seleccionadas.</p><div className="grid grid-cols-2 gap-2 text-sm"><div className="rounded border border-border p-3"><span className="block text-xs text-muted-foreground">Aceptables</span><span className="font-mono text-lg">{bulkAcceptCount}</span></div><div className="rounded border border-border p-3"><span className="block text-xs text-muted-foreground">Bajo costo</span><span className="font-mono text-lg">{selectedBulk.filter((row) => row.suggested < row.cost).length}</span></div></div><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setBulkOpen(false)}>Cancelar</Button><Button variant="outline" onClick={() => void applyBulk('KEEP')}>Mantener seleccionadas</Button><Button disabled={bulkAcceptCount === 0} onClick={() => void applyBulk('ACCEPT')}>Aceptar sugeridos</Button></div></div>
      </Modal>
    </AdminLayout>
  );
}
