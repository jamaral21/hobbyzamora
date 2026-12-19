import { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router';
import { ShoppingCart, Heart, Share2, AlertCircle, Clock, Loader2, Bookmark, CreditCard } from 'lucide-react';
import { StoreLayout } from '../../components/layout/StoreLayout';
import { Button } from '../../components/design-system/Button';
import { Badge } from '../../components/design-system/Badge';
import { Card } from '../../components/design-system/Card';
import { VariantSelector } from '../../components/store/VariantSelector';
import { productsAPI, wishlistAPI, presaleAPI, type PresaleReservation } from '../../lib/api';
import { useCartStore } from '../../lib/store';
import { useAuth } from '../../contexts/AuthContext';
import { AuthModal } from '../../components/auth/AuthModal';
import { formatChileDate } from '../../lib/chileDate';
import { ProductImage } from '../../components/store/ProductImage';
import { getDiscountedPrice, getProductBasePrice, getProductDiscountPercent } from '../../lib/productPricing';

function getPresaleExpiryLabel(presaleEndDate?: string | null) {
  if (!presaleEndDate) return null;

  const diff = new Date(presaleEndDate).getTime() - Date.now();
  if (diff <= 0) return 'Expirado';

  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const minutes = Math.max(1, Math.floor((diff % 3600000) / 60000));

  if (days > 0) return `Expira en ${days}d ${hours}h`;
  if (hours > 0) return `Expira en ${hours}h ${minutes}m`;
  return `Expira en ${minutes}m`;
}

export default function ProductDetailPage() {
  const { id } = useParams();
  const [product, setProduct] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [quantity, setQuantity] = useState(1);
  const [selectedImage, setSelectedImage] = useState(0);
  const [selectedVariant, setSelectedVariant] = useState<{ id: string; option: string } | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [wishlistLoading, setWishlistLoading] = useState(false);
  const [shareStatus, setShareStatus] = useState<'idle' | 'shared' | 'copied' | 'error'>('idle');
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showReserveDialog, setShowReserveDialog] = useState(false);
  const [reserveLoading, setReserveLoading] = useState(false);
  const [reserveError, setReserveError] = useState('');
  const reserveInFlight = useRef(false);
  const [myReservation, setMyReservation] = useState<PresaleReservation | null>(null);
  const [myProductReservations, setMyProductReservations] = useState<PresaleReservation[]>([]);
  const [variantPaymentType, setVariantPaymentType] = useState<'CASH' | 'CARD'>('CASH');
  const [variantQty, setVariantQty] = useState<Record<'SEALED' | 'OPENED', number>>({ SEALED: 1, OPENED: 0 });
  const { addItem } = useCartStore();
  const { isAuthenticated, user } = useAuth();

  useEffect(() => {
    async function loadProduct() {
      if (!id) return;
      setSelectedVariant(null);
      setSelectedImage(0);
      try {
        const data = await productsAPI.getById(id);
        setProduct(data);
      } catch (error) {
        console.error('Failed to load product:', error);
      } finally {
        setIsLoading(false);
      }
    }
    loadProduct();
  }, [id]);

  useEffect(() => {
    if (!id || !isAuthenticated || !user?.id) {
      setIsFavorite(false);
      return;
    }
    wishlistAPI.check(id)
      .then(({ isFavorite }) => setIsFavorite(isFavorite))
      .catch(() => setIsFavorite(false));
  }, [id, isAuthenticated, user?.id]);

  useEffect(() => {
    if (!id || !isAuthenticated || !user?.id) {
      setMyReservation(null);
      setMyProductReservations([]);
      return;
    }
    presaleAPI.getMyReservations()
      .then(({ reservations }) => {
        const mine = reservations.filter(r => r.product.id === id);
        const existing = mine[0] ?? null;
        setMyReservation(existing);
        setMyProductReservations(mine);
        if (existing?.status === 'PENDING') setQuantity(existing.quantity);
        const active = mine.filter(r => r.variant && ['PENDING', 'NOTIFIED', 'PAID'].includes(r.status));
        if (active.length > 0) {
          setVariantPaymentType(active[0].variant!.paymentType);
          const pending = active.filter(r => r.status === 'PENDING');
          if (pending.length > 0) {
            setVariantQty({
              SEALED: pending.find(r => r.variant!.condition === 'SEALED')?.quantity ?? 0,
              OPENED: pending.find(r => r.variant!.condition === 'OPENED')?.quantity ?? 0,
            });
          }
        }
      })
      .catch(() => { setMyReservation(null); setMyProductReservations([]); });
  }, [id, isAuthenticated, user?.id]);

  const handleReserve = async () => {
    if (!id || reserveInFlight.current) return;
    reserveInFlight.current = true;
    setReserveLoading(true);
    setReserveError('');
    try {
      const items = hasPresaleVariants
        ? (['SEALED', 'OPENED'] as const)
            .filter((condition) => variantQty[condition] > 0)
            .map((condition) => ({
              variantId: findPresaleVariant(condition)?.id as string,
              quantity: variantQty[condition],
            }))
        : undefined;
      const { reservation, reservations } = await presaleAPI.reserve(id, quantity, items);
      setMyReservation(reservation);
      setMyProductReservations((prev) => [
        ...reservations,
        ...prev.filter((p) => !reservations.some((r) => r.id === p.id)),
      ]);
      requestAnimationFrame(() => {
        setShowReserveDialog(false);
      });
    } catch (error: any) {
      setReserveError(error?.message ?? 'No se pudo completar la reserva. Intenta de nuevo.');
    } finally {
      reserveInFlight.current = false;
      setReserveLoading(false);
    }
  };

  const handleToggleFavorite = async () => {
    if (!isAuthenticated) {
      setShowAuthModal(true);
      return;
    }
    if (!id || wishlistLoading) return;
    setWishlistLoading(true);
    try {
      if (isFavorite) {
        await wishlistAPI.remove(id);
        setIsFavorite(false);
      } else {
        await wishlistAPI.add(id);
        setIsFavorite(true);
      }
    } catch (error) {
      console.error('Wishlist toggle error:', error);
    } finally {
      setWishlistLoading(false);
    }
  };

  const handleShareProduct = async () => {
    if (!id || !product) return;

    const shareUrl = `${window.location.origin}/store/product/${id}`;
    const shareData = {
      title: `${product.name} | HobbyZamora`,
      text: `Mira este producto: ${product.name}`,
      url: shareUrl,
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
        setShareStatus('shared');
      } else {
        await navigator.clipboard.writeText(shareUrl);
        setShareStatus('copied');
      }
    } catch (error: any) {
      if (error?.name === 'AbortError') {
        return;
      }

      try {
        await navigator.clipboard.writeText(shareUrl);
        setShareStatus('copied');
      } catch {
        setShareStatus('error');
      }
    }

    window.setTimeout(() => setShareStatus('idle'), 2200);
  };

  if (isLoading) {
    return (
      <StoreLayout>
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </StoreLayout>
    );
  }

  if (!product) {
    return (
      <StoreLayout>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 text-center">
          <h1 className="text-2xl text-foreground mb-4">Producto no encontrado</h1>
          <Link to="/store/products">
            <Button>Volver a Productos</Button>
          </Link>
        </div>
      </StoreLayout>
    );
  }

  const productImages: string[] = Array.isArray(product.images)
    ? product.images.filter((image: unknown): image is string => typeof image === 'string' && image.trim().length > 0)
    : [];
  const selectedProductImage = productImages[selectedImage] || '';
  const isPresaleClosed = Boolean(
    product?.isPresale && (
      ((product.presaleAvailQty ?? 1) <= 0) ||
      (product.presaleEndDate && new Date(product.presaleEndDate) <= new Date())
    )
  );
  const isPresaleBlocked = Boolean(user?.presaleBanned);
  const presaleExpiryLabel = product?.isPresale ? getPresaleExpiryLabel(product.presaleEndDate ?? null) : null;
  const presaleVariants: any[] = (product.variants ?? []).filter((v: any) => v.condition && v.paymentType);
  const hasPresaleVariants = Boolean(product.isPresale) && presaleVariants.length > 0;
  const genericVariants: any[] = (product.variants ?? []).filter((v: any) => !v.condition);
  const tcgVariants: any[] = genericVariants.filter((variant: any) => Boolean(variant.qualityCode));
  const nonTcgVariants: any[] = genericVariants.filter((variant: any) => !variant.qualityCode);
  const defaultTcgVariant = tcgVariants.length === 1 ? tcgVariants[0] : null;
  const notifiedVariantReservations = myProductReservations.filter((r) => r.status === 'NOTIFIED' && r.variantKey);
  const lockedVariantReservations = myProductReservations.filter(
    (r) => r.variantKey && ['PENDING', 'NOTIFIED', 'PAID'].includes(r.status),
  );
  const lockedPaymentType = lockedVariantReservations[0]?.variant?.paymentType ?? null;
  const committedVariantUnits = lockedVariantReservations
    .filter((r) => r.status !== 'PENDING')
    .reduce((sum, r) => sum + r.quantity, 0);
  const variantUnitsCap = Math.max(0, (product.presaleMaxQty || 99) - committedVariantUnits);
  const selectedVariantUnits = variantQty.SEALED + variantQty.OPENED;
  const findPresaleVariant = (condition: string) =>
    presaleVariants.find((v: any) => v.condition === condition && v.paymentType === (lockedPaymentType ?? variantPaymentType));
  const setConditionQty = (condition: 'SEALED' | 'OPENED', next: number) => {
    const other = condition === 'SEALED' ? 'OPENED' : 'SEALED';
    if (variantUnitsCap <= 1) {
      setVariantQty({ [condition]: Math.min(1, Math.max(0, next)), [other]: 0 } as Record<'SEALED' | 'OPENED', number>);
      return;
    }
    const clamped = Math.max(0, Math.min(next, variantUnitsCap - variantQty[other]));
    setVariantQty({ ...variantQty, [condition]: clamped });
  };
  const effectiveVariantId = selectedVariant?.id ?? defaultTcgVariant?.id;
  const selectedVariantData = effectiveVariantId
    ? product.variants?.find((variant: any) => variant.id === effectiveVariantId)
    : null;
  const selectedVariantOption = selectedVariant?.option ?? selectedVariantData?.options?.[0] ?? selectedVariantData?.qualityCode;
  const maxPresaleQuantity = product.isPresale
    ? Math.max(1, product.presaleMaxQty || Number.MAX_SAFE_INTEGER)
    : tcgVariants.length > 0 ? Number(selectedVariantData?.stock ?? 0) : product.stock;
  const discountPercent = getProductDiscountPercent(product);
  const lowestTcgPrice = tcgVariants.length > 0
    ? Math.min(...tcgVariants.map((variant: any) => Number(variant.price ?? product.price)))
    : null;
  const originalPrice = tcgVariants.length > 0 && !selectedVariantData
    ? Number(lowestTcgPrice ?? product.price)
    : getProductBasePrice(product, effectiveVariantId);
  const displayedPrice = getDiscountedPrice(originalPrice, discountPercent);
  const isLowStock = !product.isPresale && (tcgVariants.length > 0
    ? Boolean(selectedVariantData && Number(selectedVariantData.stock) < 10)
    : product.stock < 10);
  const addCurrentProductToCart = () => addItem(
    product,
    quantity,
    effectiveVariantId,
    selectedVariantData ? `${selectedVariantData.name}: ${selectedVariantOption}` : undefined,
  );
  const canAddCurrentProduct = tcgVariants.length > 0
    ? Boolean(selectedVariantData && Number(selectedVariantData.stock) > 0)
    : product.stock > 0;

  return (
    <StoreLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 text-sm text-muted-foreground mb-8">
          <Link to="/" className="hover:text-primary">Inicio</Link>
          <span>/</span>
          <Link to="/store/products" className="hover:text-primary">Productos</Link>
          <span>/</span>
          <span className="text-foreground">{product.name}</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 mb-12">
          {/* Images */}
          <div>
            <div className="aspect-square bg-secondary rounded-xl overflow-hidden mb-4">
              <ProductImage
                src={selectedProductImage}
                alt={product.name}
                category={product.category}
                variant="detail"
                loading="eager"
                className="w-full h-full object-cover"
              />
            </div>
            {productImages.length > 0 && (
              <div className="grid grid-cols-4 gap-3">
              {productImages.map((image, idx) => (
                <button
                  key={idx}
                  onClick={() => setSelectedImage(idx)}
                  className={`aspect-square rounded-lg overflow-hidden border-2 transition-colors ${
                    selectedImage === idx
                      ? 'border-primary'
                      : 'border-transparent hover:border-border'
                  }`}
                >
                  <ProductImage
                    src={image}
                    alt={`Vista ${idx + 1}`}
                    category={product.category}
                    variant="thumb"
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
              </div>
            )}
          </div>

          {/* Details */}
          <div>
            <div className="flex items-start justify-between mb-4">
              <div className="flex-1">
                {product.isPresale && (
                  <Badge variant="presale" pixel className="mb-2">Preventa</Badge>
                )}
                <h1 className="text-3xl text-foreground mb-2 font-[family-name:var(--font-body)]">
                  {product.name}
                </h1>
                <p className="text-muted-foreground">{product.category}</p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleToggleFavorite}
                  disabled={wishlistLoading}
                  title={isFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos'}
                  className={`p-2 rounded-lg border transition-colors ${
                    isFavorite
                      ? 'border-red-400/50 bg-red-500/10 hover:bg-red-500/20'
                      : 'border-border hover:bg-secondary'
                  }`}
                >
                  <Heart
                    className={`w-5 h-5 transition-colors ${
                      isFavorite ? 'fill-red-500 text-red-500' : 'text-muted-foreground'
                    } ${wishlistLoading ? 'opacity-50' : ''}`}
                  />
                </button>
                <button
                  onClick={handleShareProduct}
                  title="Compartir producto"
                  className="p-2 rounded-lg border border-border hover:bg-secondary transition-colors"
                >
                  <Share2 className="w-5 h-5 text-muted-foreground" />
                </button>
              </div>
            </div>

            {shareStatus !== 'idle' && (
              <p className={`text-xs mb-4 ${shareStatus === 'error' ? 'text-destructive' : 'text-primary'}`}>
                {shareStatus === 'shared' && 'Producto compartido'}
                {shareStatus === 'copied' && 'Enlace copiado al portapapeles'}
                {shareStatus === 'error' && 'No se pudo compartir el producto'}
              </p>
            )}

            <div className="mb-6">
              {tcgVariants.length > 1 && !selectedVariantData && (
                <p className="mb-1 text-xs font-medium uppercase text-muted-foreground">Desde</p>
              )}
              {discountPercent > 0 && (
                <div className="flex items-center gap-3 mb-1">
                  <span className="text-lg text-muted-foreground line-through font-[family-name:var(--font-mono)]">
                    ${originalPrice.toLocaleString('es-CL')}
                  </span>
                  <Badge variant="danger">-{discountPercent}%</Badge>
                </div>
              )}
                <span className={`text-4xl font-bold font-[family-name:var(--font-mono)] ${discountPercent > 0 ? 'text-red-500' : 'text-primary'}`}>
                ${displayedPrice.toLocaleString('es-CL')}
              </span>
            </div>

            {/* Stock Status */}
            {isLowStock && (
              <div className="flex items-center gap-2 p-3 bg-destructive/10 border border-destructive/20 rounded-lg mb-6">
                <AlertCircle className="w-5 h-5 text-destructive" />
                <span className="text-sm text-destructive">
                  Quedan solo {tcgVariants.length > 0 ? selectedVariantData?.stock ?? 0 : product.stock} en stock
                </span>
              </div>
            )}

            {/* Presale Info */}
            {product.isPresale && (
              <Card glow="primary" className="mb-6">
                <div className="flex items-start gap-3">
                  <Clock className="w-5 h-5 text-primary mt-0.5" />
                  <div>
                    <h3 className="text-sm text-foreground mb-1">
                      Información de Preventa
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      Recibirás una notificación cuando esta preventa llegue y esté lista para completar el pago.
                    </p>
                    {product.presaleEndDate && (
                      <p className="text-sm text-muted-foreground">
                        Disponible hasta el {formatChileDate(product.presaleEndDate, { day: 'numeric', month: 'long', year: 'numeric' })}
                      </p>
                    )}
                    {product.presaleEndDate && new Date(product.presaleEndDate) < new Date() && (
                      <p className="text-sm text-destructive mt-1 font-medium">
                        Esta preventa ha expirado
                      </p>
                    )}
                    {presaleExpiryLabel && (
                      <p className={`text-sm font-semibold mt-1 ${presaleExpiryLabel === 'Expirado' ? 'text-red-500' : 'text-amber-500'}`}>
                        {presaleExpiryLabel}
                      </p>
                    )}
                  </div>
                </div>
              </Card>
            )}

            {/* Variants */}
            {hasPresaleVariants && (
              <div className="mb-6 space-y-5">
                <div>
                  <p className="text-sm text-muted-foreground mb-2">Pago</p>
                  <div className="grid grid-cols-2 gap-3">
                    {(['CASH', 'CARD'] as const).map((type) => {
                      const active = (lockedPaymentType ?? variantPaymentType) === type;
                      return (
                        <button
                          key={type}
                          type="button"
                          disabled={Boolean(lockedPaymentType) && lockedPaymentType !== type}
                          onClick={() => setVariantPaymentType(type)}
                          className={`p-3 rounded-lg border-2 text-left transition-all disabled:opacity-40 disabled:cursor-not-allowed ${active ? 'border-primary bg-primary/5' : 'border-border bg-secondary'}`}
                        >
                          <span className="block text-foreground font-medium">{type === 'CASH' ? 'Efectivo' : 'Tarjeta'}</span>
                          <span className="block text-xs text-muted-foreground">
                            {type === 'CASH' ? 'Solo pago en efectivo' : 'Crédito o débito'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {lockedPaymentType && (
                    <p className="text-xs text-muted-foreground mt-2">
                      Ya tienes reservas con este tipo de pago; todas tus variantes deben usar el mismo.
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-sm text-muted-foreground mb-2">Estado</p>
                  <div className="space-y-3">
                    {(['SEALED', 'OPENED'] as const).map((condition) => {
                      const variant = findPresaleVariant(condition);
                      return (
                        <div
                          key={condition}
                          className={`flex items-center justify-between gap-3 p-3 rounded-lg border-2 ${variantQty[condition] > 0 ? 'border-primary bg-primary/5' : 'border-border bg-secondary'}`}
                        >
                          <div>
                            <span className="block text-foreground font-medium">{condition === 'SEALED' ? 'Sellado' : 'Open Box'}</span>
                            <span className="block text-sm text-primary">
                              ${Number(variant?.price ?? 0).toLocaleString('es-CL')}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConditionQty(condition, variantQty[condition] - 1)}
                              className="w-9 h-9 rounded-lg border border-border hover:bg-secondary text-foreground"
                            >
                              -
                            </button>
                            <span className="w-8 text-center text-foreground">{variantQty[condition]}</span>
                            <button
                              type="button"
                              onClick={() => setConditionQty(condition, variantQty[condition] + 1)}
                              className="w-9 h-9 rounded-lg border border-border hover:bg-secondary text-foreground"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {variantUnitsCap > 1 && product.presaleMaxQty && (
                    <p className="text-xs text-muted-foreground mt-2">
                      Puedes reservar hasta {product.presaleMaxQty} unidades combinando variantes.
                    </p>
                  )}
                </div>
              </div>
            )}

            {tcgVariants.length > 0 && (
              <div className="mb-6" role="group" aria-label="Calidad TCG">
                <p className="mb-2 text-sm text-muted-foreground">Selecciona calidad</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {tcgVariants.map((variant: any) => {
                    const selected = effectiveVariantId === variant.id;
                    const option = variant.options?.[0] ?? variant.qualityCode;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        aria-pressed={selected}
                        disabled={Number(variant.stock) <= 0}
                        onClick={() => {
                          setSelectedVariant({ id: variant.id, option });
                          setQuantity((current) => Math.min(current, Math.max(1, Number(variant.stock))));
                        }}
                        className={`flex min-h-16 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${selected ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/50'}`}
                      >
                        <span className="min-w-0">
                          <span className="block font-medium text-foreground">{option}</span>
                          <span className="block text-xs text-muted-foreground">Stock {variant.stock}</span>
                        </span>
                        <span className="shrink-0 font-mono text-primary">${Number(variant.price ?? product.price).toLocaleString('es-CL')}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {nonTcgVariants.length > 0 && (
              <div className="mb-6">
                <VariantSelector
                  variants={nonTcgVariants}
                  onSelect={(variantId, option) => setSelectedVariant({ id: variantId, option })}
                />
              </div>
            )}

            {tcgVariants.length > 1 && !selectedVariantData && (
              <p role="status" className="mb-4 text-sm text-muted-foreground">Elige una calidad para ver su precio y agregarla al carrito.</p>
            )}

            {/* Quantity */}
            {!hasPresaleVariants && (!product.isPresale || product.presaleMaxQty) && (!tcgVariants.length || selectedVariantData) && (
              <div className="mb-6">
                <label className="text-sm text-muted-foreground mb-2 block">
                  Cantidad
                </label>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="w-10 h-10 rounded-lg border border-border hover:bg-secondary text-foreground transition-colors"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="1"
                    max={maxPresaleQuantity}
                    value={quantity}
                    onChange={(e) => setQuantity(Math.min(
                      maxPresaleQuantity,
                      parseInt(e.target.value) || 1,
                    ))}
                    className="w-20 px-3 py-2 text-center rounded-lg border border-border bg-input-background text-foreground"
                  />
                  <button
                    onClick={() => setQuantity(Math.min(
                      maxPresaleQuantity,
                      quantity + 1,
                    ))}
                    className="w-10 h-10 rounded-lg border border-border hover:bg-secondary text-foreground transition-colors"
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            {/* Actions */}
            {/* Expired presale warning */}
            {product.isPresale && product.presaleEndDate && new Date(product.presaleEndDate) < new Date() && (
              <div className="flex items-center gap-2 p-3 bg-destructive/10 border border-destructive/20 rounded-lg mb-4">
                <AlertCircle className="w-5 h-5 text-destructive" />
                <span className="text-sm text-destructive">Esta preventa ha expirado y ya no acepta reservas</span>
              </div>
            )}

            <div className="flex gap-3 mb-8">
              {product.isPresale ? (
                hasPresaleVariants && notifiedVariantReservations.length > 0 ? (
                  <Button
                    fullWidth
                    size="lg"
                    onClick={() => {
                      notifiedVariantReservations.forEach((r) => {
                        addItem(product, r.quantity, r.variantKey, r.variant?.label);
                      });
                      window.location.href = '/store/checkout';
                    }}
                  >
                    <CreditCard className="w-5 h-5 mr-2" />
                    Pagar reserva ({notifiedVariantReservations.reduce((sum, r) => sum + r.quantity, 0)} unid.)
                  </Button>
                ) : myReservation?.status === 'NOTIFIED' && !hasPresaleVariants ? (
                  <Button
                    fullWidth
                    size="lg"
                    onClick={() => {
                      addItem(product, myReservation.quantity);
                      window.location.href = '/store/checkout';
                    }}
                  >
                    <CreditCard className="w-5 h-5 mr-2" />
                    Pagar reserva ({myReservation.quantity} unid.)
                  </Button>
                ) : product.presaleEndDate && new Date(product.presaleEndDate) < new Date() ? (
                  <Button fullWidth size="lg" disabled>
                    Preventa Expirada
                  </Button>
                ) : hasPresaleVariants && variantUnitsCap <= 0 ? (
                  <Button fullWidth size="lg" disabled variant="outline">
                    <Bookmark className="w-5 h-5" />
                    Máximo reservado
                  </Button>
                ) : !hasPresaleVariants && myReservation?.status === 'PENDING' && myReservation.quantity >= maxPresaleQuantity ? (
                  <Button fullWidth size="lg" disabled variant="outline">
                    <Bookmark className="w-5 h-5" />
                    Máximo reservado ({myReservation.quantity})
                  </Button>
                ) : isPresaleBlocked ? (
                  <Button fullWidth size="lg" disabled variant="outline">
                    Cuenta bloqueada para preventas
                  </Button>
                ) : isPresaleClosed ? (
                  <Button fullWidth size="lg" disabled>
                    Preventa cerrada
                  </Button>
                ) : (
                  <Button
                    fullWidth
                    size="lg"
                    disabled={hasPresaleVariants && selectedVariantUnits === 0}
                    onClick={isAuthenticated ? () => { setReserveError(''); setShowReserveDialog(true); } : () => setShowAuthModal(true)}
                  >
                    <Bookmark className="w-5 h-5" />
                    {myProductReservations.some((r) => r.status === 'PENDING') ? 'Actualizar reserva' : 'Reservar'}
                  </Button>
                )
              ) : (
                <>
                  <Button fullWidth size="lg" onClick={addCurrentProductToCart} disabled={!canAddCurrentProduct}>
                    <ShoppingCart className="w-5 h-5" />
                    Agregar al Carrito
                  </Button>
                  <Button variant="outline" size="lg" onClick={() => { addCurrentProductToCart(); window.location.href = '/store/checkout'; }} disabled={!canAddCurrentProduct}>
                    Comprar Ahora
                  </Button>
                </>
              )}
            </div>

            {/* Description */}
            <div className="border-t border-border pt-6">
              <h3 className="text-foreground mb-3">Descripción</h3>
              <p className="text-muted-foreground">{product.description}</p>
            </div>

            {/* Details */}
            <div className="border-t border-border pt-6 mt-6">
              <h3 className="text-foreground mb-3">Detalles del Producto</h3>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">SKU</dt>
                  <dd className="text-foreground font-[family-name:var(--font-mono)]">{product.sku}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Categoría</dt>
                  <dd className="text-foreground">{product.category}</dd>
                </div>
                {!product.isPresale && (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Disponibilidad</dt>
                    <dd className="text-foreground">
                      {tcgVariants.length > 0
                        ? selectedVariantData
                          ? Number(selectedVariantData.stock) > 0 ? `${selectedVariantData.stock} en stock` : 'Agotado'
                          : 'Selecciona calidad'
                        : product.stock > 0 ? `${product.stock} en stock` : 'Agotado'}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          </div>
        </div>
      </div>
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        message={product?.isPresale ? 'Inicia sesión para reservar este producto' : 'Inicia sesión para guardar favoritos'}
      />

      {/* Dialogo de confirmación de reserva */}
      {showReserveDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-zinc-900 border border-white/10 rounded-2xl p-6 max-w-sm w-full shadow-2xl">
            <h2 className="text-lg font-bold text-white mb-1">Confirmar reserva</h2>
            <p className="text-amber-400 font-semibold text-sm mb-1">{product.name}</p>
            {hasPresaleVariants ? (
              <ul className="text-zinc-400 text-sm mb-1 space-y-1">
                {(['SEALED', 'OPENED'] as const).filter((c) => variantQty[c] > 0).map((c) => {
                  const v = findPresaleVariant(c);
                  return (
                    <li key={c}>
                      {variantQty[c]} × {c === 'SEALED' ? 'Sellado' : 'Open Box'} · {(lockedPaymentType ?? variantPaymentType) === 'CASH' ? 'Efectivo' : 'Tarjeta'} — ${Number(v?.price ?? 0).toLocaleString('es-CL')}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-zinc-400 text-sm mb-1">
                ${product.price.toLocaleString('es-CL')}
              </p>
            )}
            <p className="text-zinc-500 text-xs mb-6 leading-relaxed">
              Al confirmar, reservas este producto. Cuando llegue recibirás un correo con un plazo límite para completar el pago.
            </p>
            {reserveError && (
              <p className="text-red-400 text-xs mb-4 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                {reserveError}
              </p>
            )}
            <div className="flex gap-3">
              <Button
                variant="outline"
                fullWidth
                onClick={() => setShowReserveDialog(false)}
                disabled={reserveLoading}
              >
                Cancelar
              </Button>
              <Button fullWidth onClick={handleReserve} disabled={reserveLoading}>
                {reserveLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  'Confirmar'
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </StoreLayout>
  );
}
