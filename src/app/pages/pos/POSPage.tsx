import { useEffect, useRef, useState } from 'react';
import { Search, Barcode, Loader2, UserPlus, X, CheckCircle2 } from 'lucide-react';
import { Card, CardContent } from '../../components/design-system/Card';
import { Button } from '../../components/design-system/Button';
import { POSCart } from '../../components/pos/POSCart';
import { POSProductGrid } from '../../components/pos/POSProductGrid';
import { PaymentSelector, PaymentMethod } from '../../components/pos/PaymentSelector';
import { Modal } from '../../components/design-system/Modal';
import { usePOSProducts, useCustomers, useMutation } from '../../hooks/useData';
import { customersAPI, posAPI, Customer } from '../../lib/api';
import { getDiscountedPrice, getProductDiscountPercent } from '../../lib/productPricing';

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
  isPresale?: boolean;
}

export default function POSPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [cartItems, setCartItems] = useState<Array<{
    id: string;
    name: string;
    price: number;
    originalPrice: number;
    discountPercent: number;
    quantity: number;
  }>>([]);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [presaleAttemptProduct, setPresaleAttemptProduct] = useState<Product | null>(null);
  const [customerTab, setCustomerTab] = useState<'search' | 'create'>('search');
  const [newCustomerForm, setNewCustomerForm] = useState({ name: '', email: '', phone: '' });
  const [customerError, setCustomerError] = useState<string | null>(null);
  const [saleResult, setSaleResult] = useState<{ orderNumber: string; change: number; method: PaymentMethod } | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [paymentFlowState, setPaymentFlowState] = useState<'idle' | 'sending' | 'pending' | 'completed'>('idle');
  const [saleType, setSaleType] = useState(1);
  const [printOnPos, setPrintOnPos] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [getnetPending, setGetnetPending] = useState<{
    orderNumber: string;
    paymentId: string;
    operationId?: string;
    isChecking: boolean;
  } | null>(null);

  const { data: products, isLoading } = usePOSProducts(searchQuery || undefined);
  const { data: customers, isLoading: customersLoading, refetch: refetchCustomers } = useCustomers(
    { search: customerSearch || undefined },
    { enabled: isCustomerModalOpen }
  );
  const createSale = useMutation(posAPI.createSale);
  const createCustomer = useMutation(customersAPI.create);

  useEffect(() => {
    if (scanMessage) {
      setScanMessage(null);
    }
  }, [searchQuery]);

  const handleAddToCart = (product: Product) => {
    // Presale validation: require customer
    if (product.isPresale && !selectedCustomer) {
      setPresaleAttemptProduct(product);
      setIsCustomerModalOpen(true);
      return;
    }

    const discountPercent = getProductDiscountPercent(product);
    const price = getDiscountedPrice(product.price, discountPercent);
    const existingItem = cartItems.find((item) => item.id === product.id);
    if (existingItem) {
      setCartItems(
        cartItems.map((item) =>
          item.id === product.id
            ? { ...item, price, originalPrice: product.price, discountPercent, quantity: item.quantity + 1 }
            : item
        )
      );
    } else {
      setCartItems([
        ...cartItems,
        { id: product.id, name: product.name, price, originalPrice: product.price, discountPercent, quantity: 1 },
      ]);
    }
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
        handleAddToCart(matches[0] as Product);
        setScanMessage(`Producto agregado: ${matches[0].name}`);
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
    setCartItems(
      cartItems.map((item) => (item.id === id ? { ...item, quantity } : item))
    );
  };

  const handleRemove = (id: string) => {
    setCartItems(cartItems.filter((item) => item.id !== id));
  };

  const handleCheckout = () => {
    setIsPaymentModalOpen(true);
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
      const discountPercent = getProductDiscountPercent(product);
      const price = getDiscountedPrice(product.price, discountPercent);
      const existingItem = cartItems.find((item) => item.id === product.id);
      if (existingItem) {
        setCartItems(
          cartItems.map((item) =>
            item.id === product.id
              ? { ...item, price, originalPrice: product.price, discountPercent, quantity: item.quantity + 1 }
              : item
          )
        );
      } else {
        setCartItems([
          ...cartItems,
          { id: product.id, name: product.name, price, originalPrice: product.price, discountPercent, quantity: 1 },
        ]);
      }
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

  const handlePayment = async (method: PaymentMethod, amountPaid?: number) => {
    const methodMap: Record<PaymentMethod, 'CASH' | 'CARD' | 'TRANSFER'> = {
      card: 'CARD', cash: 'CASH', digital: 'TRANSFER',
    };
    setPaymentError(null);
    setPaymentFlowState('sending');

    try {
      const result = await createSale.mutate({
        items: cartItems.map(item => ({ productId: item.id, quantity: item.quantity, price: item.price })),
        paymentMethod: methodMap[method],
        amountPaid,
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
      setCartItems([]);
      setSelectedCustomer(null);
      setPaymentFlowState('completed');
    } catch (error: any) {
      setPaymentFlowState('idle');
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
        setCartItems([]);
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
    setIsPaymentModalOpen(false);
    setSaleResult(null);
    setPaymentError(null);
    setPaymentFlowState('idle');
    setGetnetPending(null);
  };

  const total = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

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
      <div className="flex-1 overflow-hidden">
        <div className="h-full grid grid-cols-1 lg:grid-cols-3 gap-6 p-6">
          {/* Products Section */}
          <div className="lg:col-span-2 flex flex-col gap-4 min-h-0">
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
              {isLoading ? (
                <div className="flex items-center justify-center h-64">
                  <Loader2 className="w-8 h-8 animate-spin text-primary" />
                </div>
              ) : (
                <POSProductGrid
                  products={products || []}
                  onSelect={handleAddToCart}
                />
              )}
            </div>
          </div>

          {/* Cart Section */}
          <div>
            <POSCart
              items={cartItems}
              onUpdateQuantity={handleUpdateQuantity}
              onRemove={handleRemove}
              onCheckout={handleCheckout}
              onClear={() => setCartItems([])}
            />
          </div>
        </div>
      </div>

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
              <h3 className="text-xl text-foreground mb-1">¡Pago exitoso!</h3>
              <p className="text-sm text-muted-foreground">Orden #{saleResult.orderNumber}</p>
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
            <PaymentSelector
              total={total}
              onSelectPayment={handlePayment}
              onCancel={handleClosePaymentModal}
            />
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
