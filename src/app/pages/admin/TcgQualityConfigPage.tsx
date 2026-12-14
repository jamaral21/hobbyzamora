import { useEffect, useState } from 'react';
import { Loader2, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import { Button } from '../../components/design-system/Button';
import { Card } from '../../components/design-system/Card';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { tcgQualityConfigAPI, type TcgQualityConfigItem } from '../../lib/api';

const EXAMPLE_QUALITIES: TcgQualityConfigItem[] = [
  { name: 'Near Mint', code: 'NM', active: true },
  { name: 'Lightly Played', code: 'LP', active: true },
  { name: 'Moderately Played', code: 'MP', active: true },
  { name: 'Heavily Played', code: 'HP', active: true },
  { name: 'Damaged', code: 'DMG', active: true },
];

export default function TcgQualityConfigPage() {
  const { isAuthenticated } = useAdminAuth();
  const [qualities, setQualities] = useState<TcgQualityConfigItem[]>([]);
  const [provisional, setProvisional] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    tcgQualityConfigAPI.get()
      .then((config) => {
        if (cancelled) return;
        setQualities(config.qualities);
        setProvisional(config.provisional);
      })
      .catch((requestError) => {
        if (!cancelled) setError(requestError instanceof Error ? requestError.message : 'No se pudo cargar la configuración');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [isAuthenticated]);

  const updateQuality = (index: number, patch: Partial<TcgQualityConfigItem>) => {
    setQualities((current) => current.map((quality, itemIndex) => itemIndex === index ? { ...quality, ...patch } : quality));
    setMessage('');
  };

  const save = async () => {
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const config = await tcgQualityConfigAPI.save(qualities);
      setQualities(config.qualities);
      setProvisional(config.provisional);
      setMessage('Configuración guardada. Sigue siendo referencial hasta validar el esquema con el cliente.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo guardar la configuración');
    } finally {
      setSaving(false);
    }
  };

  const restoreExamples = () => {
    setQualities(EXAMPLE_QUALITIES.map((quality) => ({ ...quality })));
    setProvisional(true);
    setMessage('Ejemplos restaurados en el formulario. Guarda para persistirlos.');
    setError('');
  };

  return (
    <AdminLayout>
      <div className="mx-auto max-w-5xl space-y-6">
        <header>
          <h1 className="mb-2 text-3xl text-foreground">Calidades TCG</h1>
          <p className="text-muted-foreground">Configuración provisional para variantes por condición.</p>
        </header>

        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
          Estos códigos son ejemplos editables. No generan SKU ni códigos de barras y no afectan productos hasta confirmar el esquema con el cliente.
          {provisional && <span className="ml-1 font-semibold">Configuración provisional.</span>}
        </div>

        {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
        {message && <div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{message}</div>}

        <Card padding="none">
          <div className="grid grid-cols-[1fr_150px_100px_44px] gap-3 border-b border-border px-4 py-3 text-xs font-semibold uppercase text-muted-foreground sm:px-5">
            <span>Calidad</span><span>Código ejemplo</span><span>Activa</span><span />
          </div>
          {loading ? (
            <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
          ) : (
            <div className="divide-y divide-border">
              {qualities.map((quality, index) => (
                <div key={`${index}-${quality.code}`} className="grid grid-cols-[1fr_150px_100px_44px] items-center gap-3 px-4 py-3 sm:px-5">
                  <input
                    value={quality.name}
                    maxLength={40}
                    aria-label={`Nombre de calidad ${index + 1}`}
                    onChange={(event) => updateQuality(index, { name: event.target.value })}
                    className="min-w-0 rounded-md border border-border bg-input px-3 py-2 text-sm text-foreground"
                  />
                  <input
                    value={quality.code}
                    maxLength={12}
                    aria-label={`Código de calidad ${index + 1}`}
                    onChange={(event) => updateQuality(index, { code: event.target.value.toUpperCase() })}
                    className="min-w-0 rounded-md border border-border bg-input px-3 py-2 font-mono text-sm text-foreground"
                  />
                  <label className="flex items-center gap-2 text-sm text-foreground">
                    <input type="checkbox" checked={quality.active} onChange={(event) => updateQuality(index, { active: event.target.checked })} className="h-4 w-4 accent-primary" />
                    {quality.active ? 'Sí' : 'No'}
                  </label>
                  <button type="button" aria-label={`Eliminar ${quality.name || 'calidad'}`} onClick={() => setQualities((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="rounded p-2 text-muted-foreground hover:bg-secondary hover:text-destructive">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              {qualities.length === 0 && <p className="p-6 text-sm text-muted-foreground">Agrega al menos una calidad.</p>}
            </div>
          )}
          <div className="flex flex-wrap gap-2 border-t border-border p-4 sm:px-5">
            <Button variant="outline" onClick={() => setQualities((current) => [...current, { name: '', code: '', active: true }])} disabled={loading || saving}>
              <Plus className="h-4 w-4" /> Agregar calidad
            </Button>
            <Button variant="ghost" onClick={restoreExamples} disabled={loading || saving}>
              <RotateCcw className="h-4 w-4" /> Restaurar ejemplos
            </Button>
            <Button className="ml-auto" onClick={() => void save()} disabled={loading || saving || qualities.length === 0}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Guardar
            </Button>
          </div>
        </Card>

        <p className="text-xs text-muted-foreground">Código permitido: hasta 12 caracteres A–Z, 0–9, guion o guion bajo. Los códigos deben ser únicos.</p>
      </div>
    </AdminLayout>
  );
}
