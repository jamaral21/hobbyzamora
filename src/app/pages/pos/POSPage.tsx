import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Search, Barcode, Loader2, UserPlus, X, CheckCircle2 } from 'lucide-react';
import { Card, CardContent } from '../../components/design-system/Card';
import { Button } from '../../components/design-system/Button';
import { POSCart } from '../../components/pos/POSCart';
import { POSProductGrid } from '../../components/pos/POSProductGrid';
import { PaymentSelector, PaymentMethod } from '../../components/pos/PaymentSelector';
import { NegotiatePricePanel } from '../../components/pos/NegotiatePricePanel';
import { SaleBalance } from '../../components/pos/SaleBalance';
import { TradeInList } from '../../components/pos/TradeInList';
import { TradeInAppraisal } from '../../components/pos/TradeInAppraisal';
import { Modal } from '../../components/design-system/Modal';
import { usePOSProducts, useCustomers, useMutation } from '../../hooks/useData';
import { ApiError, customersAPI, posAPI, Customer } from '../../lib/api';
import { getDiscountedPrice, getProductDiscountPercent } from '../../lib/productPricing';
import { usePOSCartStore } from '../../lib/store';
import { pricesAPI } from '../../lib/api';

interface Product {
  id: string;
  name: string;
  price: number;
  discountPercent?: number;
  sku: string;
  category?: string;
  ean?: string | number | null;
  images: string[];
  stock: number;
  cost: number;
  floorPrice: number;
  isPresale?: boolean;
  matchedVariantId?: string;
  variants?: Array<{
    id: string;
    name: string;
    options: string[];
    price: number | null;
    stock: number;
    sku?: string | null;
    barcode?: string | null;
    qualityCode?: string | null;
    imageUrl?: string | null;
    floorPrice?: number;
    marketPrice?: number | null;
    marketPriceClp?: number | null;
    marketCurrency?: string | null;
    marketUpdatedAt?: string | null;
    priceChartingId?: string | null;
  }>;
}

