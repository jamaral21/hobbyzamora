import { useState } from 'react';
import { useParams, useNavigate } from 'react-router';
import { Link } from 'react-router';
import { ArrowLeft, Package, CreditCard, Truck, Loader2, AlertCircle, ShieldAlert, MapPin, PackageSearch, Star, Copy, CheckCircle, Printer } from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import { Button } from '../../components/design-system/Button';
import { Badge } from '../../components/design-system/Badge';
import { Card } from '../../components/design-system/Card';
import { Input } from '../../components/design-system/Input';
import { Modal } from '../../components/design-system/Modal';
import { useOrder, useUpdateOrderStatus } from '../../hooks/useData';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { ordersAPI } from '../../lib/api';
import type { Order, Payment } from '../../lib/api';
import { openShippingLabelPrintPreview } from '../../lib/shippingLabelPrint';
import { formatChileDateTime } from '../../lib/chileDate';
import { OrderTotalEditor } from '../../components/admin/OrderTotalEditor';
import { OrderItemPriceEditor } from '../../components/admin/OrderItemPriceEditor';

const STATUS_OPTIONS = ['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'] as const;
const PAYMENT_METHOD_OPTIONS: Array<{ value: Payment['method']; label: string }> = [
  { value: 'CARD', label: 'Tarjeta' },
  { value: 'GETNET', label: 'Getnet' },
  { value: 'GETNET_POS', label: 'Tarjeta POS' },
  { value: 'CASH', label: 'Efectivo' },
  { value: 'TRANSFER', label: 'Transferencia' },
];

const STATUS_BADGE_VARIANT: Record<string, 'default' | 'success' | 'warning' | 'danger' | 'info'> = {
  PENDING: 'default',
  PROCESSING: 'warning',
  SHIPPED: 'info',
  DELIVERED: 'success',
  CANCELLED: 'danger',
  REFUNDED: 'danger',
};

function getDeliveryMethodLabel(deliveryMethod?: string | null): string {
  switch (deliveryMethod) {
    case 'starken-domicilio':
      return 'Envío a domicilio';
    case 'starken-sucursal':
      return 'Envío a sucursal Starken';
    case 'pickup-santiago':
      return 'Entrega presencial en Santiago';
    case 'pickup-valparaiso':
      return 'Entrega presencial en Valparaíso';
    default:
      return deliveryMethod || 'No informado';
  }
}

function getShippingAddress(order: {
  shippingStreet?: string | null;
  shippingCity?: string | null;
  shippingState?: string | null;
  shippingZip?: string | null;
  shippingCountry?: string | null;
}): string {
  return [
    order.shippingStreet,
    order.shippingCity,
    order.shippingState,
    order.shippingZip,
    order.shippingCountry,
  ].filter(Boolean).join(', ') || 'No informada';
}

