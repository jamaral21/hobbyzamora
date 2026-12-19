import { useEffect, useRef, useState } from 'react';
import { Link2, Loader2, Search, Unlink } from 'lucide-react';
import { marketProviderAPI, tcgVariantAPI, type PokeWalletCandidate, type PriceChartingCandidate } from '../../lib/api';

export type MarketPriceSelection = {
  provider: 'PRICECHARTING' | 'POKEWALLET';
  candidate: PriceChartingCandidate | PokeWalletCandidate;
  searchQuery: string;
  searchGame: string;
};

export function getCandidateMarketPrice(candidate: PriceChartingCandidate | PokeWalletCandidate): { amount: number; currency: 'USD' | 'EUR' } | null {
  if ('loosePriceCents' in candidate) {
    const amount = candidate.loosePriceCents == null ? 0 : candidate.loosePriceCents / 100;
    return Number.isFinite(amount) && amount > 0 ? { amount, currency: candidate.currency || 'USD' } : null;
  }
  const amount = candidate.marketPrice;
  return amount != null && Number.isFinite(amount) && amount > 0 && candidate.currency
    ? { amount, currency: candidate.currency }
    : null;
}

type Props = {
  productName: string;
  initialId?: string | null;
  initialProvider?: 'PRICECHARTING' | 'POKEWALLET';
} & (
  | { productId: string; variantId: string; onSelect?: never }
  | { productId?: never; variantId?: never; onSelect: (selection: MarketPriceSelection | null) => void }
);