export default function POSPage() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const posCart = usePOSCartStore();
  const cartItems = posCart.items;
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);
  const [searchQuery, setSearchQuery] = useState('');
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [presaleAttemptProduct, setPresaleAttemptProduct] = useState<Product | null>(null);
  const [customerTab, setCustomerTab] = useState<'search' | 'create'>('search');
  const [newCustomerForm, setNewCustomerForm] = useState({ name: '', email: '', phone: '' });
  const [customerError, setCustomerError] = useState<string | null>(null);
  const [saleResult, setSaleResult] = useState<{ orderNumber: string; change: number; method?: PaymentMethod; convention?: boolean } | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [quotedTotal, setQuotedTotal] = useState<number | null>(null);
  const [quoting, setQuoting] = useState(false);
  const quoteVersion = useRef(0);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [paymentFlowState, setPaymentFlowState] = useState<'idle' | 'sending' | 'pending' | 'completed'>('idle');
  const [saleType, setSaleType] = useState(1);
  const [printOnPos, setPrintOnPos] = useState(false);
  const [variantSelectionProduct, setVariantSelectionProduct] = useState<Product | null>(null);
  const [isTradeInAppraisalOpen, setIsTradeInAppraisalOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [getnetPending, setGetnetPending] = useState<{
    orderNumber: string;
    paymentId: string;
    operationId?: string;
    isChecking: boolean;
  } | null>(null);

  const { data: products, isLoading, error: productsError } = usePOSProducts(searchQuery || undefined);
  const { data: customers, isLoading: customersLoading, refetch: refetchCustomers } = useCustomers(
    { search: customerSearch || undefined },
    { enabled: isCustomerModalOpen }
  );
  const createSale = useMutation(posAPI.createSale);
  const createConventionSale = useMutation(posAPI.createConventionSale);
  const createCustomer = useMutation(customersAPI.create);

  useEffect(() => {
    const updateViewportWidth = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', updateViewportWidth);
    return () => window.removeEventListener('resize', updateViewportWidth);
  }, []);

  useEffect(() => {
    if (!pathname.endsWith('/convencion')) return;
    posCart.setConventionSale(true);
    if (!posCart.negotiationItemId && cartItems[0]) posCart.setNegotiationItemId(cartItems[0].id);
    navigate('/pos/negociar', { replace: true });
  }, [pathname]);

  useEffect(() => {
    if (scanMessage) {
      setScanMessage(null);
    }
  }, [searchQuery]);

  const addProductToCart = (
    product: Product,
    variant?: NonNullable<Product['variants']>[number],
    bypassPresaleCustomerCheck = false,
  ) => {
    if (variant && variant.stock <= 0) {
      setScanMessage(`La variante ${variant.qualityCode || ''} está agotada.`);
      return;
    }

    // Presale validation: require customer
    if (product.isPresale && !selectedCustomer && !bypassPresaleCustomerCheck) {
      setPresaleAttemptProduct(product);
      setIsCustomerModalOpen(true);
      return;
    }

    const discountPercent = getProductDiscountPercent(product);
    const originalPrice = variant?.price ?? product.price;
    const price = getDiscountedPrice(originalPrice, discountPercent);
    const itemId = `${product.id}:${variant?.id ?? 'BASE'}`;
    const variantLabel = variant?.qualityCode
      ? `Calidad: ${variant.options?.[0] || variant.qualityCode}`
      : product.variants?.some((item) => item.qualityCode) ? 'Base · Sin calidad' : undefined;
    const variantStock = variant?.stock ?? product.stock;
    if (!product.isPresale && variantStock <= 0) {
      setScanMessage('Esta variante no tiene stock disponible.');
      return;
    }
    const existingItem = cartItems.find((item) => item.id === itemId);
    if (existingItem) {
      if (!product.isPresale && existingItem.quantity >= variantStock) {
        setScanMessage(`Stock máximo disponible: ${variantStock}`);
        return;
      }
      posCart.updatePOSItem(itemId, { quantity: existingItem.quantity + 1 });
    } else {
      posCart.addPOSItem({
        id: itemId,
        productId: product.id,
        variantId: variant?.id ?? null,
        sku: variant?.sku || product.sku,
        variantLabel,
        stock: product.isPresale ? undefined : variantStock,
        name: product.name,
        price,
        originalPrice,
        listPrice: originalPrice,
        floorPrice: variant?.floorPrice ?? product.floorPrice ?? Math.ceil(product.cost || 0),
        marketPrice: variant?.marketPrice ?? null,
        marketPriceClp: variant?.marketPriceClp ?? (variant?.marketCurrency === 'CLP' ? variant.marketPrice : null),
        marketCurrency: variant?.marketCurrency ?? null,
        marketUpdatedAt: variant?.marketUpdatedAt ?? null,
        discountPercent,
        isPresale: Boolean(product.isPresale),
        quantity: 1,
        image: variant?.imageUrl || product.images[0],
      });
    }
  };

  const handleAddToCart = (product: Product, matchedVariantId?: string) => {
    const tcgVariants = (product.variants || []).filter((variant) => Boolean(variant.qualityCode));
    if (tcgVariants.length > 0) {
      const matchedVariant = matchedVariantId
        ? tcgVariants.find((variant) => variant.id === matchedVariantId)
        : undefined;
      if (matchedVariant) {
        addProductToCart(product, matchedVariant);
      } else {
        setVariantSelectionProduct(product);
      }
      return;
    }
    addProductToCart(product);
  };

  const handleScanLookup = async () => {
    const query = searchQuery.trim();

    if (!query) {
      searchInputRef.current?.focus();
      return;
    }

    setIsScanning(true);
    setScanMessage(null);

    try {
      const matches = await posAPI.scanProduct(query);

      if (matches.length === 1) {
        const product = matches[0] as Product;
        handleAddToCart(product, product.matchedVariantId);
        setScanMessage(product.matchedVariantId
          ? `Variante agregada: ${product.name} (${product.variants?.find((variant) => variant.id === product.matchedVariantId)?.qualityCode || 'TCG'})`
          : `Producto agregado: ${product.name}`);
        return;
      }

      setScanMessage(`Se encontraron ${matches.length} productos para este EAN/SKU. Selecciona el correcto en la lista.`);
    } catch (error: any) {
      setScanMessage(error?.message || 'No se encontraron productos para ese EAN/SKU.');
    } finally {
      setIsScanning(false);
    }
  };

  const handleUpdateQuantity = (id: string, quantity: number) => {
    const item = cartItems.find((cartItem) => cartItem.id === id);
    const safeQuantity = item ? Math.min(quantity, item.stock ?? quantity) : quantity;
    posCart.updateQuantity(id, safeQuantity);
  };

  const handleUpdatePrice = (id: string, price: number) => {
    const item = cartItems.find((cartItem) => cartItem.id === id);
    if (!item || item.isPresale || !Number.isSafeInteger(price) || price < 1) {
      setScanMessage('No se pudo actualizar el precio de este artículo.');
      return;
    }
    posCart.updatePOSItem(id, { price, finalPrice: price, reason: null });
  };

  const handleRemove = (id: string) => {
    posCart.removePOSItem(id);
    if (cartItems.length <= 1 && pathname.endsWith('/negociar')) navigate('/pos');
  };

  const handleNegotiate = (id?: string) => {
    const itemId = id || posCart.negotiationItemId || cartItems[0]?.id;
    if (!itemId) return;
    posCart.setConventionSale(true);
    posCart.setNegotiationItemId(itemId);
    navigate('/pos/negociar');
  };

  const handleCheckout = () => {
    if (posCart.isConventionSale) {
      posCart.setNegotiationItemId(posCart.negotiationItemId || cartItems[0]?.id || null);
      navigate('/pos/negociar');
      return;
    }
    setIsPaymentModalOpen(true);
    void quoteCheckout();
  };

  const saleItems = () => cartItems.map(item => ({
    productId: item.productId,
    variantId: item.variantId || undefined,
    variantName: item.variantLabel,
    quantity: item.quantity,
    price: item.listPrice,
    ...(item.finalPrice !== undefined ? { finalPrice: item.finalPrice, reason: item.reason ?? null } : {}),
  }));

  const quoteCheckout = async () => {
    const version = ++quoteVersion.current;
    setQuotedTotal(null);
    setPaymentError(null);
    setQuoting(true);
    try {
      const result = await posAPI.quoteSale({ items: saleItems(), ...(selectedCustomer ? { customerId: selectedCustomer.id } : {}) });
      if (version === quoteVersion.current) setQuotedTotal(result.total);
    } catch (error) {
      if (version === quoteVersion.current) setPaymentError(error instanceof Error ? error.message : 'No se pudo calcular el total de la venta.');
    } finally {
      if (version === quoteVersion.current) setQuoting(false);
    }
  };

  const handleSelectCustomer = (customer: Customer) => {
    setSelectedCustomer(customer);
    setCustomerError(null);
    setIsCustomerModalOpen(false);
    setCustomerSearch('');
    setCustomerTab('search');
    setNewCustomerForm({ name: '', email: '', phone: '' });
    // If there was a presale product waiting, add it now
    if (presaleAttemptProduct) {
      const product = presaleAttemptProduct;
      setPresaleAttemptProduct(null);
      addProductToCart(product, undefined, true);
    }
  };

  const handleCreateCustomer = async () => {
    if (!newCustomerForm.name.trim()) return;
    setCustomerError(null);

    try {
      const newCustomer = await createCustomer.mutate({
        name: newCustomerForm.name.trim(),
        email: newCustomerForm.email.trim() || undefined,
        phone: newCustomerForm.phone.trim() || undefined,
      });
      handleSelectCustomer(newCustomer);
      await refetchCustomers();
    } catch (error: any) {
      setCustomerError(error?.message || 'No se pudo crear el cliente.');
    }
  };

  const handlePayment = async (method: PaymentMethod, amountPaid?: number, checkoutTotal?: number) => {
    const methodMap: Record<PaymentMethod, 'CASH' | 'CARD' | 'TRANSFER'> = {
      card: 'CARD', cash: 'CASH', digital: 'TRANSFER',
    };
    setPaymentError(null);
    setPaymentFlowState('sending');

    try {
      const result = await createSale.mutate({
        items: saleItems(),
        paymentMethod: methodMap[method],
        amountPaid,
        ...(quotedTotal !== null ? {
          expectedTotal: quotedTotal,
          ...(checkoutTotal !== undefined && checkoutTotal !== quotedTotal ? { checkoutTotal } : {}),
        } : {}),
        saleType,
        printOnPos,
        ...(selectedCustomer && {
          customerName: selectedCustomer.name,
          customerEmail: selectedCustomer.email,
          customerPhone: selectedCustomer.phone,
          customerId: selectedCustomer.id,
        }),
      });

      if (method === 'card') {
        if (!result.paymentId) {
          throw new Error('Getnet no devolvio datos de operacion para el pago con tarjeta.');
        }

        setGetnetPending({
          orderNumber: result.orderNumber,
          paymentId: result.paymentId,
          operationId: result.getnetOperationId,
          isChecking: false,
        });
        setPaymentFlowState('pending');
        return;
      }

      setSaleResult({ orderNumber: result.orderNumber, change: result.change ?? 0, method });
      posCart.clearCart();
      setSelectedCustomer(null);
      setPaymentFlowState('completed');
    } catch (error: any) {
      setPaymentFlowState('idle');
      if (error instanceof ApiError && error.status === 409) setQuotedTotal(null);
      setPaymentError(error?.message || 'Error en el pago. Intenta de nuevo.');
    }
  };

  const checkGetnetPayment = async (silent = false) => {
    if (!getnetPending) return;

    if (!silent) {
      setPaymentError(null);
    }
    setGetnetPending((prev) => (prev ? { ...prev, isChecking: true } : prev));

    try {
      const status = await posAPI.getGetnetStatus(getnetPending.paymentId);

      if (status.status === 'APPROVED') {
        setSaleResult({ orderNumber: getnetPending.orderNumber, change: 0, method: 'card' });
        posCart.clearCart();
        setSelectedCustomer(null);
        setGetnetPending(null);
        setPaymentFlowState('completed');
        return;
      }

      if (status.status === 'DECLINED' || status.status === 'CANCELLED') {
        setPaymentError('Pago rechazado en Getnet. Puedes reintentar o cambiar método de pago.');
        setGetnetPending(null);
        setPaymentFlowState('idle');
        return;
      }

      if (!silent) {
        setPaymentError('El pago aun esta pendiente en Getnet. Vuelve a verificar en unos segundos.');
      }
    } catch (error: any) {
      setPaymentError(error?.message || 'No se pudo verificar el estado del pago en la terminal Getnet.');
    } finally {
      setGetnetPending((prev) => (prev ? { ...prev, isChecking: false } : prev));
    }
  };

  useEffect(() => {
    if (!isPaymentModalOpen || !getnetPending || getnetPending.isChecking) {
      return;
    }

    const timer = window.setTimeout(() => {
      checkGetnetPayment(true);
    }, 3000);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isPaymentModalOpen, getnetPending]);

  const handleClosePaymentModal = () => {
    quoteVersion.current += 1;
    setQuotedTotal(null);
    setQuoting(false);
    setIsPaymentModalOpen(false);
    setSaleResult(null);
    setPaymentError(null);
    setPaymentFlowState('idle');
    setGetnetPending(null);
  };

  const total = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const listTotal = cartItems.reduce((sum, item) => sum + item.listPrice * item.quantity, 0);
  const negotiationItem = cartItems.find((item) => item.id === posCart.negotiationItemId) || cartItems[0];

  const finishNegotiatedSale = async () => {
    if (posCart.payments.card > 0) {
      setPaymentError('El pago con tarjeta en una venta mixta requiere la integración C2C, que aún está pendiente.');
      return;
    }
    const tradeInTotal = posCart.tradeIns.reduce((sum, item) => sum + item.value, 0);
    const paymentTotal = posCart.payments.cash + posCart.payments.transfer;
    if (Math.round(total - tradeInTotal - paymentTotal) !== 0) {
      setPaymentError('El saldo debe quedar exactamente en $0 antes de confirmar.');
      return;
    }
    setPaymentError(null);
    setPaymentFlowState('sending');
    try {
      const result = await createConventionSale.mutate({
        items: cartItems.map((item) => ({
          productId: item.productId,
          ...(item.variantId ? { variantId: item.variantId } : {}),
          quantity: item.quantity,
          ...(item.finalPrice !== undefined ? { finalPrice: item.finalPrice, reason: item.reason ?? null } : {}),
          ...(item.variantLabel ? { variantName: item.variantLabel } : {}),
        })),
        payments: [
          ...(posCart.payments.cash > 0 ? [{ method: 'CASH' as const, amount: posCart.payments.cash }] : []),
          ...(posCart.payments.transfer > 0 ? [{ method: 'TRANSFER' as const, amount: posCart.payments.transfer }] : []),
        ],
        tradeIns: posCart.tradeIns,
        ...(selectedCustomer && {
          customerName: selectedCustomer.name,
          customerEmail: selectedCustomer.email,
          customerPhone: selectedCustomer.phone,
          customerId: selectedCustomer.id,
        }),
      });
      posCart.clearCart();
      setSelectedCustomer(null);
      setSaleResult({ orderNumber: result.orderNumber, change: 0, convention: true });
      setPaymentFlowState('completed');
      navigate('/pos');
      setIsPaymentModalOpen(true);
    } catch (error: any) {
      setPaymentFlowState('idle');
      setPaymentError(error?.message || 'No se pudo registrar la venta de convención.');
    }
  };

  const movePersonalTradeInsToInventory = (): boolean => {
    const invalid = posCart.tradeIns.some((item) =>
      item.destination === 'personal' &&
      !item.kind.startsWith('Carta TCG') && !item.kind.startsWith('Producto') &&
      (!item.resalePrice || item.resalePrice <= 0),
    );
    if (invalid) {
      setPaymentError('Agrega precio de venta a los artículos personales antes de pasarlos al inventario.');
      return false;
    }
    posCart.setTradeIns(posCart.tradeIns.map((item) => item.destination === 'personal' ? { ...item, destination: 'inventory' } : item));
    setPaymentError(null);
    return true;
  };

  if (pathname.endsWith('/negociar')) {
    if (!negotiationItem) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-6 text-center">
          <p className="text-muted-foreground">Agrega un artículo para comenzar a negociar.</p>
          <Button type="button" variant="outline" onClick={() => navigate('/pos')}>Volver al POS</Button>
        </div>
      );
    }

    const tradeInTotal = posCart.tradeIns.reduce((sum, item) => sum + item.value, 0);
    const negotiationPanel = (
      <NegotiatePricePanel
        item={negotiationItem}
        presentation="embedded"
        onRefreshMarketPrice={async () => {
          if (!negotiationItem.variantId) throw new Error('Esta línea no tiene una variante TCG vinculada.');
          const result = await pricesAPI.sync(negotiationItem.variantId);
          posCart.updatePOSItem(negotiationItem.id, {
            marketPrice: result.marketPrice ?? null,
            marketPriceClp: result.marketPriceClp ?? null,
            marketCurrency: result.marketCurrency ?? null,
            marketUpdatedAt: result.marketUpdatedAt ?? null,
          });
          return {
            marketPrice: result.marketPrice ?? null,
            marketPriceClp: result.marketPriceClp ?? null,
            marketCurrency: result.marketCurrency ?? null,
            marketUpdatedAt: result.marketUpdatedAt ?? null,
          };
        }}
        onApply={(price, reason) => {
          posCart.updatePOSItem(negotiationItem.id, { price, finalPrice: price, reason });
        }}
        onClose={() => navigate('/pos')}
        onPrevious={() => {
          const index = cartItems.findIndex((item) => item.id === negotiationItem.id);
          if (index > 0) posCart.setNegotiationItemId(cartItems[index - 1].id);
        }}
        onNext={() => {
          const index = cartItems.findIndex((item) => item.id === negotiationItem.id);
          if (index >= 0 && index < cartItems.length - 1) posCart.setNegotiationItemId(cartItems[index + 1].id);
        }}
      />
    );
    const negotiationCart = (
      <div className="min-h-[320px] lg:h-[calc(100vh-2.5rem)] lg:min-h-0">
        <POSCart
          items={cartItems}
          onUpdateQuantity={handleUpdateQuantity}
          onRemove={handleRemove}
          onCheckout={() => document.getElementById('convention-settlement')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          onNegotiate={handleNegotiate}
          onClear={posCart.clearCart}
          showCheckoutActions={false}
        />
      </div>
    );
    const balancePanel = (
      <div id="convention-settlement" className="scroll-mt-4 space-y-3">
        <TradeInList
          items={posCart.tradeIns}
          onAdd={() => setIsTradeInAppraisalOpen(true)}
          onChange={(id, updates) => posCart.setTradeIns(posCart.tradeIns.map((item) => item.id === id ? { ...item, ...updates } : item))}
          onRemove={(id) => posCart.setTradeIns(posCart.tradeIns.filter((item) => item.id !== id))}
          onMovePersonalToInventory={movePersonalTradeInsToInventory}
        />
        <SaleBalance
          listTotal={listTotal}
          total={total}
          tradeInTotal={tradeInTotal}
          tradeInCount={posCart.tradeIns.length}
          payments={posCart.payments}
          onPaymentsChange={posCart.setPayments}
          onCompleteCash={() => {
            const paid = posCart.payments.cash + posCart.payments.card + posCart.payments.transfer;
            posCart.setPayments({ ...posCart.payments, cash: posCart.payments.cash + Math.max(0, total - tradeInTotal - paid) });
          }}
          onConfirm={finishNegotiatedSale}
          isSubmitting={paymentFlowState === 'sending'}
          isCardPaymentEnabled={false}
        />
        {paymentError && <p role="alert" className="rounded border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{paymentError}</p>}
        <TradeInAppraisal
          isOpen={isTradeInAppraisalOpen}
          onClose={() => setIsTradeInAppraisalOpen(false)}
          onAdd={(item) => posCart.setTradeIns([...posCart.tradeIns, item])}
          items={posCart.tradeIns}
          saleTotal={total}
          onRemove={(id) => posCart.setTradeIns(posCart.tradeIns.filter((item) => item.id !== id))}
          onMovePersonalToInventory={movePersonalTradeInsToInventory}
        />
      </div>
    );

    return (
      <div className="min-h-screen bg-background p-3 pb-6 sm:p-5">
        <div className="mx-auto grid max-w-[1800px] gap-4 md:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(300px,0.8fr)_minmax(320px,1fr)]">
          {negotiationPanel}
          {negotiationCart}
          <div className="md:col-span-2 lg:col-span-1">{balancePanel}</div>
        </div>
      </div>
    );
  }

  if (pathname.endsWith('/convencion')) return null;

  return (
    <div className="h-screen bg-background flex flex-col">
      {/* Header */}
      <div className="bg-card border-b border-border px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="HobbyZamora" className="w-10 h-10 rounded-lg object-contain" />
            <div>
              <h1 className="text-xl text-foreground">HobbyZamora POS</h1>
              <p className="text-sm text-muted-foreground">Punto de Venta</p>
            </div>
          </div>
          <Button variant="outline" onClick={() => window.location.href = '/admin'}>
            Volver al Admin
          </Button>
        </div>

        {/* Customer association bar */}
        <div className="mt-3 flex items-center gap-2">
          {selectedCustomer ? (
            <div className="flex items-center gap-2 bg-primary/10 text-primary px-3 py-1.5 rounded-lg text-sm">
              <UserPlus className="w-4 h-4" />
              <span>{selectedCustomer.name}</span>
              <button
                onClick={() => { setSelectedCustomer(null); }}
                className="ml-1 hover:text-destructive transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => { setPresaleAttemptProduct(null); setIsCustomerModalOpen(true); }}
              className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors px-3 py-1.5 rounded-lg border border-dashed border-border hover:border-primary"
            >
              <UserPlus className="w-4 h-4" />
              Asociar Cliente
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="min-h-0 flex-1 overflow-y-auto lg:overflow-hidden">
        <div className="grid min-h-full grid-cols-1 gap-6 p-6 lg:h-full lg:min-h-0 lg:grid-cols-3 lg:grid-rows-[minmax(0,1fr)]">
          {/* Products Section */}
          <div className="flex h-[min(60vh,40rem)] min-h-0 flex-col gap-4 lg:col-span-2 lg:h-full">
            {/* Search & Controls */}
            <Card>
              <CardContent className="flex gap-3">
                <div className="flex-1 relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    placeholder="Buscar o escanear producto..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleScanLookup();
                      }
                    }}
                    className="w-full pl-10 pr-4 py-3 rounded-lg border border-border bg-input-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 text-lg"
                    autoFocus
                  />
                </div>
                <Button variant="outline" size="lg" onClick={handleScanLookup} disabled={isScanning}>
                  {isScanning ? <Loader2 className="w-5 h-5 animate-spin" /> : <Barcode className="w-5 h-5" />}
                  {isScanning ? 'Buscando...' : 'Escanear'}
                </Button>
              </CardContent>
            </Card>

            {scanMessage && (
              <div className="rounded-xl border border-primary/20 bg-primary/10 px-4 py-3 text-sm text-foreground">
                {scanMessage}
              </div>
            )}

            {/* Products Grid */}
            <div className="flex-1 overflow-auto">
              {productsError ? (
                <div role="alert" className="m-4 rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
                  No se pudieron cargar los productos del POS: {productsError}
                </div>
              ) : isLoading ? (
                <div className="flex items-center justify-center h-64">
                  <Loader2 className="w-8 h-8 animate-spin text-primary" />
                </div>
              ) : (
                <POSProductGrid
                  products={products || []}
                  onSelect={(product, matchedVariantId) => handleAddToCart(product as unknown as Product, matchedVariantId)}
                />
              )}
            </div>
          </div>

          {/* Cart Section */}
          <div className="h-[min(70vh,40rem)] min-h-[20rem] lg:h-full lg:min-h-0">
            <POSCart
              items={cartItems}
              onUpdateQuantity={handleUpdateQuantity}
              onUpdatePrice={handleUpdatePrice}
              onRemove={handleRemove}
              onCheckout={handleCheckout}
              onNegotiate={handleNegotiate}
              checkoutLabel={posCart.isConventionSale ? 'Terminar orden' : 'Cobrar'}
              onClear={posCart.clearCart}
            />
          </div>
        </div>
      </div>

      {/* Payment Modal */}
      <Modal
        isOpen={Boolean(variantSelectionProduct)}
        onClose={() => setVariantSelectionProduct(null)}
        title="Seleccionar variante TCG"
        size="md"
      >
        {variantSelectionProduct && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{variantSelectionProduct.name}</p>
            <button
              type="button"
              disabled={variantSelectionProduct.stock <= 0}
              onClick={() => {
                addProductToCart(variantSelectionProduct);
                setVariantSelectionProduct(null);
              }}
              className="flex w-full items-center gap-3 rounded-lg border border-border p-3 text-left hover:border-primary disabled:opacity-50"
            >
              <img src={variantSelectionProduct.images[0]} alt="Base" className="h-14 w-14 rounded object-cover" />
              <span className="min-w-0 flex-1"><span className="block font-medium text-foreground">Base · Sin calidad</span><span className="text-xs text-muted-foreground">SKU {variantSelectionProduct.sku} · Stock {variantSelectionProduct.stock}</span></span>
              <span className="font-semibold text-primary">${variantSelectionProduct.price.toLocaleString('es-CL')}</span>
            </button>
            {(variantSelectionProduct.variants || []).filter((variant) => variant.qualityCode).map((variant) => {
              const label = variant.options?.[0] || variant.qualityCode || 'Calidad';
              return (
                <button
                  key={variant.id}
                  type="button"
                  disabled={variant.stock <= 0}
                  onClick={() => {
                    addProductToCart(variantSelectionProduct, variant);
                    setVariantSelectionProduct(null);
                  }}
                  className="flex w-full items-center gap-3 rounded-lg border border-border p-3 text-left hover:border-primary disabled:opacity-50"
                >
                  <img src={variant.imageUrl || variantSelectionProduct.images[0]} alt={label} className="h-14 w-14 rounded object-cover" />
                  <span className="min-w-0 flex-1"><span className="block font-medium text-foreground">{label}</span><span className="text-xs text-muted-foreground">SKU {variant.sku} · Stock {variant.stock}</span></span>
                  <span className="font-semibold text-primary">${Number(variant.price ?? variantSelectionProduct.price).toLocaleString('es-CL')}</span>
                </button>
              );
            })}
            <Button type="button" variant="ghost" fullWidth onClick={() => setVariantSelectionProduct(null)}>Cancelar</Button>
          </div>
        )}
      </Modal>

      {/* Payment Modal */}
      <Modal
        isOpen={isPaymentModalOpen}
        onClose={handleClosePaymentModal}
        title={saleResult ? 'Venta Completada' : paymentFlowState === 'sending' ? 'Enviando pago a la terminal' : getnetPending ? 'Pago con Getnet' : 'Método de Pago'}
        size="md"
      >
        {saleResult ? (
          <div className="text-center py-4 space-y-4">
            <CheckCircle2 className="w-16 h-16 text-green-500 mx-auto" />
            <div>
              <h3 className="text-xl text-foreground mb-1">{saleResult.convention ? '¡Venta registrada!' : '¡Pago exitoso!'}</h3>
              <p className="text-sm text-muted-foreground">Orden #{saleResult.orderNumber}</p>
              {saleResult.convention && <p className="text-sm text-muted-foreground">El precio de inventario no cambia.</p>}
            </div>
            {saleResult.method === 'cash' && saleResult.change > 0 && (
              <div className="bg-green-500/10 border border-green-500/20 rounded-xl p-4">
                <p className="text-sm text-muted-foreground">Vuelto al cliente</p>
                <p className="text-4xl text-green-500">${saleResult.change.toLocaleString('es-CL')}</p>
              </div>
            )}
            <Button fullWidth onClick={handleClosePaymentModal}>Nueva Venta</Button>
          </div>
        ) : paymentFlowState === 'sending' ? (
          <div className="text-center py-6 space-y-4">
            <div className="flex justify-center">
              <Loader2 className="w-10 h-10 animate-spin text-primary" />
            </div>
            <div>
              <h3 className="text-lg text-foreground">Enviando la compra a la terminal</h3>
              <p className="text-sm text-muted-foreground mt-2">
                El pago ya se está enviando a Getnet. Espera unos segundos mientras se confirma el estado.
              </p>
            </div>
          </div>
        ) : getnetPending ? (
          <div className="space-y-4">
            {paymentError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-500 text-sm">
                {paymentError}
              </div>
            )}

            <div className="rounded-xl border border-border p-4 bg-secondary/40">
              <p className="text-sm text-muted-foreground">Orden</p>
              <p className="text-base text-foreground">#{getnetPending.orderNumber}</p>
              {getnetPending.operationId && (
                <>
                  <p className="text-sm text-muted-foreground mt-2">Operacion terminal</p>
                  <p className="text-base text-foreground">{getnetPending.operationId}</p>
                </>
              )}
              <p className="text-sm text-muted-foreground mt-2">
                Cobro enviado a la terminal de Getnet. Completa el pago en el POS y luego verifica estado.
              </p>
            </div>

            <div className="space-y-2">
              <Button
                variant="outline"
                fullWidth
                onClick={() => checkGetnetPayment()}
                disabled={getnetPending.isChecking}
              >
                {getnetPending.isChecking ? 'Verificando...' : 'Verificar Estado de Pago'}
              </Button>
              <Button variant="ghost" fullWidth onClick={handleClosePaymentModal}>
                Cerrar
              </Button>
            </div>
          </div>
        ) : (
          <>
            {paymentError && (
              <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-500 text-sm">
                {paymentError}
              </div>
            )}
            <div className="mb-4 grid grid-cols-1 gap-3 rounded-lg border border-border bg-secondary/40 p-3 sm:grid-cols-2">
              <label className="text-sm text-muted-foreground">
                Tipo de venta
                <select
                  value={saleType}
                  onChange={(event) => setSaleType(Number(event.target.value))}
                  className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-2 text-foreground"
                >
                  <option value={1}>1 - Compra afecta</option>
                  <option value={2}>2 - Factura afecta</option>
                  <option value={3}>3 - Compra exenta</option>
                  <option value={4}>4 - Factura exenta</option>
                  <option value={5}>5 - Recaudación afecta</option>
                  <option value={6}>6 - Recaudación exenta</option>
                </select>
              </label>
              <label className="flex items-center gap-2 self-end rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={printOnPos}
                  onChange={(event) => setPrintOnPos(event.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                Imprimir voucher en POS
              </label>
            </div>
            {quoting ? (
              <p role="status" className="text-sm text-muted-foreground">Calculando total de la venta...</p>
            ) : quotedTotal !== null ? (
              <>
                {quotedTotal !== total && <p className="mb-3 text-sm text-muted-foreground">El total considera los precios vigentes y los precios reservados de preventa.</p>}
                <PaymentSelector total={quotedTotal} onSelectPayment={handlePayment} onCancel={handleClosePaymentModal} />
              </>
            ) : (
              <Button type="button" variant="outline" onClick={() => void quoteCheckout()}>Reintentar cálculo</Button>
            )}
          </>
        )}
      </Modal>

      {/* Customer Selection Modal */}
      <Modal
        isOpen={isCustomerModalOpen}
        onClose={() => { setIsCustomerModalOpen(false); setPresaleAttemptProduct(null); setCustomerSearch(''); setCustomerTab('search'); setNewCustomerForm({ name: '', email: '', phone: '' }); }}
        title="Asociar Cliente"
        size="md"
      >
        <div className="space-y-4">
          {presaleAttemptProduct && (
            <div className="flex items-center gap-2 bg-accent/10 border border-accent/20 text-accent px-3 py-2 rounded-lg text-sm">
              <Search className="w-4 h-4 shrink-0" />
              Los productos en preventa requieren un cliente registrado.
            </div>
          )}

          {/* Tabs */}
          <div className="flex gap-1 bg-secondary rounded-lg p-1">
            <button
              onClick={() => setCustomerTab('search')}
              className={`flex-1 py-2 px-3 rounded-md text-sm transition-colors ${
                customerTab === 'search'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Buscar Cliente
            </button>
            <button
              onClick={() => setCustomerTab('create')}
              className={`flex-1 py-2 px-3 rounded-md text-sm transition-colors ${
                customerTab === 'create'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Nuevo Cliente
            </button>
          </div>

          {customerTab === 'search' ? (
            <>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Buscar por nombre, email o teléfono..."
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-border bg-input-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 text-sm"
                  autoFocus
                />
              </div>
              <div className="space-y-1 max-h-64 overflow-auto">
                {customersLoading ? (
                  <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
                ) : (customers || []).length === 0 ? (
                  <div className="text-center py-8">
                    <p className="text-sm text-muted-foreground">No se encontraron clientes</p>
                    <button
                      onClick={() => setCustomerTab('create')}
                      className="text-sm text-primary hover:underline mt-2"
                    >
                      Crear nuevo cliente
                    </button>
                  </div>
                ) : (
                  (customers || []).map((customer) => (
                    <button
                      key={customer.id}
                      onClick={() => handleSelectCustomer(customer)}
                      className="w-full flex items-center justify-between p-3 rounded-lg border border-transparent hover:bg-secondary hover:border-border transition-all text-left"
                    >
                      <div>
                        <p className="text-sm text-foreground">{customer.name}</p>
                        <p className="text-xs text-muted-foreground">{customer.email} · {customer.phone}</p>
                      </div>
                      <span className="text-xs text-muted-foreground tabular-nums">{customer.totalOrders} pedidos</span>
                    </button>
                  ))
                )}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-sm text-muted-foreground mb-1">Nombre *</label>
                <input
                  type="text"
                  placeholder="Nombre completo"
                  value={newCustomerForm.name}
                  onChange={(e) => setNewCustomerForm({ ...newCustomerForm, name: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-lg border border-border bg-input-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 text-sm"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-sm text-muted-foreground mb-1">Email</label>
                <input
                  type="email"
                  placeholder="correo@ejemplo.com"
                  value={newCustomerForm.email}
                  onChange={(e) => setNewCustomerForm({ ...newCustomerForm, email: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-lg border border-border bg-input-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm text-muted-foreground mb-1">Teléfono</label>
                <input
                  type="tel"
                  placeholder="+56 9 1234 5678"
                  value={newCustomerForm.phone}
                  onChange={(e) => setNewCustomerForm({ ...newCustomerForm, phone: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-lg border border-border bg-input-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 text-sm"
                />
              </div>
              <Button
                fullWidth
                onClick={handleCreateCustomer}
                disabled={!newCustomerForm.name.trim() || createCustomer.isLoading}
              >
                {createCustomer.isLoading ? 'Guardando...' : 'Crear y Asociar Cliente'}
              </Button>
              {customerError && <p className="text-sm text-destructive">{customerError}</p>}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