export default function OrderDetailPage() {
  const { isAuthenticated } = useAdminAuth();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: order, isLoading, error, refetch } = useOrder(id);
  const { mutate: updateStatus, isLoading: isUpdating } = useUpdateOrderStatus();
  const [statusError, setStatusError] = useState<string | null>(null);

  const handleStatusChange = async (newStatus: string) => {
    if (!id) return;
    setStatusError(null);
    try {
      await updateStatus(id, newStatus);
      await refetch();
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  if (isLoading) {
    return (
      <AdminLayout>
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </AdminLayout>
    );
  }

  if (error || !order) {
    return (
      <AdminLayout>
        <div className="flex flex-col items-center justify-center h-64 gap-4">
          <AlertCircle className="w-12 h-12 text-destructive" />
          <p className="text-muted-foreground">{error || 'Pedido no encontrado'}</p>
          <Button variant="outline" onClick={() => navigate('/admin/orders')}>
            <ArrowLeft className="w-4 h-4" /> Volver a Pedidos
          </Button>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      {/* Header */}
      <div className="mb-6">
        <button
          onClick={() => navigate('/admin/orders')}
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-4"
        >
          <ArrowLeft className="w-4 h-4" /> Volver a Pedidos
        </button>
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl text-foreground mb-1">
              {order.orderNumber}
            </h1>
            <p className="text-muted-foreground">
              {formatChileDateTime(order.createdAt)} &middot; {order.source}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={!order.shippingStreet && order.deliveryMethod !== 'starken-sucursal'} onClick={() => openShippingLabelPrintPreview(order)}>
              <Printer className="w-4 h-4" /> Etiqueta
            </Button>
            <Badge variant={STATUS_BADGE_VARIANT[order.status] || 'default'} size="md">
              {order.status.toLowerCase()}
            </Badge>
          </div>
        </div>
      </div>

      {/* Status Error */}
      {statusError && (
        <div className="mb-4 p-3 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive text-sm">
          {statusError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Items + Customer */}
        <div className="lg:col-span-2 space-y-6">
          {/* Order Items */}
          <Card>
            <div className="flex items-center gap-2 mb-4">
              <Package className="w-5 h-5 text-muted-foreground" />
              <h2 className="text-lg font-semibold text-foreground">Items</h2>
            </div>
            <div className="divide-y divide-border">
              {order.items.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center gap-4 py-3">
                  <div className="w-12 h-12 bg-secondary rounded-lg overflow-hidden flex-shrink-0">
                    {(() => {
                      let imgUrl: string | undefined;
                      const raw = item.product?.images;
                      if (raw) {
                        const imgs = typeof raw === 'string' ? (() => { try { return JSON.parse(raw); } catch { return []; } })() : raw;
                        imgUrl = Array.isArray(imgs) ? imgs[0] : undefined;
                      }
                      return imgUrl ? (
                        <img
                          src={imgUrl.startsWith('/') ? imgUrl : imgUrl}
                          alt={item.name}
                          className="w-full h-full object-cover"
                          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                          <Package className="w-5 h-5" />
                        </div>
                      );
                    })()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">
                      {item.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      SKU: {item.sku}
                      {item.variantName && ` · ${item.variantName}`}
                    </p>
                    <Link
                      to={`/admin/store/product/${item.productId}`}
                      className="text-xs text-primary hover:underline"
                    >
                      Ver producto
                    </Link>
                  </div>
                  <div className="text-right">
                    <p className="text-sm text-foreground">
                      ${item.price.toLocaleString('es-CL', { maximumFractionDigits: 0 })} × {item.quantity}
                    </p>
                    <p className="text-sm font-medium text-foreground">
                      ${(item.price * item.quantity).toLocaleString('es-CL', { maximumFractionDigits: 0 })}
                    </p>
                  </div>
                  <OrderItemPriceEditor order={order} item={item} onSaved={refetch} />
                </div>
              ))}
            </div>

            {/* Totals */}
            <div className="mt-4 pt-4 border-t border-border space-y-2">
              <div className="flex justify-between text-sm text-muted-foreground">
                <span>Neto</span>
                <span>${(order.subtotal - order.tax).toLocaleString('es-CL', { maximumFractionDigits: 0 })}</span>
              </div>
              <div className="flex justify-between text-sm text-muted-foreground">
                <span>IVA débito (19%)</span>
                <span>${order.tax.toLocaleString('es-CL', { maximumFractionDigits: 0 })}</span>
              </div>
              {order.shipping > 0 && (
                <div className="flex justify-between text-sm text-muted-foreground">
                  <span>Envío</span>
                  <span>${order.shipping.toLocaleString('es-CL', { maximumFractionDigits: 0 })}</span>
                </div>
              )}
              {order.discount > 0 && (
                <div className="flex justify-between text-sm text-[#00e676]">
                  <span>Descuento</span>
                  <span>-${order.discount.toLocaleString('es-CL', { maximumFractionDigits: 0 })}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-semibold text-foreground pt-2 border-t border-border">
                <span>Total</span>
                <span>${order.total.toLocaleString('es-CL', { maximumFractionDigits: 0 })}</span>
              </div>
              <OrderTotalEditor order={order} onSaved={refetch} />
            </div>
          </Card>

          {/* Payments */}
          <PaymentMethodCard order={order} onSaved={refetch} />
          {order.payments && order.payments.length > 0 && (
            <Card>
              <div className="flex items-center gap-2 mb-4">
                <CreditCard className="w-5 h-5 text-muted-foreground" />
                <h2 className="text-lg font-semibold text-foreground">Pagos</h2>
              </div>
              <div className="divide-y divide-border">
                {order.payments.map((payment) => (
                  <div key={payment.id} className="flex items-center justify-between py-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        {payment.method === 'GETNET_POS' ? 'Tarjeta POS (Getnet)' : payment.method}
                      </p>
                      {payment.paidAt && (
                        <p className="text-xs text-muted-foreground">
                          {formatChileDateTime(payment.paidAt)}
                        </p>
                      )}
                      {payment.method === 'GETNET_POS' && (
                        <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                          {payment.getnetPaymentId && <p>IdPosTxs: {payment.getnetPaymentId}</p>}
                          {payment.getnetOperationId && <p>Operation ID: {payment.getnetOperationId}</p>}
                          {payment.getnetSaleType && <p>Tipo de venta: {payment.getnetSaleType}</p>}
                          <p>Impresión POS: {payment.getnetPrintOnPos ? 'Sí' : 'No'}</p>
                          <Link to="/admin/getnet-terminal" className="inline-block pt-1 text-primary hover:underline">
                            Abrir terminal Getnet
                          </Link>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge variant={payment.status === 'APPROVED' ? 'success' : payment.status === 'DECLINED' ? 'danger' : 'default'}>
                        {payment.status.toLowerCase()}
                      </Badge>
                      <span className="text-sm font-medium text-foreground">
                        ${payment.amount.toLocaleString('es-CL', { maximumFractionDigits: 0 })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
          
          {/* Tracking — left column, visible without scroll */}
          <TrackingNumberCard
            orderId={order.id}
            initialTrackingNumber={order.trackingNumber || ''}
            initialShippingCompany={order.shippingCompany || ''}
            onSaved={refetch}
          />

          {/* Review — left column, easy to find */}
          {order.status === 'DELIVERED' && (
            <ReviewRequestCard orderId={order.id} customerEmail={order.customerEmail} />
          )}
        </div>

        {/* Right Column: Customer + Shipping + Status */}
        <div className="space-y-6">
          {/* Customer Info */}
          <Card>
            <h2 className="text-lg font-semibold text-foreground mb-4">Cliente</h2>
            <div className="space-y-3">
              <div>
                <p className="text-xs text-muted-foreground">Nombre</p>
                <p className="text-sm text-foreground">{order.customerName}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Email</p>
                <p className="text-sm text-foreground">{order.customerEmail}</p>
              </div>
              {order.customerPhone && (
                <div>
                  <p className="text-xs text-muted-foreground">Teléfono</p>
                  <p className="text-sm text-foreground">{order.customerPhone}</p>
                </div>
              )}
            </div>
          </Card>

          {/* Shipping Info */}
          <Card>
            <div className="flex items-center gap-2 mb-4">
              <MapPin className="w-5 h-5 text-muted-foreground" />
              <h2 className="text-lg font-semibold text-foreground">Envío</h2>
            </div>
            <div className="space-y-3">
              <div>
                <p className="text-xs text-muted-foreground">Tipo de entrega</p>
                <p className="text-sm text-foreground">{getDeliveryMethodLabel(order.deliveryMethod)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Dirección de envío</p>
                <p className="text-sm text-foreground">{getShippingAddress(order)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">RUT del cliente</p>
                <p className="text-sm text-foreground">{order.customerRut || 'No informado'}</p>
              </div>
              {order.notes && (
                <div>
                  <p className="text-xs text-muted-foreground">Detalle de entrega</p>
                  <p className="text-sm text-foreground whitespace-pre-line">{order.notes}</p>
                </div>
              )}
            </div>
          </Card>

          {/* Update Status */}
          <Card>
            <div className="flex items-center gap-2 mb-4">
              <Truck className="w-5 h-5 text-muted-foreground" />
              <h2 className="text-lg font-semibold text-foreground">Actualizar Estado</h2>
            </div>
            <div className="space-y-2">
              {STATUS_OPTIONS.map((status) => (
                <button
                  key={status}
                  disabled={order.status === status || isUpdating}
                  onClick={() => handleStatusChange(status)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors
                    ${order.status === status
                      ? 'bg-primary/10 text-primary font-medium'
                      : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                    }
                    disabled:opacity-50 disabled:cursor-not-allowed`}
                >
                  <div className="flex items-center justify-between">
                    <span className="capitalize">{status.toLowerCase()}</span>
                    {order.status === status && (
                      <span className="text-xs">Actual</span>
                    )}
                    {isUpdating && order.status !== status && (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    )}
                  </div>
                </button>
              ))}
            </div>
          </Card>

          {/* Cancel Presale — only for presale orders */}
          {order.items?.some((item: any) => item.product?.isPresale) && order.status !== 'CANCELLED' && order.status !== 'REFUNDED' && (
            <CancelPresaleCard orderId={order.id} onCancelled={refetch} />
          )}
        </div>
      </div>
    </AdminLayout>
  );
}

function PaymentMethodCard({ order, onSaved }: { order: Order; onSaved: () => Promise<void> }) {
  const currentMethod = order.payments?.[0]?.method || 'CARD';
  const [method, setMethod] = useState<Payment['method']>(currentMethod);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    setSaved(false);
    try {
      await ordersAPI.updatePaymentMethod(order.id, method);
      await onSaved();
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el método de pago');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <div className="flex items-center gap-2 mb-4">
        <CreditCard className="w-5 h-5 text-muted-foreground" />
        <h2 className="text-lg font-semibold text-foreground">Tipo de pago</h2>
      </div>
      <div className="space-y-3">
        <select
          value={method}
          onChange={(event) => setMethod(event.target.value as Payment['method'])}
          className="w-full px-3 py-2 rounded-lg border border-border bg-input-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          disabled={isSaving}
        >
          {PAYMENT_METHOD_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <div className="flex items-center gap-3">
          <Button size="sm" onClick={handleSave} disabled={isSaving || method === currentMethod}>
            {isSaving ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Guardar'}
          </Button>
          {saved && <span className="text-xs text-emerald-500">Guardado</span>}
          {error && <span className="text-xs text-destructive">{error}</span>}
        </div>
      </div>
    </Card>
  );
}

function TrackingNumberCard({
  orderId,
  initialTrackingNumber,
  initialShippingCompany,
  onSaved,
}: {
  orderId: string;
  initialTrackingNumber: string;
  initialShippingCompany: string;
  onSaved: () => Promise<void>;
}) {
  const [trackingNumber, setTrackingNumber] = useState(initialTrackingNumber);
  const [shippingCompany, setShippingCompany] = useState(initialShippingCompany);
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await ordersAPI.updateTracking(orderId, { trackingNumber, shippingCompany });
      await onSaved();
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch {
      // keep silent to preserve current admin UX
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <div className="flex items-center gap-2 mb-4">
        <PackageSearch className="w-5 h-5 text-muted-foreground" />
        <h2 className="text-lg font-semibold text-foreground">Seguimiento de Envío</h2>
      </div>
      <div className="space-y-3">
        <Input
          label="Empresa de envío"
          placeholder="Ej: Starken, Chilexpress, Blue Express"
          value={shippingCompany}
          onChange={(e) => setShippingCompany(e.target.value)}
        />
        <Input
          label="N° de seguimiento"
          placeholder="Ej: SP123456789CL"
          value={trackingNumber}
          onChange={(e) => setTrackingNumber(e.target.value)}
        />
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={handleSave} disabled={isSaving || (!trackingNumber && !shippingCompany)}>
            {isSaving ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Guardar'}
          </Button>
          {saved && <span className="text-xs text-emerald-500">✓ Guardado</span>}
        </div>
      </div>
    </Card>
  );
}

function ReviewRequestCard({ orderId, customerEmail }: { orderId: string; customerEmail: string }) {
  const [reviewRequested, setReviewRequested] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [reviewUrl, setReviewUrl] = useState('');
  const [isRequesting, setIsRequesting] = useState(false);

  const handleRequestReview = async () => {
    setIsRequesting(true);
    try {
      const result = await ordersAPI.requestReview(orderId);
      setReviewUrl(result.reviewUrl);
      setReviewRequested(true);
    } catch {
      // keep silent to preserve current admin UX
    } finally {
      setIsRequesting(false);
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(reviewUrl);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  };

  return (
    <Card>
      <div className="flex items-center gap-2 mb-4">
        <Star className="w-5 h-5 text-primary" />
        <h2 className="text-lg font-semibold text-foreground">Solicitar Reseña</h2>
      </div>
      <div className="space-y-3">
        {reviewRequested ? (
          <div className="space-y-3">
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
              <p className="text-xs text-emerald-400 font-medium">✓ Solicitud enviada a {customerEmail}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-1">Link de reseña (compartir manualmente):</p>
              <div className="flex items-center gap-2">
                <code className="text-xs bg-secondary px-2 py-1 rounded flex-1 truncate text-foreground">{reviewUrl}</code>
                <button
                  onClick={handleCopyLink}
                  className="p-1.5 rounded hover:bg-secondary transition-colors"
                  title="Copiar link"
                >
                  {linkCopied ? <CheckCircle className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-muted-foreground" />}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Envía un email al cliente solicitando una reseña de su compra. El cliente recibirá un link para dejar su opinión y foto.
            </p>
            <Button size="sm" onClick={handleRequestReview} fullWidth disabled={isRequesting}>
              {isRequesting ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Star className="w-4 h-4" /> Enviar Solicitud de Reseña</>}
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

function CancelPresaleCard({ orderId, onCancelled }: { orderId: string; onCancelled: () => void }) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [reason, setReason] = useState('no_pago');
  const [notes, setNotes] = useState('');
  const [banUser, setBanUser] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCancel = async () => {
    setIsSubmitting(true);
    setError(null);
    try {
      await ordersAPI.updateStatus(orderId, 'CANCELLED');
      // The backend ticket will handle: saving reason, banning user if flagged
      // For now we just cancel the order — the full logic needs TICKET-EAN-007
      setIsModalOpen(false);
      onCancelled();
    } catch (err: any) {
      setError(err?.message || 'Error al cancelar la preventa');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Card>
        <div className="flex items-center gap-2 mb-4">
          <ShieldAlert className="w-5 h-5 text-destructive" />
          <h2 className="text-lg font-semibold text-foreground">Cancelar Preventa</h2>
        </div>
        <p className="text-sm text-muted-foreground mb-4">
          Cancelar esta reserva de preventa. Si el motivo es "No pago", el usuario será bloqueado de futuras preventas.
        </p>
        <Button
          variant="outline"
          className="text-destructive border-destructive/30 hover:bg-destructive/10 w-full"
          onClick={() => setIsModalOpen(true)}
        >
          Cancelar Preventa
        </Button>
      </Card>

      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title="Cancelar Preventa" size="md">
        <div className="space-y-4 p-4">
          <div>
            <label className="block text-sm text-muted-foreground mb-1.5">Motivo de cancelación</label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-border bg-input-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              <option value="no_pago">No pago</option>
              <option value="solicitud_cliente">Solicitud del cliente</option>
              <option value="error_admin">Error administrativo</option>
              <option value="producto_no_disponible">Producto no disponible</option>
              <option value="otro">Otro</option>
            </select>
          </div>

          <div>
            <label className="block text-sm text-muted-foreground mb-1.5">Notas adicionales (opcional)</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className="w-full px-3 py-2.5 rounded-lg border border-border bg-input-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 text-sm"
              placeholder="Detalles adicionales..."
            />
          </div>

          {reason === 'no_pago' && (
            <label className="flex items-center gap-3 p-3 bg-destructive/10 border border-destructive/20 rounded-lg cursor-pointer">
              <input
                type="checkbox"
                checked={banUser}
                onChange={(e) => setBanUser(e.target.checked)}
                className="w-4 h-4 rounded border-border text-destructive focus:ring-destructive/30"
              />
              <div>
                <span className="text-sm text-foreground">Bloquear usuario de preventas</span>
                <p className="text-xs text-muted-foreground mt-0.5">
                  El usuario no podrá reservar productos en preventa en el futuro
                </p>
              </div>
            </label>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-sm text-destructive">
              {error}
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <Button variant="outline" fullWidth onClick={() => setIsModalOpen(false)} disabled={isSubmitting}>
              Volver
            </Button>
            <Button
              fullWidth
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleCancel}
              disabled={isSubmitting}
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Confirmar Cancelación'}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
