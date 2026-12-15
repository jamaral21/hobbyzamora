import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, Loader2, Search, X } from 'lucide-react';
import { Badge } from '../design-system/Badge';
import { Button } from '../design-system/Button';
import { Card } from '../design-system/Card';
import { Input } from '../design-system/Input';
import { Modal } from '../design-system/Modal';
import { SegmentedControl } from '../design-system/SegmentedControl';
import { marketProviderAPI, productsAPI, posAPI, tradeInAPI, type MarketProvider, type PriceChartingCandidate, type Product } from '../../lib/api';
import type { POSTradeIn } from '../../lib/store';
import { calculateStoreTradeInOffer, calculateTcgTradeInOffer, expectedTradeInMargin } from '../../lib/tradeInPricing';

type AppraisalKind = 'Carta TCG' | 'Producto de tienda' | 'Otra cosa';
type MobileStep = 'search' | 'appraise' | 'lot';
type TcgCondition = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG';
type StoreCondition = 'SEALED' | 'OPENED_COMPLETE' | 'INCOMPLETE';
type BarcodeScanResult = { rawValue: string };
type BarcodeDetectorLike = { detect: (video: HTMLVideoElement) => Promise<BarcodeScanResult[]> };
type BarcodeDetectorWindow = Window & { BarcodeDetector?: new () => BarcodeDetectorLike };

const CATEGORIES = ['Reloj', 'Consola o videojuego', 'Figura', 'Beyblade usado', 'Ropa o accesorio', 'Otro'];
const TCG_CONDITIONS: Array<{ code: TcgCondition; label: string }> = [
  { code: 'NM', label: 'NM · 100%' },
  { code: 'LP', label: 'LP · 85%' },
  { code: 'MP', label: 'MP · 70%' },
  { code: 'HP', label: 'HP · 50%' },
  { code: 'DMG', label: 'DMG · 30%' },
];
const STORE_CONDITIONS: Array<{ code: StoreCondition; label: string }> = [
  { code: 'SEALED', label: 'Sellado' },
  { code: 'OPENED_COMPLETE', label: 'Abierto completo' },
  { code: 'INCOMPLETE', label: 'Incompleto' },
];
const money = (value: number) => `$${Math.round(value).toLocaleString('es-CL')}`;

