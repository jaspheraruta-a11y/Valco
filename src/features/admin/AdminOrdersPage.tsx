import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Printer, Check, X, Eye, Bike } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../providers/AuthProvider';
import { useAdminRealtime } from './AdminLayout';
import { apiRequest } from '../../lib/api';
import type { OrderRecord, TeamMemberRecord } from '../../types/cafe';
import { Button, Modal, SafeImage, Select } from '../../components/ui/primitives';
import {
  formatOrderStatus,
  formatPaymentMethod,
  formatPaymentStatus,
  formatPhp,
} from '../../lib/utils';
import { DeliveryLocationPicker } from '../../components/map/DeliveryLocationPicker';
import { StarRatingDisplay } from '../../components/orders/OrderReviewModal';

const STATUS_TABS = [
  'all',
  'new',
  'confirmed',
  'preparing',
  'ready_for_pickup',
  'out_for_delivery',
  'completed',
  'cancelled',
] as const;

export function AdminOrdersPage() {
  const { getFreshToken } = useAuth();
  const { lastEventTick } = useAdminRealtime();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [riders, setRiders] = useState<TeamMemberRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);

  const load = useCallback(async () => {
    try {
      const token = await getFreshToken();
      const [ordersRes, usersRes] = await Promise.all([
        apiRequest<{ orders: OrderRecord[] }>('/api/admin/orders', { token }),
        apiRequest<{ riders: TeamMemberRecord[] }>('/api/admin/users', { token }).catch(() => ({
          riders: [],
        })),
      ]);
      setOrders(ordersRes.orders);
      setRiders(usersRes.riders || []);
      setSelectedOrder((prev) =>
        prev ? ordersRes.orders.find((o) => o.id === prev.id) || null : null,
      );
    } catch (err: any) {
      toast.error(err.message || 'Failed to load orders.');
    } finally {
      setLoading(false);
    }
  }, [getFreshToken]);

  useEffect(() => {
    void load();
  }, [load, lastEventTick]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return orders;
    return orders.filter((o) => o.status === statusFilter);
  }, [orders, statusFilter]);

  const updateStatus = async (orderId: string, status: string) => {
    try {
      const token = await getFreshToken();
      await apiRequest(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        token,
        body: { status },
      });
      toast.success(`Order updated to ${formatOrderStatus(status)}`);
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not update status.');
    }
  };

  const updatePayment = async (orderId: string, paymentStatus: string) => {
    try {
      const token = await getFreshToken();
      await apiRequest(`/api/admin/orders/${orderId}/payment`, {
        method: 'PATCH',
        token,
        body: { paymentStatus },
      });
      toast.success(`Payment marked ${formatPaymentStatus(paymentStatus)}`);
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not update payment.');
    }
  };

  const assignRider = async (orderId: string, riderId: string) => {
    try {
      const token = await getFreshToken();
      await apiRequest(`/api/admin/orders/${orderId}/assign-rider`, {
        method: 'PATCH',
        token,
        body: { riderId: riderId || null },
      });
      toast.success(riderId ? 'Rider assigned to delivery' : 'Rider unassigned');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not assign rider.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817]">Live Order Board</h1>
        <p className="text-sm text-[#82776D] mt-1">
          Real-time incoming cafe orders, QR payment verification, and printable kitchen slips.
        </p>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 bg-[#EFE7DC] p-1.5 rounded-xl">
        {STATUS_TABS.map((st) => {
          const count =
            st === 'all' ? orders.length : orders.filter((o) => o.status === st).length;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                statusFilter === st
                  ? 'bg-white text-[#3D2817] shadow-sm'
                  : 'text-[#30251D]/75 hover:text-[#3D2817]'
              }`}
            >
              {st === 'all' ? 'All' : formatOrderStatus(st)}{' '}
              <span className="font-mono opacity-70">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Orders List */}
      {loading ? (
        <p className="text-sm text-[#82776D]">Loading orders…</p>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-[#E8DDD0] rounded-xl p-10 text-center text-sm text-[#82776D]">
          No orders in this status queue right now.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((ord) => (
            <div
              key={ord.id}
              className="bg-white border border-[#E8DDD0] rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-sm font-bold text-[#3D2817] break-all">
                      {ord.orderReference}
                    </span>
                    <p className="text-xs text-[#82776D] mt-0.5">
                      {new Date(ord.createdAt).toLocaleString('en-PH', {
                        timeZone: 'Asia/Manila',
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  <span className="font-mono text-base font-semibold text-[#3D2817] tabular-nums shrink-0">
                    {formatPhp(ord.totalAmount)}
                  </span>
                </div>

                <div className="mt-3 pt-3 border-t border-[#E8DDD0] text-sm space-y-1">
                  <p className="font-medium text-[#3D2817]">
                    {ord.customerName}{' '}
                    <span className="font-mono text-xs text-[#82776D]">{ord.customerPhone}</span>
                  </p>
                  <p className="text-xs text-[#82776D] capitalize">
                    {ord.fulfillmentType.replace('_', ' ')} ·{' '}
                    {ord.orderTiming === 'asap'
                      ? 'ASAP'
                      : `Scheduled ${ord.scheduledDate} ${ord.scheduledTime}`}
                  </p>
                  <p className="text-xs text-[#82776D]">
                    {formatPaymentMethod(ord.paymentMethod)} ·{' '}
                    <span
                      className={
                        ord.paymentStatus === 'paid'
                          ? 'text-[#5B7A43] font-medium'
                          : ord.paymentStatus === 'pending_verification'
                            ? 'text-[#C98A3E] font-semibold'
                            : 'text-[#82776D]'
                      }
                    >
                      {formatPaymentStatus(ord.paymentStatus)}
                    </span>
                  </p>
                  {ord.fulfillmentType === 'delivery' && (
                    <p className="text-xs text-[#3D2817] flex items-center gap-1.5 pt-0.5">
                      <Bike className="w-3.5 h-3.5 text-[#C98A3E] shrink-0" />
                      <span>
                        Rider:{' '}
                        <strong>{ord.riderName ? ord.riderName : 'Unassigned'}</strong>
                      </span>
                    </p>
                  )}
                </div>

                <ul className="mt-3 space-y-1 text-xs text-[#30251D]">
                  {ord.items.slice(0, 3).map((it) => (
                    <li key={it.id} className="truncate">
                      {it.quantity}× {it.productName}
                    </li>
                  ))}
                  {ord.items.length > 3 && (
                    <li className="text-[#82776D]">+{ord.items.length - 3} more items…</li>
                  )}
                </ul>

                {ord.review && (
                  <div className="mt-3 pt-3 border-t border-[#E8DDD0] space-y-1">
                    <div className="flex items-center gap-2">
                      <StarRatingDisplay rating={ord.review.rating} size="xs" />
                      <span className="text-[11px] font-mono tabular-nums font-medium text-[#3D2817]">
                        {ord.review.rating}/5
                      </span>
                    </div>
                    {ord.review.comment && (
                      <p className="text-xs text-[#82776D] line-clamp-2">
                        “{ord.review.comment}”
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[#E8DDD0] space-y-2">
                {ord.fulfillmentType === 'delivery' && (
                  <Select
                    aria-label="Assign delivery rider"
                    value={ord.riderId || ''}
                    onChange={(e) => void assignRider(ord.id, e.target.value)}
                    className="h-10 sm:h-9 text-xs w-full"
                  >
                    <option value="">Assign Rider (Unassigned)</option>
                    {riders.map((r) => (
                      <option key={r.id} value={r.id}>
                        Rider: {r.fullName || r.email}
                      </option>
                    ))}
                  </Select>
                )}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <Select
                    aria-label="Update order status"
                    value={ord.status}
                    onChange={(e) => void updateStatus(ord.id, e.target.value)}
                    className="h-10 sm:h-9 text-xs flex-1"
                  >
                    <option value="new">New Order</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="preparing">Preparing</option>
                    <option value="ready_for_pickup">Ready for Pickup</option>
                    <option value="out_for_delivery">Out for Delivery</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </Select>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedOrder(ord)}
                    className="w-full sm:w-auto shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Details</span>
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Order Detail & Printable Receipt Modal */}
      <Modal
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={selectedOrder ? `Order ${selectedOrder.orderReference}` : ''}
        subtitle={
          selectedOrder
            ? `${selectedOrder.customerName} · ${selectedOrder.customerPhone}`
            : ''
        }
        maxWidthClass="max-w-2xl"
      >
        {selectedOrder && (
          <div className="p-4 sm:p-5 space-y-6">
            <div id="printable-receipt" className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b border-[#E8DDD0] pb-4">
                <div className="min-w-0">
                  <h3 className="font-serif text-lg font-bold text-[#3D2817]">VALCO Cafe</h3>
                  <p className="font-mono text-xs text-[#82776D] break-all">
                    {selectedOrder.orderReference}
                  </p>
                </div>
                <div className="text-left sm:text-right text-xs text-[#82776D]">
                  <p className="font-semibold text-[#3D2817] capitalize">
                    {selectedOrder.fulfillmentType.replace('_', ' ')} (
                    {selectedOrder.orderTiming === 'asap'
                      ? 'ASAP'
                      : `${selectedOrder.scheduledDate} ${selectedOrder.scheduledTime}`}
                    )
                  </p>
                  <p>{formatOrderStatus(selectedOrder.status)}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-[#82776D]">Customer</p>
                  <p className="font-medium text-[#30251D]">{selectedOrder.customerName}</p>
                  <p className="font-mono">{selectedOrder.customerPhone}</p>
                </div>
                {selectedOrder.fulfillmentType === 'delivery' && (
                  <div className="sm:col-span-2 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[#82776D]">Delivery Address</p>
                        <p className="font-medium text-[#30251D] break-words">
                          {selectedOrder.deliveryAddress}, {selectedOrder.deliveryBarangay}
                        </p>
                      </div>
                      <div className="w-full sm:w-52 shrink-0">
                        <p className="text-[#82776D] mb-1">Assigned Rider</p>
                        <Select
                          aria-label="Assign rider to order"
                          value={selectedOrder.riderId || ''}
                          onChange={(e) => void assignRider(selectedOrder.id, e.target.value)}
                          className="h-10 sm:h-9 text-xs"
                        >
                          <option value="">Unassigned</option>
                          {riders.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.fullName || r.email}
                            </option>
                          ))}
                        </Select>
                      </div>
                    </div>
                    {typeof selectedOrder.deliveryLatitude === 'number' &&
                      typeof selectedOrder.deliveryLongitude === 'number' && (
                        <DeliveryLocationPicker
                          value={{
                            lat: selectedOrder.deliveryLatitude,
                            lng: selectedOrder.deliveryLongitude,
                          }}
                          readOnly
                          heightClass="h-44"
                        />
                      )}
                  </div>
                )}
                {selectedOrder.fulfillmentType === 'dine_in' && (
                  <div>
                    <p className="text-[#82776D]">Dine-In Party</p>
                    <p className="font-medium text-[#30251D]">
                      {selectedOrder.guestCount || 1} guests
                    </p>
                  </div>
                )}
              </div>

              {selectedOrder.specialInstructions && (
                <div className="p-3 rounded-lg bg-[#FAF6F0] border border-[#E8DDD0] text-xs">
                  <strong className="text-[#3D2817]">Notes:</strong>{' '}
                  {selectedOrder.specialInstructions}
                </div>
              )}

              <div className="border-t border-[#E8DDD0] pt-3 space-y-2">
                {selectedOrder.items.map((it) => (
                  <div key={it.id} className="flex justify-between gap-3 text-sm">
                    <div>
                      <p className="font-medium text-[#3D2817]">
                        {it.quantity} × {it.productName}
                      </p>
                      {it.modifiers.length > 0 && (
                        <p className="text-xs text-[#82776D]">
                          {it.modifiers
                            .map(
                              (m) =>
                                `${m.modifierName}: ${m.optionName}${
                                  m.priceDelta > 0 ? ` (+${formatPhp(m.priceDelta)})` : ''
                                }`,
                            )
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                    <span className="font-mono tabular-nums">{formatPhp(it.lineTotal)}</span>
                  </div>
                ))}
                <div className="pt-2 border-t border-[#E8DDD0] text-xs space-y-1">
                  <div className="flex justify-between text-[#82776D]">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">
                      {formatPhp(selectedOrder.subtotal)}
                    </span>
                  </div>
                  {selectedOrder.deliveryFee > 0 && (
                    <div className="flex justify-between text-[#82776D]">
                      <span>Delivery Fee</span>
                      <span className="font-mono tabular-nums">
                        {formatPhp(selectedOrder.deliveryFee)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-bold text-[#3D2817] pt-1">
                    <span>Total</span>
                    <span className="font-mono tabular-nums">
                      {formatPhp(selectedOrder.totalAmount)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Payment Verification Panel */}
            <div className="p-4 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#3D2817]">
                    Payment: {formatPaymentMethod(selectedOrder.paymentMethod)}
                  </p>
                  <p className="text-xs text-[#82776D]">
                    Status: <strong>{formatPaymentStatus(selectedOrder.paymentStatus)}</strong>
                    {selectedOrder.payment?.referenceNumber && (
                      <> · Ref: {selectedOrder.payment.referenceNumber}</>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="matcha"
                    onClick={() => void updatePayment(selectedOrder.id, 'paid')}
                  >
                    <Check className="w-3.5 h-3.5" />
                    Verify Paid
                  </Button>
                  {selectedOrder.paymentStatus !== 'rejected' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void updatePayment(selectedOrder.id, 'rejected')}
                    >
                      <X className="w-3.5 h-3.5" />
                      Reject
                    </Button>
                  )}
                </div>
              </div>

              {selectedOrder.proofs && selectedOrder.proofs.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  {selectedOrder.proofs.map((pr) => (
                    <a
                      key={pr.id}
                      href={pr.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="block rounded-lg overflow-hidden border border-[#E8DDD0] bg-white"
                    >
                      <SafeImage
                        src={pr.fileUrl}
                        alt="Uploaded payment proof"
                        className="w-full h-40 object-contain"
                      />
                    </a>
                  ))}
                </div>
              )}
            </div>

            {selectedOrder.review && (
              <div className="p-4 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <StarRatingDisplay rating={selectedOrder.review.rating} size="sm" />
                    <span className="text-xs font-semibold text-[#3D2817]">
                      Customer Review ·{' '}
                      <span className="font-mono tabular-nums">
                        {selectedOrder.review.rating}/5
                      </span>
                    </span>
                  </div>
                  <span className="text-[11px] text-[#82776D]">
                    {new Date(selectedOrder.review.createdAt).toLocaleString('en-PH', {
                      timeZone: 'Asia/Manila',
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                {selectedOrder.review.comment ? (
                  <p className="text-sm text-[#30251D] leading-relaxed">
                    “{selectedOrder.review.comment}”
                  </p>
                ) : (
                  <p className="text-xs text-[#82776D]">No written comment provided.</p>
                )}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <Button variant="outline" onClick={() => window.print()} className="w-full sm:w-auto">
                <Printer className="w-4 h-4" />
                <span>Print Receipt</span>
              </Button>
              <Button onClick={() => setSelectedOrder(null)} className="w-full sm:w-auto">
                Done
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
