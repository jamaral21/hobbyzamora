import { useEffect, useState } from 'react';
import { Link2, Loader2, Search, Unlink } from 'lucide-react';
import { marketProviderAPI, tcgVariantAPI, type PokeWalletCandidate, type PriceChartingCandidate } from '../../lib/api';

export function PriceChartingLink({ productId, variantId, productName, initialId, initialProvider = 'PRICECHARTING' }: {
  productId: string;
  variantId: string;
  productName: string;
  initialId?: string | null;
  initialProvider?: 'PRICECHARTING' | 'POKEWALLET';
}) {
  const [provider, setProvider] = useState<'PRICECHARTING' | 'POKEWALLET'>(initialProvider);
  const [game, setGame] = useState('pokemon');
  const [linkedId, setLinkedId] = useState(initialId ?? null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(productName);
  const [candidates, setCandidates] = useState<Array<PriceChartingCandidate | PokeWalletCandidate> | null>(null);
  const [pokeWalletSearch, setPokeWalletSearch] = useState<{ searchQuery: string; searchGame: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialId) return;
    let active = true;
    marketProviderAPI.get().then((config) => { if (active) setProvider(config.provider); }).catch(() => {});
    return () => { active = false; };
  }, [initialId]);

  const search = async () => {
    setBusy(true);
    setError('');
    setCandidates(null);
    try {
      const result = provider === 'POKEWALLET'
        ? await tcgVariantAPI.searchPokeWallet(game, query.trim())
        : await tcgVariantAPI.searchPriceCharting(query.trim());
      setCandidates(result.candidates);
      setPokeWalletSearch(provider === 'POKEWALLET' ? { searchQuery: query.trim(), searchGame: game } : null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo buscar.');
    } finally {
      setBusy(false);
    }
  };

  const save = async (id: string | null) => {
    setBusy(true);
    setError('');
    try {
      const result = provider === 'POKEWALLET'
        ? await tcgVariantAPI.setPokeWalletId(productId, variantId, id, id ? pokeWalletSearch ?? undefined : undefined)
        : await tcgVariantAPI.setPriceChartingId(productId, variantId, id);
      setLinkedId(provider === 'POKEWALLET'
        ? (result as { externalId: string | null }).externalId
        : (result as { priceChartingId: string | null }).priceChartingId);
      if (provider === 'POKEWALLET') {
        const candidate = candidates?.find((item) => item.id === id) as PokeWalletCandidate | undefined;
        if (candidate?.marketPrice && candidate.currency) {
          await tcgVariantAPI.setManualMarketPrice(productId, variantId, {
            marketPrice: candidate.marketPrice,
            currency: candidate.currency,
            externalId: candidate.id,
          });
          window.dispatchEvent(new CustomEvent('tcg-market-price-updated', { detail: { productId, variantId } }));
        }
      }
      setOpen(false);
      setCandidates(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo guardar la vinculación.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 border-t border-border pt-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-0 max-w-full text-muted-foreground">
          Proveedor externo:
          {linkedId
            ? <span className="block break-all font-mono text-xs [overflow-wrap:anywhere]">ID {linkedId}</span>
            : ' Sin vincular'}
        </span>
        <button type="button" className="inline-flex items-center gap-1 text-primary hover:underline" onClick={() => { setOpen(!open); setError(''); }}>
          <Link2 className="h-4 w-4" /> {open ? 'Cerrar búsqueda' : linkedId ? 'Cambiar vínculo' : 'Vincular precio de mercado'}
        </button>
        {linkedId && <button type="button" disabled={busy} className="inline-flex items-center gap-1 text-muted-foreground hover:text-destructive" onClick={() => void save(null)}><Unlink className="h-4 w-4" /> Desvincular</button>}
      </div>
      {open && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[150px_1fr_auto]">
            <select aria-label="Proveedor de precios" value={provider} onChange={(event) => { setProvider(event.target.value as 'PRICECHARTING' | 'POKEWALLET'); setCandidates(null); }} className="rounded border border-border bg-input-background px-2 py-2 text-sm text-foreground">
              <option value="PRICECHARTING">PriceCharting</option>
              <option value="POKEWALLET">PokéWallet</option>
            </select>
            {provider === 'POKEWALLET' && (
              <select aria-label="Juego PokéWallet" value={game} onChange={(event) => setGame(event.target.value)} className="rounded border border-border bg-input-background px-2 py-2 text-sm text-foreground">
                <option value="pokemon">Pokémon</option>
                <option value="one-piece">One Piece</option>
                <option value="mtg">Magic: The Gathering</option>
                <option value="yugioh">Yu-Gi-Oh!</option>
                <option value="lorcana">Lorcana</option>
                <option value="star-wars-unlimited">Star Wars Unlimited</option>
              </select>
            )}
            <input aria-label="Buscar en PriceCharting" value={query} onChange={(event) => setQuery(event.target.value)} maxLength={200} className="min-w-0 flex-1 rounded border border-border bg-input-background px-3 py-2 text-foreground" />
            <button type="button" disabled={busy || query.trim().length < 2} onClick={() => void search()} className="inline-flex items-center gap-1 rounded border border-border px-3 py-2 text-foreground disabled:opacity-50">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Buscar
            </button>
          </div>
          {candidates?.length === 0 && <p className="text-muted-foreground">Sin resultados.</p>}
          {candidates && candidates.length > 0 && (
            <ul className="max-h-60 divide-y divide-border overflow-auto rounded border border-border">
              {candidates.map((candidate) => (
                <li key={candidate.id}>
                  <button type="button" disabled={busy} onClick={() => void save(candidate.id)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-secondary disabled:opacity-50">
                    <span className="min-w-0"><span className="block break-words text-foreground">{candidate.name}</span><span className="block text-xs text-muted-foreground">{candidate.collection} · ID {candidate.id}</span>{'marketPrice' in candidate && candidate.marketPrice ? <span className="block text-xs text-emerald-500">Precio disponible: {candidate.marketPrice.toLocaleString('es-CL')} {candidate.currency}</span> : <span className="block text-xs text-amber-500">Sin precio de mercado disponible</span>}</span>
                    <span className="shrink-0 text-xs text-primary">Vincular</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </div>
  );
}