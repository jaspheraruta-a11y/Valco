import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bike,
  CheckCircle2,
  ExternalLink,
  LogOut,
  MapPin,
  Navigation,
  Phone,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../providers/AuthProvider';
import { apiRequest } from '../../lib/api';
import type { OrderRecord } from '../../types/cafe';
import { Button } from '../../components/ui/primitives';
import {
  DeliveryLocationPicker,
  VALCO_STORE_LOCATION,
} from '../../components/map/DeliveryLocationPicker';
import {
  formatOrderStatus,
  formatPaymentMethod,
  formatPaymentStatus,
  formatPhp,
} from '../../lib/utils';
import { RiderLocationSharing } from './RiderLocationSharing';

type RiderTab = 'mine' | 'available' | 'completed';

export function RiderPortalPage() {
  const { profile, logout, getFreshToken } = useAuth();
  const navigate = useNavigate();

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [activeTab, setActiveTab] = useState<RiderTab>('mine');
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const isRiderAuthorized =
    profile?.role === 'rider' || profile?.role === 'staff' || profile?.role === 'admin';
  const isStaffOrAdmin = profile?.role === 'admin' || profile?.role === 'staff';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const loadOrders = useCallback(
    async (silent = false) => {
      if (!isRiderAuthorized) return;
      if (!silent) setLoadingOrders(true);
      try {
        const token = await getFreshToken();
        const res = await apiRequest<{ orders: OrderRecord[] }>('/api/rider/orders', { token });
        setOrders(res.orders || []);
      } catch (err: any) {
        if (!silent) toast.error(err?.message || 'Unable to load deliveries.');
      } finally {
        if (!silent) setLoadingOrders(false);
      }
    },
    [isRiderAuthorized, getFreshToken],
  );

  useEffect(() => {
    if (!isRiderAuthorized) return;
    void loadOrders(false);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadOrders(true);
      }
    }, 15_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadOrders(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isRiderAuthorized, loadOrders]);

  const myActiveOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status !== 'completed' &&
          o.status !== 'cancelled' &&
          o.riderId &&
          o.riderId === profile?.id,
      ),
    [orders, profile?.id],
  );

  const availableOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.status !== 'completed' && o.status !== 'cancelled' && !o.riderId,
      ),
    [orders],
  );

  const completedOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status === 'completed' &&
          (isStaffOrAdmin ? true : !o.riderId || o.riderId === profile?.id),
      ),
    [orders, isStaffOrAdmin, profile?.id],
  );

  const cashToCollect = useMemo(
    () =>
      myActiveOrders
        .filter((o) => o.paymentMethod === 'cash_delivery' && o.paymentStatus !== 'paid')
        .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0),
    [myActiveOrders],
  );

  const outForDeliveryOrders = useMemo(
    () =>
      myActiveOrders.filter(
        (o) => o.status === 'out_for_delivery' && o.riderId === profile?.id,
      ),
    [myActiveOrders, profile?.id],
  );

  const visibleOrders =
    activeTab === 'mine'
      ? myActiveOrders
      : activeTab === 'available'
        ? availableOrders
        : completedOrders;

  const handleClaim = async (orderId: string, startImmediately = false) => {
    setBusyOrderId(orderId);
    try {
      const token = await getFreshToken();
      if (startImmediately) {
        await apiRequest(`/api/rider/orders/${orderId}/status`, {
          method: 'PATCH',
          token,
          body: { status: 'out_for_delivery' },
        });
        toast.success('Delivery claimed and marked Out for Delivery!');
      } else {
        await apiRequest(`/api/rider/orders/${orderId}/claim`, {
          method: 'PATCH',
          token,
        });
        toast.success('Delivery claimed! Ready when you depart.');
      }
      setActiveTab('mine');
      await loadOrders(true);
    } catch (err: any) {
      toast.error(err?.message || 'Could not claim delivery.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleStatusChange = async (
    orderId: string,
    status: 'out_for_delivery' | 'completed',
    markCashPaid = false,
  ) => {
    setBusyOrderId(orderId);
    try {
      const token = await getFreshToken();
      await apiRequest(`/api/rider/orders/${orderId}/status`, {
        method: 'PATCH',
        token,
        body: { status, markCashPaid },
      });
      toast.success(
        status === 'completed'
          ? markCashPaid
            ? 'Delivery completed & cash collected!'
            : 'Delivery marked completed!'
          : 'Order marked Out for Delivery!',
      );
      await loadOrders(true);
    } catch (err: any) {
      toast.error(err?.message || 'Could not update delivery status.');
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#F7F4EE] text-[#30251D] flex flex-col overflow-x-clip">
      {/* Clean Top Bar */}
      <header className="h-16 bg-white border-b border-[#E8DDD0] px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-30">
        <Link
          to="/rider"
          className="font-serif text-lg sm:text-xl font-bold text-[#3D2817] truncate min-w-0"
        >
          VALCO Rider
        </Link>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <span className="hidden md:inline text-xs text-[#82776D] truncate max-w-[180px]">
            {profile?.fullName || profile?.email}
          </span>
          {isStaffOrAdmin && (
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 h-10 sm:h-9 px-2.5 sm:px-3 rounded-lg border border-[#E8DDD0] text-xs font-medium text-[#3D2817] hover:bg-[#FAF6F0] whitespace-nowrap shrink-0"
            >
              <span className="sm:hidden">Admin</span>
              <span className="hidden sm:inline">Admin Console</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 h-10 sm:h-9 px-2.5 sm:px-3 rounded-lg border border-[#E8DDD0] text-xs font-medium text-[#A63A2B] hover:bg-[#A63A2B]/10 whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
            <span className="sm:hidden">Exit</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 pb-safe">
        <div>
          <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817]">
            Delivery Queue
          </h1>
          <p className="text-sm text-[#82776D] mt-1">
            Claim ready Valencia City deliveries, navigate to the pinned drop-off spot, and update
            customers in real time.
          </p>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white border border-[#E8DDD0] rounded-xl p-3.5 sm:p-4 min-w-0">
            <p className="text-xs text-[#82776D]">My Active</p>
            <p className="font-mono text-xl sm:text-2xl font-bold text-[#3D2817] tabular-nums mt-1">
              {myActiveOrders.length}
            </p>
          </div>
          <div className="bg-white border border-[#E8DDD0] rounded-xl p-3.5 sm:p-4 min-w-0">
            <p className="text-xs text-[#82776D]">Available to Claim</p>
            <p className="font-mono text-xl sm:text-2xl font-bold text-[#C98A3E] tabular-nums mt-1">
              {availableOrders.length}
            </p>
          </div>
          <div className="bg-white border border-[#E8DDD0] rounded-xl p-3.5 sm:p-4 min-w-0">
            <p className="text-xs text-[#82776D]">Completed</p>
            <p className="font-mono text-xl sm:text-2xl font-bold text-[#5B7A43] tabular-nums mt-1">
              {completedOrders.length}
            </p>
          </div>
          <div className="bg-white border border-[#E8DDD0] rounded-xl p-3.5 sm:p-4 min-w-0">
            <p className="text-xs text-[#82776D]">COD to Collect</p>
            <p className="font-mono text-lg sm:text-xl font-bold text-[#3D2817] tabular-nums break-words mt-1">
              {formatPhp(cashToCollect)}
            </p>
          </div>
        </div>

        {/* Live GPS location sharing for active deliveries */}
        <RiderLocationSharing
          activeDeliveries={outForDeliveryOrders}
          getFreshToken={getFreshToken}
          onDeliveryClosed={() => void loadOrders(true)}
        />

        {/* Segmented Queue Switcher */}
        <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 bg-[#EFE7DC] p-1 rounded-xl w-full sm:w-auto">
          {(
            [
              { id: 'mine', label: 'My Deliveries', shortLabel: 'Mine', count: myActiveOrders.length },
              { id: 'available', label: 'Available Pool', shortLabel: 'Pool', count: availableOrders.length },
              { id: 'completed', label: 'Completed', shortLabel: 'Done', count: completedOrders.length },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] sm:min-h-0 px-2 sm:px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'bg-white text-[#3D2817] shadow-sm'
                  : 'text-[#30251D]/75 hover:text-[#3D2817]'
              }`}
            >
              <span className="sm:hidden">{tab.shortLabel}</span>
              <span className="hidden sm:inline">{tab.label}</span>{' '}
              <span className="font-mono opacity-70">({tab.count})</span>
            </button>
          ))}
        </div>

        {/* Delivery Cards */}
        {loadingOrders ? (
          <div className="bg-white border border-[#E8DDD0] rounded-xl p-8 text-center text-sm text-[#82776D]">
            Loading delivery queue…
          </div>
        ) : visibleOrders.length === 0 ? (
          <div className="bg-white border border-[#E8DDD0] rounded-xl p-10 text-center space-y-2">
            <Bike className="w-8 h-8 text-[#C98A3E] mx-auto" />
            <p className="text-sm font-medium text-[#3D2817]">
              {activeTab === 'mine'
                ? 'No active deliveries assigned to you right now.'
                : activeTab === 'available'
                  ? 'No unassigned delivery orders waiting in the pool.'
                  : 'No completed deliveries recorded yet.'}
            </p>
            {activeTab === 'mine' && availableOrders.length > 0 && (
              <div className="pt-2">
                <Button size="sm" variant="outline" onClick={() => setActiveTab('available')}>
                  View {availableOrders.length} Available{' '}
                  {availableOrders.length === 1 ? 'Delivery' : 'Deliveries'}
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {visibleOrders.map((ord) => {
              const hasPin =
                typeof ord.deliveryLatitude === 'number' &&
                typeof ord.deliveryLongitude === 'number';
              const isCodUnpaid =
                ord.paymentMethod === 'cash_delivery' && ord.paymentStatus !== 'paid';
              const busy = busyOrderId === ord.id;

              return (
                <article
                  key={ord.id}
                  className="bg-white border border-[#E8DDD0] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0"
                >
                  <div className="space-y-4">
                    {/* Header */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-3 border-b border-[#E8DDD0]">
                      <div className="min-w-0">
                        <p className="font-mono text-base font-bold text-[#3D2817] break-all">
                          {ord.orderReference}
                        </p>
                        <p className="text-xs text-[#82776D] mt-0.5">
                          {formatOrderStatus(ord.status)}
                          <span className="mx-1.5" aria-hidden="true">
                            ·
                          </span>
                          {ord.orderTiming === 'asap'
                            ? 'ASAP'
                            : `Scheduled ${ord.scheduledDate || ''} ${ord.scheduledTime || ''}`.trim()}
                        </p>
                      </div>
                      <div className="text-left sm:text-right shrink-0">
                        <p className="font-mono text-base font-bold text-[#3D2817] tabular-nums">
                          {formatPhp(ord.totalAmount)}
                        </p>
                        <p
                          className={`text-xs font-medium ${
                            isCodUnpaid ? 'text-[#C98A3E]' : 'text-[#5B7A43]'
                          }`}
                        >
                          {isCodUnpaid
                            ? `Collect Cash (${formatPhp(ord.totalAmount)})`
                            : `${formatPaymentMethod(ord.paymentMethod)} · ${formatPaymentStatus(ord.paymentStatus)}`}
                        </p>
                      </div>
                    </div>

                    {/* Customer & Drop-Off Info */}
                    <div className="space-y-2 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#3D2817]">{ord.customerName}</span>
                        <a
                          href={`tel:${ord.customerPhone.replace(/[^\d+]/g, '')}`}
                          className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-0 sm:h-8 px-3 rounded-lg border border-[#E8DDD0] bg-[#FAF6F0] text-xs font-medium text-[#3D2817] hover:border-[#3D2817] whitespace-nowrap shrink-0"
                        >
                          <Phone className="w-3.5 h-3.5 text-[#C98A3E]" />
                          <span className="font-mono">{ord.customerPhone}</span>
                        </a>
                      </div>

                      <div className="flex items-start gap-2 text-xs text-[#30251D]">
                        <MapPin className="w-4 h-4 text-[#C98A3E] shrink-0 mt-0.5" />
                        <span className="break-words">
                          {ord.deliveryAddress || 'Address provided on map'},{' '}
                          <strong>{ord.deliveryBarangay || 'Valencia City'}</strong>
                        </span>
                      </div>

                      {ord.specialInstructions && (
                        <p className="text-xs text-[#82776D] bg-[#FAF6F0] border border-[#E8DDD0] rounded-lg px-3 py-2 break-words">
                          <strong className="text-[#3D2817]">Note:</strong>{' '}
                          {ord.specialInstructions}
                        </p>
                      )}
                    </div>

                    {/* Dark Mode Route Map: VALCO Cafe -> Customer Drop-off */}
                    {hasPin && (
                      <div className="space-y-2">
                        <DeliveryLocationPicker
                          value={{
                            lat: ord.deliveryLatitude as number,
                            lng: ord.deliveryLongitude as number,
                          }}
                          readOnly
                          showRouteFromStore
                          heightClass="h-52 sm:h-56"
                        />
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&origin=${VALCO_STORE_LOCATION.lat},${VALCO_STORE_LOCATION.lng}&destination=${ord.deliveryLatitude},${ord.deliveryLongitude}&travelmode=driving`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center justify-center gap-2 w-full min-h-[42px] sm:min-h-0 sm:h-9 px-3 rounded-lg border border-[#E8DDD0] bg-[#FAF6F0] text-xs font-medium text-[#3D2817] hover:border-[#3D2817] transition-colors text-center"
                        >
                          <Navigation className="w-3.5 h-3.5 text-[#C98A3E] shrink-0" />
                          <span>Open Turn-by-Turn Directions from VALCO Cafe</span>
                        </a>
                      </div>
                    )}

                    {/* Order Items Summary */}
                    <div className="pt-3 border-t border-[#E8DDD0] space-y-1.5 text-xs">
                      {ord.items.map((it) => (
                        <div key={it.id} className="flex justify-between gap-2">
                          <span className="text-[#30251D] min-w-0 break-words">
                            {it.quantity} × {it.productName}
                          </span>
                          <span className="font-mono text-[#82776D] tabular-nums shrink-0">
                            {formatPhp(it.lineTotal)}
                          </span>
                        </div>
                      ))}
                      <div className="pt-1.5 border-t border-[#E8DDD0]/70 flex justify-between gap-2 text-[#82776D]">
                        <span>Subtotal + Delivery ({formatPhp(ord.deliveryFee)})</span>
                        <span className="font-mono font-semibold text-[#3D2817] tabular-nums shrink-0">
                          {formatPhp(ord.totalAmount)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Rider Action Buttons */}
                  {ord.status !== 'completed' && (
                    <div className="pt-3 border-t border-[#E8DDD0] flex flex-col sm:flex-row gap-2">
                      {!ord.riderId ? (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            className="w-full sm:flex-1"
                            disabled={busy}
                            onClick={() => void handleClaim(ord.id, false)}
                          >
                            Claim Delivery
                          </Button>
                          <Button
                            size="sm"
                            className="w-full sm:flex-1"
                            disabled={busy}
                            onClick={() => void handleClaim(ord.id, true)}
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>Claim &amp; Start</span>
                          </Button>
                        </>
                      ) : ord.status !== 'out_for_delivery' ? (
                        <Button
                          size="sm"
                          className="w-full"
                          disabled={busy}
                          onClick={() => void handleStatusChange(ord.id, 'out_for_delivery')}
                        >
                          <Truck className="w-4 h-4" />
                          <span>Start Delivery (Out for Delivery)</span>
                        </Button>
                      ) : isCodUnpaid ? (
                        <>
                          <Button
                            size="sm"
                            variant="matcha"
                            className="w-full sm:flex-1"
                            disabled={busy}
                            onClick={() => void handleStatusChange(ord.id, 'completed', true)}
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Delivered &amp; Cash Collected</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="w-full sm:w-auto"
                            disabled={busy}
                            onClick={() => void handleStatusChange(ord.id, 'completed', false)}
                          >
                            Delivered Only
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          variant="matcha"
                          className="w-full"
                          disabled={busy}
                          onClick={() => void handleStatusChange(ord.id, 'completed', false)}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Mark Delivered</span>
                        </Button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