export function TradeInAppraisal({
  isOpen,
  onClose,
  onAdd,
  items = [],
  saleTotal = 0,
  onRemove,
  onMovePersonalToInventory,
}: {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (item: POSTradeIn) => void;
  items?: POSTradeIn[];
  saleTotal?: number;
  onRemove?: (id: string) => void;
  onMovePersonalToInventory: () => boolean;
}) {
  const [kind, setKind] = useState<AppraisalKind>('Carta TCG');
  const [mobileStep, setMobileStep] = useState<MobileStep>('search');
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof tradeInAPI.getSettings>> | null>(null);
  const [settingsError, setSettingsError] = useState('');
  const [query, setQuery] = useState('');
  const [language, setLanguage] = useState<'ALL' | 'EN' | 'JP'>('ALL');
  const [marketProvider, setMarketProvider] = useState<MarketProvider | null>(null);
  const [game, setGame] = useState('pokemon');
  const [cardResults, setCardResults] = useState<PriceChartingCandidate[]>([]);
  const [productResults, setProductResults] = useState<Product[]>([]);
  const [searchedProductQuery, setSearchedProductQuery] = useState('');
  const [retryNonce, setRetryNonce] = useState(0);
  const [selectedCard, setSelectedCard] = useState<PriceChartingCandidate | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [matchedStock, setMatchedStock] = useState(0);
  const [tcgCondition, setTcgCondition] = useState<TcgCondition>('NM');
  const [storeCondition, setStoreCondition] = useState<StoreCondition>('SEALED');
  const [isGraded, setIsGraded] = useState(false);
  const [grade, setGrade] = useState<'10' | '9' | '8' | '7' | '6'>('10');
  const [manualTcg, setManualTcg] = useState(false);
  const [manualCardName, setManualCardName] = useState('');
  const [otherName, setOtherName] = useState('');
  const [otherCategory, setOtherCategory] = useState('Otro');
  const [valueInput, setValueInput] = useState('');
  const [resaleInput, setResaleInput] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [destination, setDestination] = useState<'inventory' | 'personal'>('inventory');
  const [searching, setSearching] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const addedTotal = items.reduce((sum, item) => sum + item.value, 0);
  const addedInventoryTotal = items.filter((item) => item.destination === 'inventory').reduce((sum, item) => sum + item.value, 0);
  const addedPersonalTotal = items.filter((item) => item.destination === 'personal').reduce((sum, item) => sum + item.value, 0);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    tradeInAPI.getSettings()
      .then((result) => { if (active) { setSettings(result); setSettingsError(''); } })
      .catch((requestError) => { if (active) setSettingsError(requestError instanceof Error ? requestError.message : 'No se pudo cargar la configuración de tasación.'); });
    marketProviderAPI.get()
      .then((result) => { if (active) setMarketProvider(result.provider); })
      .catch(() => { if (active) setError('No se pudo cargar el proveedor de precios. Puedes tasar a mano.'); });
    return () => { active = false; };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || mobileStep !== 'search' || kind === 'Otra cosa' || query.trim().length < 3 || (kind === 'Carta TCG' && !marketProvider)) {
      setSearching(false);
      setCardResults([]);
      setProductResults([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setError('');
      try {
        if (kind === 'Carta TCG') {
          const result = await tradeInAPI.searchCards(query.trim(), marketProvider === 'POKEWALLET' ? 'ALL' : language, game);
          if (active) setCardResults(result.candidates);
        } else {
          const result = await posAPI.getProducts(query.trim());
          if (active) {
            setProductResults(result.filter((product) => !product.isPresale).slice(0, 20));
            setSearchedProductQuery(query.trim());
          }
        }
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : 'La búsqueda no está disponible.');
      } finally {
        if (active) setSearching(false);
      }
    }, 400);
    return () => { active = false; window.clearTimeout(timer); };
  }, [isOpen, kind, language, game, marketProvider, mobileStep, query, retryNonce]);

  useEffect(() => {
    if (!cameraOpen) return;
    let active = true;
    let stream: MediaStream | null = null;
    let animationFrame = 0;
    const Detector = (window as BarcodeDetectorWindow).BarcodeDetector;

    const startScanning = async () => {
      if (!Detector || !navigator.mediaDevices?.getUserMedia) {
        setError('El escaneo de cámara no está disponible en este navegador. Busca por nombre o número.');
        setCameraOpen(false);
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (!active || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        const detector = new Detector();
        const scanFrame = async () => {
          if (!active || !videoRef.current) return;
          try {
            if (videoRef.current.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
              const results = await detector.detect(videoRef.current);
              if (results[0]?.rawValue) {
                setQuery(results[0].rawValue);
                setCameraOpen(false);
                setMobileStep('search');
                return;
              }
            }
          } catch {
            // Wait for the next camera frame.
          }
          if (active) animationFrame = window.requestAnimationFrame(() => { void scanFrame(); });
        };
        void scanFrame();
      } catch {
        setError('No se pudo iniciar la cámara. Puedes buscar por nombre o número.');
        setCameraOpen(false);
      }
    };

    void startScanning();
    return () => {
      active = false;
      window.cancelAnimationFrame(animationFrame);
      stream?.getTracks().forEach((track) => track.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [cameraOpen]);

  const selectedMarketCents = selectedCard
    ? (isGraded ? selectedCard.gradedPriceCents : selectedCard.loosePriceCents)
    : null;
  const marketRate = selectedCard?.currency === 'EUR' ? settings?.eurClpRate : settings?.usdClpRate;
  const currencySettings = settings ? { ...settings, usdClpRate: marketRate ?? null } : null;
  const tcgConditionForCalc = isGraded ? 'NM' : tcgCondition;
  const tcgOffer = calculateTcgTradeInOffer({
    marketPriceCents: selectedMarketCents,
    settings: currencySettings,
    condition: tcgConditionForCalc,
    inStock: matchedStock,
  });
  const storeOffer = selectedProduct
    ? calculateStoreTradeInOffer({ salePrice: Number(selectedProduct.price), settings, condition: storeCondition })
    : null;
  const suggestedOffer = kind === 'Carta TCG' ? tcgOffer : kind === 'Producto de tienda' ? storeOffer : null;
  const value = Number(valueInput);
  const resalePrice = Number(resaleInput);
  const expectedResale = kind === 'Carta TCG' && selectedMarketCents != null && marketRate
    ? Math.round((selectedMarketCents / 100) * marketRate)
    : kind === 'Producto de tienda' && selectedProduct ? Number(selectedProduct.price) : null;
  const margin = expectedTradeInMargin(expectedResale, value);
  const fixedInventory = kind !== 'Otra cosa';
  const validValue = Number.isSafeInteger(value) && value > 0;
  const validTcgSelection = Boolean(selectedCard || (manualTcg && manualCardName.trim()));
  const validProductSelection = Boolean(selectedProduct);
  const validOtherDescription = Boolean(otherName.trim());
  const validOtherResale = destination === 'personal' || (Number.isSafeInteger(resalePrice) && resalePrice > 0);
  const canAdd = validValue && (kind === 'Carta TCG'
    ? validTcgSelection
    : kind === 'Producto de tienda' ? validProductSelection : validOtherDescription && validOtherResale);

  const resetForNextItem = () => {
    setQuery('');
    setCardResults([]);
    setProductResults([]);
    setSearchedProductQuery('');
    setSelectedCard(null);
    setSelectedProduct(null);
    setMatchedStock(0);
    setManualTcg(false);
    setManualCardName('');
    setOtherName('');
    setOtherCategory('Otro');
    setValueInput('');
    setResaleInput('');
    setPhotoUrl('');
    setDestination('inventory');
    setIsGraded(false);
    setGrade('10');
    setTcgCondition('NM');
    setStoreCondition('SEALED');
    setError('');
    setSuccess('Artículo agregado al lote. Puedes tasar el siguiente.');
    const nextStep = kind === 'Otra cosa' ? 'appraise' : 'search';
    setMobileStep(nextStep);
    if (nextStep === 'search') window.setTimeout(() => searchInputRef.current?.focus(), 0);
  };

  const close = () => {
    setCameraOpen(false);
    onClose();
  };

  const selectCard = async (candidate: PriceChartingCandidate) => {
    setSelectedCard(candidate);
    setManualTcg(false);
    setMatchedStock(0);
    setValueInput('');
    setMobileStep('appraise');
    try {
      const { stock } = candidate.provider === 'POKEWALLET'
        ? await tradeInAPI.getLinkedStock(candidate.id, 'POKEWALLET')
        : await tradeInAPI.getLinkedStock(candidate.id);
      setMatchedStock(stock);
    } catch {
      setMatchedStock(0);
    }
  };

  const selectProduct = (product: Product) => {
    setSelectedProduct(product);
    setStoreCondition('SEALED');
    const offer = calculateStoreTradeInOffer({ salePrice: Number(product.price), settings, condition: 'SEALED' });
    setValueInput(offer ? String(offer) : '');
    setMobileStep('appraise');
  };

  useEffect(() => {
    if (suggestedOffer !== null && suggestedOffer !== undefined) setValueInput(String(suggestedOffer));
  }, [suggestedOffer]);

  const updateTcgCondition = (condition: TcgCondition) => {
    setTcgCondition(condition);
    const offer = calculateTcgTradeInOffer({ marketPriceCents: selectedMarketCents, settings: currencySettings, condition, inStock: matchedStock });
    setValueInput(offer ? String(offer) : '');
  };

  const updateStoreCondition = (condition: StoreCondition) => {
    setStoreCondition(condition);
    const offer = selectedProduct
      ? calculateStoreTradeInOffer({ salePrice: Number(selectedProduct.price), settings, condition })
      : null;
    setValueInput(offer ? String(offer) : '');
  };

  const uploadPhoto = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const result = await productsAPI.uploadImage(file);
      setPhotoUrl(result.url);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo subir la foto.');
    } finally {
      setUploading(false);
    }
  };

  const addItem = () => {
    if (!canAdd) {
      setError(kind === 'Otra cosa'
        ? 'Ingresa una descripción, valor y precio de venta si irá al inventario.'
        : 'Selecciona un resultado o completa una tasación manual válida.');
      return;
    }
    const tcgName = selectedCard
      ? `${selectedCard.name}${selectedCard.number ? ` · #${selectedCard.number}` : ''}${selectedCard.collection ? ` · ${selectedCard.collection}` : ''}${selectedCard.language ? ` · ${selectedCard.language}` : ''}${isGraded ? ` · PSA ${grade}` : ` · ${tcgCondition}`}`
      : `${manualCardName.trim()} · ${tcgCondition}${isGraded ? ` · PSA ${grade}` : ''}`;
    const storeName = selectedProduct ? `${selectedProduct.name} · ${STORE_CONDITIONS.find(({ code }) => code === storeCondition)?.label}` : '';
    onAdd({
      id: crypto.randomUUID(),
      kind: kind === 'Carta TCG' ? `Carta TCG${isGraded ? ` · PSA ${grade}` : ` · ${tcgCondition}`}`
        : kind === 'Producto de tienda' ? `Producto · ${storeCondition}` : otherCategory,
      name: kind === 'Carta TCG' ? tcgName : kind === 'Producto de tienda' ? storeName : otherName.trim(),
      value,
      destination: fixedInventory ? 'inventory' : destination,
      ...(kind === 'Otra cosa' && destination === 'inventory' ? { resalePrice } : {}),
      ...(photoUrl ? { photoUrl } : {}),
    });
    resetForNextItem();
  };

  const movePersonalItemsToInventory = () => {
    const personalItemsWithoutResale = items.some((item) =>
      item.destination === 'personal' &&
      !item.kind.startsWith('Carta TCG') && !item.kind.startsWith('Producto') &&
      (!item.resalePrice || item.resalePrice <= 0),
    );
    if (personalItemsWithoutResale) {
      setError('Agrega precio de venta a los artículos personales antes de pasarlos al inventario.');
      setMobileStep('lot');
      return;
    }
    onMovePersonalToInventory();
    setError('');
    setSuccess('Artículos personales marcados para venta.');
  };

  const searchSection = (
    <Card className="space-y-4 p-4">
      <header className="flex items-center justify-between gap-2">
        <h3 className="font-semibold text-foreground">Buscar artículo</h3>
        {kind === 'Carta TCG' && <Button type="button" variant="outline" className="min-h-11" onClick={() => { setError(''); setCameraOpen(true); }}><Camera className="h-4 w-4" /> Escanear</Button>}
      </header>
      <SegmentedControl
        ariaLabel="Tipo de artículo recibido"
        value={kind}
        onChange={(next) => { setKind(next); setQuery(''); setSelectedCard(null); setSelectedProduct(null); setManualTcg(false); setError(''); setMobileStep(next === 'Otra cosa' ? 'appraise' : 'search'); }}
        className="grid w-full grid-cols-3"
        options={[{ label: 'Carta TCG', value: 'Carta TCG' }, { label: 'Producto', value: 'Producto de tienda' }, { label: 'Otra cosa', value: 'Otra cosa' }]}
      />
      {kind !== 'Otra cosa' && (
        <>
          {kind === 'Carta TCG' && marketProvider === 'PRICECHARTING' && (
            <label className="block text-sm text-muted-foreground">Idioma
              <select aria-label="Idioma de carta" value={language} onChange={(event) => setLanguage(event.target.value as 'ALL' | 'EN' | 'JP')} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-input-background px-3 text-foreground">
                <option value="ALL">Todos</option><option value="EN">Inglés</option><option value="JP">Japonés</option>
              </select>
            </label>
          )}
          {kind === 'Carta TCG' && marketProvider === 'POKEWALLET' && (
            <label className="block text-sm text-muted-foreground">Juego
              <select aria-label="Juego TCG" value={game} onChange={(event) => setGame(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-input-background px-3 text-foreground">
                <option value="pokemon">Pokémon</option><option value="one-piece">One Piece</option><option value="mtg">Magic: The Gathering</option><option value="yugioh">Yu-Gi-Oh!</option><option value="lorcana">Lorcana</option><option value="star-wars-unlimited">Star Wars Unlimited</option>
              </select>
            </label>
          )}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input ref={searchInputRef} value={query} onChange={(event) => { setQuery(event.target.value); setCardResults([]); setProductResults([]); setSearchedProductQuery(''); setMobileStep('search'); }} placeholder={kind === 'Carta TCG' ? 'Nombre o número, mínimo 3 caracteres' : 'Nombre del producto, mínimo 3 caracteres'} className="min-h-11 w-full rounded-lg border border-border bg-input-background pl-9 pr-3 text-foreground" />
          </div>
          {query.trim().length < 3 && <p className="text-xs text-muted-foreground">Escribe al menos 3 caracteres. Buscaremos 400 ms después de dejar de escribir.</p>}
          {searching && <p className="inline-flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Buscando…</p>}
          {kind === 'Carta TCG' && cardResults.length > 0 && (
            <ul className="max-h-64 divide-y divide-border overflow-auto rounded-lg border border-border">
              {cardResults.map((candidate) => (
                <li key={candidate.id}>
                  <button type="button" onClick={() => void selectCard(candidate)} className="w-full p-3 text-left hover:bg-secondary">
                    <span className="block font-medium text-foreground">{candidate.name}</span>
                    <span className="block text-xs text-muted-foreground">{candidate.collection}{candidate.number ? ` · #${candidate.number}` : ''} · {candidate.language ?? 'Idioma sin dato'}</span>
                    <span className="mt-1 block text-xs text-accent">Loose: {candidate.loosePriceCents == null ? 'sin precio' : `${(candidate.loosePriceCents / 100).toFixed(2)} ${candidate.currency || 'USD'}`} · Graded: {candidate.gradedPriceCents == null ? 'sin precio' : `${(candidate.gradedPriceCents / 100).toFixed(2)} ${candidate.currency || 'USD'}`}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {kind === 'Producto de tienda' && productResults.length > 0 && (
            <ul className="max-h-64 divide-y divide-border overflow-auto rounded-lg border border-border">
              {productResults.map((product) => (
                <li key={product.id}><button type="button" onClick={() => selectProduct(product)} className="flex w-full items-center gap-3 p-3 text-left hover:bg-secondary">
                  <img src={product.images[0]} alt="" className="h-12 w-12 rounded object-cover" />
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium text-foreground">{product.name}</span><span className="text-xs text-muted-foreground">Stock {product.stock}</span></span>
                  <span className="font-mono text-primary">{money(product.price)}</span>
                </button></li>
              ))}
            </ul>
          )}
          {kind === 'Producto de tienda' && query.trim().length >= 3 && !searching && searchedProductQuery === query.trim() && productResults.length === 0 && !error && (
            <p role="status" className="rounded border border-dashed border-border p-3 text-sm text-muted-foreground">No se encontraron productos disponibles para esa búsqueda.</p>
          )}
          {error && <div role="alert" className="space-y-2 rounded border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"><p>{error}</p><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" className="min-h-11" onClick={() => { setError(''); setRetryNonce((value) => value + 1); }}>Reintentar</Button>{kind === 'Carta TCG' && <Button type="button" variant="outline" className="min-h-11" onClick={() => { setManualTcg(true); setSelectedCard(null); setError(''); setValueInput(''); setMobileStep('appraise'); }}>Tasar a mano</Button>}</div></div>}
          {kind === 'Carta TCG' && !selectedCard && !manualTcg && !searching && query.trim().length >= 3 && cardResults.length === 0 && !error && <Button type="button" variant="outline" className="min-h-11" onClick={() => { setManualTcg(true); setManualCardName(query.trim()); setValueInput(''); setMobileStep('appraise'); }}>Sin resultados · Tasar a mano</Button>}
        </>
      )}
      {cameraOpen && <div className="space-y-2"><video ref={videoRef} className="max-h-56 w-full rounded-lg bg-black" playsInline muted /><Button type="button" variant="outline" className="min-h-11" onClick={() => setCameraOpen(false)}>Cerrar cámara</Button></div>}
    </Card>
  );

  const appraisalSection = (
    <Card className="space-y-4 p-4">
      <header className="flex items-center justify-between gap-3"><h3 className="font-semibold text-foreground">Tasación</h3><Badge variant="info">{kind}</Badge></header>
      {settingsError && <p role="alert" className="text-xs text-amber-400">No se cargó la configuración; puedes tasar a mano. {settingsError}</p>}
      {kind === 'Carta TCG' && (
        <>
          {selectedCard ? <div className="rounded border border-border p-3"><p className="font-medium text-foreground">{selectedCard.name}</p><p className="text-xs text-muted-foreground">{selectedCard.collection}{selectedCard.number ? ` · #${selectedCard.number}` : ''} · {selectedCard.language ?? 'Idioma sin dato'}</p><p className="text-xs text-muted-foreground">Stock con vínculo {selectedCard.provider === 'POKEWALLET' ? 'PokéWallet' : 'PriceCharting'}: {matchedStock}</p></div> : <Input label="Carta para tasar a mano" value={manualCardName} onChange={(event) => setManualCardName(event.target.value)} maxLength={200} />}
          <label className="flex min-h-11 items-center gap-3 text-sm text-foreground"><input type="checkbox" checked={isGraded} onChange={(event) => setIsGraded(event.target.checked)} /> Gradeada</label>
          {isGraded ? <label className="block text-sm text-muted-foreground">Grado PSA<select value={grade} onChange={(event) => setGrade(event.target.value as typeof grade)} className="mt-1 min-h-11 w-full rounded border border-border bg-input-background px-3 text-foreground">{['10', '9', '8', '7', '6'].map((value) => <option key={value} value={value}>PSA {value}</option>)}</select></label> : <label className="block text-sm text-muted-foreground">Estado<select value={tcgCondition} onChange={(event) => updateTcgCondition(event.target.value as TcgCondition)} className="mt-1 min-h-11 w-full rounded border border-border bg-input-background px-3 text-foreground">{TCG_CONDITIONS.map(({ code, label }) => <option key={code} value={code}>{label}</option>)}</select></label>}
          <p className="text-xs text-muted-foreground">{selectedMarketCents == null ? 'Sin precio de mercado. Ingresa una oferta manual.' : marketRate && settings ? `${(selectedMarketCents / 100).toFixed(2)} ${selectedCard?.currency || 'USD'} → ${money((selectedMarketCents / 100) * marketRate)} CLP → estado ${settings.tcgConditionPercentages[tcgConditionForCalc]}% → intercambio ${matchedStock >= settings.highStockThreshold ? settings.tcgHighStockTradeInPercent : settings.tcgTradeInPercent}%` : `Falta configurar el tipo de cambio ${selectedCard?.currency || 'USD'}→CLP. Puedes tasar a mano.`}</p>
          {expectedResale != null && margin != null && <p className={margin >= 0 ? 'text-xs text-emerald-400' : 'text-xs text-amber-400'}>{margin >= 0 ? `Margen esperado ${money(margin)}` : `Sin margen: baja la oferta ${money(-margin)}`}</p>}
        </>
      )}
      {kind === 'Producto de tienda' && (
        <>
          {selectedProduct && <div className="rounded border border-border p-3"><p className="font-medium text-foreground">{selectedProduct.name}</p><p className="text-xs text-muted-foreground">Precio {money(selectedProduct.price)} · Costo {money(selectedProduct.cost)} · Stock {selectedProduct.stock}</p></div>}
          <label className="block text-sm text-muted-foreground">Estado<select value={storeCondition} onChange={(event) => updateStoreCondition(event.target.value as StoreCondition)} className="mt-1 min-h-11 w-full rounded border border-border bg-input-background px-3 text-foreground">{STORE_CONDITIONS.map(({ code, label }) => <option key={code} value={code}>{label}</option>)}</select></label>
          {selectedProduct && <p className="text-xs text-muted-foreground">Precio venta {money(selectedProduct.price)} × estado {settings?.storeConditionPercentages[storeCondition] ?? 0}% × intercambio {settings?.storeTradeInPercent ?? 0}%</p>}
          {expectedResale != null && margin != null && <p className={margin >= 0 ? 'text-xs text-emerald-400' : 'text-xs text-amber-400'}>{margin >= 0 ? `Margen esperado ${money(margin)}` : `Sin margen: baja la oferta ${money(-margin)}`}</p>}
        </>
      )}
      {kind === 'Otra cosa' && (
        <>
          <Input label="Descripción" value={otherName} onChange={(event) => setOtherName(event.target.value)} maxLength={200} placeholder="Ej. Reloj Casio" />
          <label className="block text-sm text-muted-foreground">Categoría<select value={otherCategory} onChange={(event) => setOtherCategory(event.target.value)} className="mt-1 min-h-11 w-full rounded border border-border bg-input-background px-3 text-foreground">{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
          <SegmentedControl ariaLabel="Destino del artículo" value={destination} onChange={setDestination} options={[{ label: 'Lo vendo después', value: 'inventory' }, { label: 'Me lo quedo', value: 'personal' }]} />
          {destination === 'inventory' && <Input label="Precio de venta estimado" type="number" min="1" inputMode="numeric" value={resaleInput} onChange={(event) => setResaleInput(event.target.value.replace(/\D/g, ''))} />}
          {photoUrl && <img src={photoUrl} alt="Artículo recibido" className="max-h-40 rounded object-contain" />}
          <label className="inline-flex min-h-11 cursor-pointer items-center rounded border border-border px-3 text-sm text-foreground">{uploading ? 'Subiendo foto…' : 'Añadir foto'}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" disabled={uploading} onChange={(event) => void uploadPhoto(event.target.files?.[0])} /></label>
        </>
      )}
      <label className="block text-sm text-muted-foreground">Oferta editable
        <span className="mt-1 grid grid-cols-[48px_1fr_48px] gap-2">
          <Button type="button" variant="secondary" className="min-h-11" onClick={() => setValueInput(String(Math.max(0, Number(valueInput || suggestedOffer || 0) - (kind === 'Carta TCG' ? 500 : 1000))))}>−</Button>
          <input type="text" inputMode="numeric" pattern="[0-9]*" value={valueInput} onChange={(event) => setValueInput(event.target.value.replace(/\D/g, ''))} aria-label="Oferta de intercambio en pesos chilenos" className="min-h-11 w-full rounded border border-border bg-input-background px-2 text-center font-mono text-lg text-primary" />
          <Button type="button" variant="secondary" className="min-h-11" onClick={() => setValueInput(String(Number(valueInput || suggestedOffer || 0) + (kind === 'Carta TCG' ? 500 : 1000)))}>+</Button>
        </span>
      </label>
      {kind !== 'Otra cosa' && !suggestedOffer && <p className="text-xs text-amber-400">Falta precio de mercado o configuración. La oferta puede ingresarse a mano.</p>}
      {!canAdd && <p role="status" className="text-xs text-muted-foreground">
        {!validValue ? 'Ingresa una oferta mayor que cero.' : kind === 'Otra cosa' && !validOtherDescription ? 'Agrega una descripción.' : kind === 'Otra cosa' && !validOtherResale ? 'Ingresa precio de venta o cambia el destino a uso personal.' : 'Selecciona un artículo para continuar.'}
      </p>}
      <Button type="button" className="min-h-11 w-full" onClick={addItem} disabled={!canAdd || uploading}>Agregar · {value > 0 ? money(value) : '$0'}</Button>
    </Card>
  );

  const lotSection = (
    <Card className="space-y-3 p-4">
      <header><h3 className="font-semibold text-foreground">Lote recibido · {items.length} {items.length === 1 ? 'artículo' : 'artículos'}</h3></header>
      {items.length === 0 ? <p className="text-sm text-muted-foreground">Lote vacío.</p> : <ul className="max-h-64 space-y-2 overflow-auto">{items.map((item) => <li key={item.id} className="flex items-start gap-2 rounded border border-border p-2"><div className="min-w-0 flex-1"><p className="truncate text-sm text-foreground">{item.name}</p><p className="text-xs text-muted-foreground">{item.kind} · {item.destination === 'inventory' ? 'Para vender' : 'Uso personal'}</p></div><span className="font-mono text-sm text-primary">{money(item.value)}</span>{onRemove && <button type="button" aria-label={`Quitar ${item.name}`} onClick={() => onRemove(item.id)} className="min-h-11 min-w-11 rounded text-muted-foreground hover:text-destructive"><X className="mx-auto h-4 w-4" /></button>}</li>)}</ul>}
      <div className="space-y-1 border-t border-border pt-3 text-xs"><p className="text-emerald-400">Para vender {money(addedInventoryTotal)}</p><p className="text-amber-300">Uso personal {money(addedPersonalTotal)}</p><p className="font-medium text-foreground">El intercambio cubre {money(addedTotal)} de {money(saleTotal)}</p></div>
      <Button type="button" variant="outline" className="min-h-11 w-full" disabled={!items.some((item) => item.destination === 'personal')} onClick={movePersonalItemsToInventory}>Pasar {items.filter((item) => item.destination === 'personal').length} a la venta</Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {success && <p role="status" className="text-xs text-emerald-400">{success}</p>}
    </Card>
  );

  const mobileSteps: Array<{ id: MobileStep; label: string }> = [{ id: 'search', label: 'Buscar' }, { id: 'appraise', label: 'Tasar' }, { id: 'lot', label: `Lote · ${items.length}` }];

  return (
    <Modal isOpen={isOpen} onClose={close} title="Tasación de intercambio" size="xl">
      <div className="space-y-3">
        <nav className="grid grid-cols-3 gap-1 lg:hidden" aria-label="Pasos de tasación">
          {mobileSteps.map((step) => <button key={step.id} type="button" aria-current={mobileStep === step.id ? 'step' : undefined} onClick={() => setMobileStep(step.id)} className={`min-h-11 rounded px-2 text-xs ${mobileStep === step.id ? 'bg-primary/15 text-primary' : 'text-muted-foreground'}`}>{step.label}</button>)}
        </nav>
        <div className="grid gap-3 lg:grid-cols-3">
          <section className={mobileStep === 'search' ? 'block' : 'hidden lg:block'}>{searchSection}</section>
          <section className={mobileStep === 'appraise' ? 'block' : 'hidden lg:block'}>{appraisalSection}</section>
          <section className={mobileStep === 'lot' ? 'block' : 'hidden lg:block'}>{lotSection}</section>
        </div>
        {cameraOpen && <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-4 bg-black p-4"><video ref={videoRef} className="max-h-[70vh] w-full rounded object-contain" playsInline muted /><Button type="button" variant="outline" className="min-h-11" onClick={() => setCameraOpen(false)}>Cerrar cámara</Button></div>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {success && <p role="status" className="text-sm text-emerald-400">{success}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" className="min-h-11" onClick={close}>Cerrar tasación</Button><Button type="button" className="min-h-11" disabled={!items.some((item) => item.destination === 'personal')} onClick={movePersonalItemsToInventory}>Pasar {items.filter((item) => item.destination === 'personal').length} a la venta</Button></div>
      </div>
    </Modal>
  );
}