export function PriceChartingLink({ productId, variantId, productName, initialId, initialProvider = 'PRICECHARTING', onSelect }: Props) {
  const [provider, setProvider] = useState<'PRICECHARTING' | 'POKEWALLET'>(initialProvider);
  const [game, setGame] = useState('pokemon');
  const [linkedId, setLinkedId] = useState(initialId ?? null);
  const [open, setOpen] = useState(Boolean(onSelect));
  const [query, setQuery] = useState(productName);
  const previousProductName = useRef(productName);
  const searchVersion = useRef(0);
  const providerChanged = useRef(false);
  const searchTimer = useRef<number | undefined>();
  const [selected, setSelected] = useState<MarketPriceSelection | null>(null);
  const [candidates, setCandidates] = useState<Array<PriceChartingCandidate | PokeWalletCandidate> | null>(null);
  const [pokeWalletSearch, setPokeWalletSearch] = useState<{ searchQuery: string; searchGame: string } | null>(null);
  const [autoSearched, setAutoSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (query === previousProductName.current && query !== productName) {
      searchVersion.current += 1;
      setBusy(false);
      setCandidates(null);
      setQuery(productName);
    }
    previousProductName.current = productName;
  }, [productName]);

  useEffect(() => {
    if (initialId || autoSearched) return;
    let active = true;
    marketProviderAPI.get().then(async (config) => {
      if (!active) return;
      if (!providerChanged.current && config.provider !== provider) {
        searchVersion.current += 1;
        setBusy(false);
        setCandidates(null);
        setProvider(config.provider);
      }
      setAutoSearched(true);
      if (query.trim().length >= 2) {
        setOpen(true);
      }
    }).catch((requestError) => {
      if (active) setError(requestError instanceof Error ? requestError.message : 'No se pudo cargar el proveedor de precios.');
    });
    return () => { active = false; };
  }, [initialId, autoSearched, query]);

  const search = async () => {
    window.clearTimeout(searchTimer.current);
    const version = ++searchVersion.current;
    const searchQuery = query.trim();
    const searchGame = game;
    const searchProvider = provider;
    setBusy(true);
    setError('');
    setCandidates(null);
    try {
      const result = searchProvider === 'POKEWALLET'
        ? await tcgVariantAPI.searchPokeWallet(searchGame, searchQuery)
        : await tcgVariantAPI.searchPriceCharting(searchQuery);
      if (version !== searchVersion.current) return;
      setCandidates(result.candidates);
      setPokeWalletSearch({ searchQuery, searchGame });
    } catch (requestError) {
      if (version === searchVersion.current) setError(requestError instanceof Error ? requestError.message : 'No se pudo buscar.');
    } finally {
      if (version === searchVersion.current) setBusy(false);
    }
  };

  useEffect(() => {
    if (!open || initialId || candidates !== null) return;
    if (provider === 'POKEWALLET' && query.trim().length < 2) return;
    if (provider === 'PRICECHARTING' && query.trim().length < 2) return;
    searchTimer.current = window.setTimeout(() => {
      void search();
    }, 500);
    return () => window.clearTimeout(searchTimer.current);
  }, [open, initialId, provider, game, query]);

  const save = async (id: string | null) => {
    if (onSelect) {
      const candidate = candidates?.find((item) => item.id === id);
      if (!candidate) return;
      if (!pokeWalletSearch) return;
      const selection = { provider, candidate, ...pokeWalletSearch };
      setSelected(selection);
      onSelect(selection);
      setOpen(false);
      return;
    }
    if (!productId || !variantId) return;
    setBusy(true);
    setError('');
    try {
      const result = provider === 'POKEWALLET'
        ? await tcgVariantAPI.setPokeWalletId(productId, variantId, id, id ? pokeWalletSearch ?? undefined : undefined)
        : await tcgVariantAPI.setPriceChartingId(productId, variantId, id);
      setLinkedId(provider === 'POKEWALLET'
        ? (result as { externalId: string | null }).externalId
        : (result as { priceChartingId: string | null }).priceChartingId);
      const candidate = candidates?.find((item) => item.id === id);
      const marketPrice = candidate && getCandidateMarketPrice(candidate);
      if (candidate && marketPrice) {
        const priceResult = await tcgVariantAPI.setManualMarketPrice(productId, variantId, {
          marketPrice: marketPrice.amount,
          currency: marketPrice.currency,
          externalId: provider === 'POKEWALLET' ? candidate.id : null,
        });
        if (priceResult.market.priceClp == null) {
          setError('El producto quedó vinculado, pero no se pudo convertir el precio a CLP. Ingresa el precio manualmente.');
        } else {
          window.dispatchEvent(new CustomEvent('tcg-market-price-updated', { detail: { productId, variantId } }));
        }
      } else if (candidate) {
        setError('El producto quedó vinculado, pero no tiene un precio de mercado disponible.');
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
          {selected
            ? <span className="block break-words text-foreground">{selected.candidate.name} · {selected.provider === 'POKEWALLET' ? 'PokéWallet' : 'PriceCharting'}</span>
            : linkedId
            ? <span className="block break-all font-mono text-xs [overflow-wrap:anywhere]">ID {linkedId}</span>
            : ' Sin vincular'}
        </span>
        <button type="button" className="inline-flex items-center gap-1 text-primary hover:underline" onClick={() => { setOpen(!open); setError(''); }}>
          <Link2 className="h-4 w-4" /> {open ? 'Cerrar búsqueda' : linkedId || selected ? 'Cambiar vínculo' : 'Vincular precio de mercado'}
        </button>
        {selected && onSelect && <button type="button" className="inline-flex items-center gap-1 text-muted-foreground hover:text-destructive" onClick={() => { setSelected(null); onSelect(null); }}><Unlink className="h-4 w-4" /> Quitar selección</button>}
        {linkedId && <button type="button" disabled={busy} className="inline-flex items-center gap-1 text-muted-foreground hover:text-destructive" onClick={() => void save(null)}><Unlink className="h-4 w-4" /> Desvincular</button>}
      </div>
      {open && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[150px_1fr_auto]">
            <select aria-label="Proveedor de precios" value={provider} onChange={(event) => { providerChanged.current = true; searchVersion.current += 1; setBusy(false); setProvider(event.target.value as 'PRICECHARTING' | 'POKEWALLET'); setCandidates(null); }} className="rounded border border-border bg-input-background px-2 py-2 text-sm text-foreground">
              <option value="PRICECHARTING">PriceCharting</option>
              <option value="POKEWALLET">PokéWallet</option>
            </select>
            {provider === 'POKEWALLET' && (
              <select aria-label="Juego PokéWallet" value={game} onChange={(event) => { searchVersion.current += 1; setBusy(false); setGame(event.target.value); setCandidates(null); }} className="rounded border border-border bg-input-background px-2 py-2 text-sm text-foreground">
                <option value="pokemon">Pokémon</option>
                <option value="one-piece">One Piece</option>
                <option value="mtg">Magic: The Gathering</option>
                <option value="yugioh">Yu-Gi-Oh!</option>
                <option value="lorcana">Lorcana</option>
                <option value="star-wars-unlimited">Star Wars Unlimited</option>
              </select>
            )}
            <input aria-label="Buscar por nombre" value={query} onChange={(event) => { searchVersion.current += 1; setBusy(false); setQuery(event.target.value); setCandidates(null); }} maxLength={200} className="min-w-0 flex-1 rounded border border-border bg-input-background px-3 py-2 text-foreground" />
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
                    <span className="min-w-0"><span className="block break-words text-foreground">{candidate.name}</span><span className="block text-xs text-muted-foreground">{candidate.collection} · ID {candidate.id}</span>{'marketPrice' in candidate && candidate.marketPrice ? <span className="block text-xs text-emerald-500">Precio disponible: {candidate.marketPrice.toLocaleString('es-CL')} {candidate.currency}</span> : 'loosePriceCents' in candidate && candidate.loosePriceCents != null ? <span className="block text-xs text-emerald-500">Precio disponible: {(candidate.loosePriceCents / 100).toLocaleString('es-CL')} {candidate.currency || 'USD'}</span> : <span className="block text-xs text-amber-500">Sin precio de mercado disponible</span>}</span>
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