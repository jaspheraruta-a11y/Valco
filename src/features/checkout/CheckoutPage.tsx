import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Route,
  Store,
  Upload,
  Utensils,
  QrCode,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCart } from '../../providers/CartProvider';
import { useStore } from '../../providers/StoreProvider';
import { apiRequest } from '../../lib/api';
import { saveRecentOrder } from '../../lib/recentOrders';
import {
  Button,
  FieldLabel,
  Input,
  SafeImage,
  Select,
  Textarea,
} from '../../components/ui/primitives';
import {
  formatPaymentMethod,
  formatPaymentStatus,
  formatPhp,
  formatTime12h,
  getTodayIsoDate,
} from '../../lib/utils';
import {
  DeliveryLocationPicker,
  type LatLngPoint,
} from '../../components/map/DeliveryLocationPicker';
import {
  calculatePinDeliveryQuote,
  findNearestValenciaBarangay,
  matchZoneBarangay,
} from '../../lib/deliveryFee';

export function CheckoutPage() {
  const { items, subtotal, clearCart } = useCart();
  const { data } = useStore();

  const liveStatus = data?.liveStatus;
  const settings = data?.settings;
  const activeZones = useMemo(
    () => (data?.deliveryZones || []).filter((z) => z.isActive),
    [data],
  );
  const activeZonesRef = useRef(activeZones);
  activeZonesRef.current = activeZones;

  const [fulfillmentType, setFulfillmentType] = useState<'pickup' | 'delivery' | 'dine_in'>(
    'pickup',
  );
  const canAsapForSelected = liveStatus?.canOrderAsap[fulfillmentType] ?? false;

  const [orderTiming, setOrderTiming] = useState<'asap' | 'scheduled'>(
    canAsapForSelected ? 'asap' : 'scheduled',
  );
  const [scheduledDate, setScheduledDate] = useState(getTodayIsoDate());
  const [scheduledTime, setScheduledTime] = useState('12:00');

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');

  const [deliveryBarangay, setDeliveryBarangay] = useState(activeZones[0]?.barangay || '');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryPin, setDeliveryPin] = useState<LatLngPoint | null>(null);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [detectedBarangayOption, setDetectedBarangayOption] = useState<string | null>(null);
  const [guestCount, setGuestCount] = useState(2);
  const [specialInstructions, setSpecialInstructions] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<
    'cash_pickup' | 'cash_delivery' | 'cash_dine_in' | 'qr_gcash_maya' | 'card_at_store'
  >('cash_pickup');
  const [paymentReferenceNumber, setPaymentReferenceNumber] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(
    () => `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
  );
  const [confirmedOrder, setConfirmedOrder] = useState<any | null>(null);

  // Sync default barangay once store zones finish loading
  useEffect(() => {
    if (!deliveryBarangay && activeZones.length > 0) {
      setDeliveryBarangay(activeZones[0].barangay);
    }
  }, [activeZones, deliveryBarangay]);

  // Compute the selected scheduled day's open window & auto-adjust default scheduledTime
  const scheduledDayWindow = useMemo(() => {
    if (!data?.hours?.length || !scheduledDate) return null;
    const [y, m, d] = scheduledDate.split('-').map(Number);
    if (!y || !m || !d) return null;
    const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const row = data.hours.find((h) => h.dayOfWeek === dayOfWeek);
    if (!row || !row.isOpen) return { isOpen: false as const, dayName: row?.dayName || 'that day' };
    const cutoff =
      fulfillmentType === 'delivery'
        ? row.deliveryLastOrder
        : fulfillmentType === 'dine_in'
          ? row.dineInLastOrder
          : row.pickupLastOrder;
    return {
      isOpen: true as const,
      dayName: row.dayName,
      openTime: row.openTime,
      cutoffTime: cutoff,
    };
  }, [data?.hours, scheduledDate, fulfillmentType]);

  useEffect(() => {
    if (!scheduledDayWindow || !scheduledDayWindow.isOpen) return;
    const toMin = (hhmm: string) => {
      const [h, m] = hhmm.split(':').map(Number);
      return (h || 0) * 60 + (m || 0);
    };
    const openMin = toMin(scheduledDayWindow.openTime);
    const cutMin = toMin(scheduledDayWindow.cutoffTime);
    const curMin = toMin(scheduledTime);
    const crossesMidnight = cutMin <= openMin;
    const valid = crossesMidnight
      ? curMin >= openMin || curMin <= cutMin
      : curMin >= openMin && curMin <= cutMin;
    if (!valid) {
      setScheduledTime(scheduledDayWindow.openTime);
    }
  }, [scheduledDayWindow, scheduledTime]);

  // Detect stale cart items (e.g., from an earlier database seed)
  const staleCartItems = useMemo(() => {
    if (!data?.products?.length) return [];
    const validProductIds = new Set(data.products.map((p) => p.id));
    return items.filter((it) => !validProductIds.has(it.productId));
  }, [data?.products, items]);

  const selectedZone = useMemo(
    () => activeZones.find((z) => z.barangay === deliveryBarangay),
    [activeZones, deliveryBarangay],
  );

  const pinDeliveryQuote = useMemo(
    () =>
      deliveryPin
        ? calculatePinDeliveryQuote(deliveryPin, settings?.defaultDeliveryFee ?? 45)
        : null,
    [deliveryPin, settings?.defaultDeliveryFee],
  );

  const pinLat = deliveryPin?.lat ?? null;
  const pinLng = deliveryPin?.lng ?? null;

  // Auto-fill Valencia City Barangay and Street Address whenever the customer drops or drags the map pin
  useEffect(() => {
    if (fulfillmentType !== 'delivery' || pinLat === null || pinLng === null) {
      setResolvingAddress(false);
      return;
    }

    let cancelled = false;
    setResolvingAddress(true);

    const applyResolvedLocation = (barangayName: string, addressLine: string) => {
      const zoneNames = activeZonesRef.current.map((z) => z.barangay);
      const matched = matchZoneBarangay(barangayName, zoneNames);
      setDeliveryBarangay(matched);
      setDetectedBarangayOption(zoneNames.includes(matched) ? null : matched);
      if (addressLine) {
        setDeliveryAddress(addressLine);
      }
    };

    apiRequest<{
      barangay: string;
      address: string;
      city: string;
      distanceKm: number;
      deliveryFee: number;
      estimatedMinutes: number;
    }>(`/api/geocode/reverse?lat=${pinLat}&lng=${pinLng}`)
      .then((res) => {
        if (cancelled) return;
        applyResolvedLocation(res.barangay, res.address);
      })
      .catch(() => {
        if (cancelled) return;
        const fallbackBrgy = findNearestValenciaBarangay({ lat: pinLat, lng: pinLng });
        applyResolvedLocation(fallbackBrgy, `${fallbackBrgy}, Valencia City, Bukidnon`);
      })
      .finally(() => {
        if (!cancelled) setResolvingAddress(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pinLat, pinLng, fulfillmentType]);

  const deliveryFee =
    fulfillmentType === 'delivery'
      ? pinDeliveryQuote
        ? pinDeliveryQuote.fee
        : selectedZone?.fee ?? settings?.defaultDeliveryFee ?? 45
      : 0;
  const grandTotal = Math.round((subtotal + deliveryFee) * 100) / 100;

  const handleFulfillmentChange = (next: 'pickup' | 'delivery' | 'dine_in') => {
    setFulfillmentType(next);
    if (next === 'pickup') setPaymentMethod('cash_pickup');
    if (next === 'delivery') {
      setPaymentMethod('cash_delivery');
      if (!deliveryBarangay && activeZones[0]) setDeliveryBarangay(activeZones[0].barangay);
    }
    if (next === 'dine_in') setPaymentMethod('cash_dine_in');

    if (!(liveStatus?.canOrderAsap[next] ?? false)) {
      setOrderTiming('scheduled');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (items.length === 0) {
      setSubmitError('Your cart is empty.');
      toast.error('Your cart is empty.');
      return;
    }
    if (staleCartItems.length > 0) {
      const msg = 'Some items in your cart are outdated. Click "Clear Cart" and re-add them from the menu.';
      setSubmitError(msg);
      toast.error(msg);
      return;
    }
    if (fulfillmentType === 'delivery' && !deliveryPin) {
      const msg = 'Please pinpoint your delivery location on the map before placing your order.';
      setSubmitError(msg);
      toast.error(msg);
      return;
    }

    const effectiveTiming = canAsapForSelected ? orderTiming : 'scheduled';

    setSubmitting(true);
    try {
      const res = await apiRequest<{ order: any; trackingToken?: string }>('/api/orders', {
        method: 'POST',
        body: {
          idempotencyKey,
          customerName,
          customerPhone,
          customerEmail,
          fulfillmentType,
          orderTiming: effectiveTiming,
          scheduledDate: effectiveTiming === 'scheduled' ? scheduledDate : undefined,
          scheduledTime: effectiveTiming === 'scheduled' ? scheduledTime : undefined,
          deliveryAddress: fulfillmentType === 'delivery' ? deliveryAddress : undefined,
          deliveryBarangay: fulfillmentType === 'delivery' ? deliveryBarangay : undefined,
          deliveryLatitude: fulfillmentType === 'delivery' ? deliveryPin?.lat : undefined,
          deliveryLongitude: fulfillmentType === 'delivery' ? deliveryPin?.lng : undefined,
          guestCount: fulfillmentType === 'dine_in' ? guestCount : undefined,
          specialInstructions,
          paymentMethod,
          paymentReferenceNumber:
            paymentMethod === 'qr_gcash_maya' ? paymentReferenceNumber : undefined,
          items: items.map((it) => ({
            productId: it.productId,
            quantity: it.quantity,
            selectedOptionIds: it.selectedModifiers.map((m) => m.optionId),
          })),
        },
      });

      // If QR payment proof file was attached, upload it immediately
      if (paymentMethod === 'qr_gcash_maya' && proofFile && res.order?.orderReference) {
        const fd = new FormData();
        fd.append('proof', proofFile);
        fd.append('phone', customerPhone);
        if (paymentReferenceNumber) fd.append('referenceNumber', paymentReferenceNumber);
        try {
          await apiRequest(`/api/orders/${res.order.orderReference}/payment-proof`, {
            method: 'POST',
            body: fd,
            isFormData: true,
          });
        } catch (uploadErr: any) {
          toast.error(
            `Order placed, but payment receipt upload failed: ${uploadErr.message}. You can re-upload on the Track Order page.`,
          );
        }
      }

      if (res.order?.orderReference) {
        saveRecentOrder({
          referenceCode: res.order.orderReference,
          recordType: 'order',
          label: `${fulfillmentType.replace('_', ' ')} order`,
          totalAmount: res.order.totalAmount,
          trackingToken: res.trackingToken,
        });
      }

      clearCart();
      setConfirmedOrder(res.order);
      setIdempotencyKey(`chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
      toast.success(`Order ${res.order.orderReference} received!`);
    } catch (err: any) {
      const message = err?.message || 'Unable to submit order. Please check your details and try again.';
      setSubmitError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedOrder) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <div className="bg-white border border-[#E8DDD0] rounded-2xl p-5 sm:p-10">
          <div className="flex items-center gap-3 text-[#5B7A43]">
            <CheckCircle2 className="w-7 h-7 shrink-0" />
            <span className="text-sm font-semibold">Order Received</span>
          </div>

          <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817] mt-3 break-words">
            Thank you, {confirmedOrder.customerName}!
          </h1>
          <p className="text-sm text-[#82776D] mt-2">
            Keep your unique reference code below to track your order status anytime.
          </p>

          <div className="mt-6 p-4 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-[#82776D]">Order Reference</p>
              <p className="font-mono text-lg sm:text-xl font-bold text-[#3D2817] tracking-wide break-all">
                {confirmedOrder.orderReference}
              </p>
            </div>
            <div className="sm:text-right shrink-0">
              <p className="text-xs text-[#82776D]">Estimated Prep Time</p>
              <p className="font-mono text-sm font-semibold text-[#3D2817]">
                ~{confirmedOrder.estimatedPrepMinutes || 20} mins
              </p>
            </div>
          </div>

          <dl className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm border-y border-[#E8DDD0] py-5">
            <div>
              <dt className="text-xs text-[#82776D]">Fulfillment</dt>
              <dd className="font-medium text-[#3D2817] capitalize mt-0.5">
                {confirmedOrder.fulfillmentType.replace('_', ' ')} (
                {confirmedOrder.orderTiming === 'asap'
                  ? 'ASAP'
                  : `${confirmedOrder.scheduledDate} at ${confirmedOrder.scheduledTime}`}
                )
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#82776D]">Payment Status</dt>
              <dd className="font-medium text-[#3D2817] mt-0.5">
                {formatPaymentMethod(confirmedOrder.paymentMethod)} ·{' '}
                <span className="text-[#C98A3E]">
                  {formatPaymentStatus(confirmedOrder.paymentStatus)}
                </span>
              </dd>
            </div>
          </dl>

          {confirmedOrder.fulfillmentType === 'dine_in' && (
            <p className="mt-4 text-xs text-[#82776D] bg-[#FAF6F0] p-3 rounded-lg border border-[#E8DDD0]">
              Note: Submitting a dine-in order does not automatically confirm a reserved table. Our
              team will coordinate seating availability upon confirmation.
            </p>
          )}

          <div className="mt-6 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#82776D]">
              Order Summary
            </h3>
            {(confirmedOrder.items || []).map((it: any, idx: number) => (
              <div key={idx} className="flex items-start justify-between gap-4 text-sm">
                <div>
                  <span className="font-medium text-[#3D2817]">
                    {it.quantity} × {it.productName}
                  </span>
                  {it.quantity > 1 && typeof it.unitPrice === 'number' && (
                    <span className="text-xs text-[#82776D] ml-1.5 font-mono">
                      ({formatPhp(it.unitPrice)} each)
                    </span>
                  )}
                  {it.modifiers?.length > 0 && (
                    <p className="text-xs text-[#82776D]">
                      {it.modifiers
                        .map((m: any) =>
                          Number(m.priceDelta) > 0
                            ? `${m.optionName} (+${formatPhp(m.priceDelta)})`
                            : m.optionName,
                        )
                        .join(' · ')}
                    </p>
                  )}
                </div>
                <span className="font-mono tabular-nums text-[#3D2817] shrink-0">
                  {formatPhp(it.lineTotal)}
                </span>
              </div>
            ))}
            <div className="pt-3 mt-3 border-t border-[#E8DDD0] space-y-1.5 text-sm">
              <div className="flex justify-between text-[#82776D]">
                <span>Items Subtotal</span>
                <span className="font-mono tabular-nums text-[#30251D]">
                  {formatPhp(
                    typeof confirmedOrder.subtotal === 'number'
                      ? confirmedOrder.subtotal
                      : (confirmedOrder.items || []).reduce(
                          (acc: number, it: any) => acc + Number(it.lineTotal || 0),
                          0,
                        ),
                  )}
                </span>
              </div>
              <div className="flex justify-between text-[#82776D]">
                <span>
                  {confirmedOrder.fulfillmentType === 'delivery'
                    ? `Delivery Fee (${confirmedOrder.deliveryBarangay || 'Valencia City'})`
                    : confirmedOrder.fulfillmentType === 'dine_in'
                      ? 'Dine-In Service'
                      : 'Store Pickup'}
                </span>
                <span className="font-mono tabular-nums text-[#30251D]">
                  {confirmedOrder.fulfillmentType === 'delivery'
                    ? formatPhp(confirmedOrder.deliveryFee || 0)
                    : 'Free (₱0)'}
                </span>
              </div>
              <div className="flex justify-between text-[#82776D]">
                <span>Service Fee</span>
                <span className="font-mono tabular-nums text-[#30251D]">₱0</span>
              </div>
              <div className="pt-2.5 mt-1 border-t border-[#E8DDD0] flex justify-between font-semibold text-base text-[#3D2817]">
                <span>Total Amount</span>
                <span className="font-mono tabular-nums">
                  {formatPhp(confirmedOrder.totalAmount)}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-col sm:flex-row sm:flex-wrap gap-3">
            <Link to={`/track/${confirmedOrder.orderReference}`} className="w-full sm:w-auto">
              <Button className="w-full sm:w-auto">Track Order Status</Button>
            </Link>
            <Link to="/menu" className="w-full sm:w-auto">
              <Button variant="outline" className="w-full sm:w-auto">
                Back to Menu
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center">
        <h1 className="font-serif text-3xl font-semibold text-[#3D2817]">Your cart is empty</h1>
        <p className="text-sm text-[#82776D] mt-2 mb-6">
          Add meals or drinks from our menu before checking out.
        </p>
        <Link to="/menu">
          <Button>Explore Menu</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      <div className="mb-6 sm:mb-8">
        <p className="text-xs font-medium text-[#C98A3E]">VALCO Online Ordering</p>
        <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817] mt-1">
          Checkout
        </h1>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Left: Customer, Fulfillment, Payment */}
        <div className="lg:col-span-7 space-y-5 sm:space-y-6 min-w-0">
          {/* 1. Fulfillment Method */}
          <section className="bg-white border border-[#E8DDD0] rounded-2xl p-4 sm:p-6 space-y-5">
            <h2 className="font-serif text-xl font-semibold text-[#3D2817]">
              1. Fulfillment Method
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { id: 'pickup', label: 'Pickup / Take-out', icon: Store, disabled: false },
                {
                  id: 'delivery',
                  label: 'Delivery (Valencia City)',
                  icon: MapPin,
                  disabled: settings ? !settings.isDeliveryEnabled : false,
                },
                { id: 'dine_in', label: 'Dine-In', icon: Utensils, disabled: false },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = fulfillmentType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={opt.disabled}
                    onClick={() => handleFulfillmentChange(opt.id as any)}
                    className={`p-3.5 rounded-xl border text-left transition-colors min-h-[60px] touch-manipulation ${
                      opt.disabled
                        ? 'opacity-50 cursor-not-allowed border-[#E8DDD0] bg-[#FAF6F0]'
                        : active
                          ? 'border-[#3D2817] bg-[#FAF6F0] text-[#3D2817]'
                          : 'border-[#E8DDD0] bg-white hover:border-[#C98A3E]'
                    }`}
                  >
                    <Icon className="w-4 h-4 text-[#C98A3E] mb-1.5" />
                    <span className="block text-sm font-semibold">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Timing: ASAP vs Scheduled */}
            <div className="pt-2 space-y-3">
              <FieldLabel>When would you like your order?</FieldLabel>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={!canAsapForSelected}
                  onClick={() => setOrderTiming('asap')}
                  className={`p-3 rounded-lg border text-sm font-medium text-left ${
                    !canAsapForSelected
                      ? 'border-[#E8DDD0] bg-[#FAF6F0] text-[#82776D] cursor-not-allowed'
                      : orderTiming === 'asap'
                        ? 'border-[#3D2817] bg-[#FAF6F0] text-[#3D2817]'
                        : 'border-[#E8DDD0] bg-white'
                  }`}
                >
                  <span className="block">Order ASAP</span>
                  <span className="text-xs font-normal text-[#82776D]">
                    {canAsapForSelected
                      ? `Est. ${settings?.estimatedPrepMinutes || 20} mins`
                      : 'Outside same-day window'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setOrderTiming('scheduled')}
                  className={`p-3 rounded-lg border text-sm font-medium text-left ${
                    orderTiming === 'scheduled' || !canAsapForSelected
                      ? 'border-[#3D2817] bg-[#FAF6F0] text-[#3D2817]'
                      : 'border-[#E8DDD0] bg-white'
                  }`}
                >
                  <span className="block">Schedule Advance Order</span>
                  <span className="text-xs font-normal text-[#82776D]">
                    Pick date & time
                  </span>
                </button>
              </div>

              {(orderTiming === 'scheduled' || !canAsapForSelected) && (
                <div className="space-y-2.5 pt-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <FieldLabel required htmlFor="sched-date">
                        Preferred Date
                      </FieldLabel>
                      <Input
                        id="sched-date"
                        type="date"
                        min={getTodayIsoDate()}
                        value={scheduledDate}
                        onChange={(e) => setScheduledDate(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <FieldLabel required htmlFor="sched-time">
                        Preferred Time (PHT)
                      </FieldLabel>
                      <Input
                        id="sched-time"
                        type="time"
                        value={scheduledTime}
                        onChange={(e) => setScheduledTime(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  {scheduledDayWindow && (
                    <p className="text-xs text-[#82776D]">
                      {scheduledDayWindow.isOpen
                        ? `${scheduledDayWindow.dayName} ${fulfillmentType.replace('_', ' ')} hours: ${formatTime12h(scheduledDayWindow.openTime)} – ${formatTime12h(scheduledDayWindow.cutoffTime)}`
                        : `VALCO Cafe is closed on ${scheduledDayWindow.dayName}s. Please pick another date.`}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Fulfillment-specific fields */}
            {fulfillmentType === 'delivery' && (
              <div className="space-y-4 pt-4 border-t border-[#E8DDD0]">
                <div>
                  <FieldLabel required>Pin Delivery Location on Map</FieldLabel>
                  <DeliveryLocationPicker
                    value={deliveryPin}
                    onChange={setDeliveryPin}
                    barangay={deliveryBarangay}
                    showRouteFromStore
                    hideRouteSummary
                  />
                </div>

                {pinDeliveryQuote ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C98A3E]/35 bg-[#FAF6F0] px-4 py-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Route className="w-4 h-4 text-[#C98A3E] shrink-0" />
                      <div className="text-xs">
                        <p className="font-semibold text-[#3D2817]">
                          VALCO Cafe → {deliveryBarangay || 'Pinned Drop-off'}
                        </p>
                        <p className="text-[#82776D] mt-0.5">
                          ~{pinDeliveryQuote.estimatedRoadKm.toFixed(1)} km · Est. ~
                          {pinDeliveryQuote.estimatedMinutes} mins delivery
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-[#82776D]">Auto-Calculated Fee</p>
                      <p className="font-mono text-base font-bold text-[#3D2817] tabular-nums">
                        {formatPhp(pinDeliveryQuote.fee)}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[#82776D] bg-[#FAF6F0] px-3.5 py-2.5 rounded-lg border border-[#E8DDD0]">
                    Drop a pin on the map or tap <strong>Use My Location</strong> to auto-fill your
                    Valencia City barangay, street address, and distance-based delivery fee.
                  </p>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel required htmlFor="barangay">
                      Valencia City Barangay
                    </FieldLabel>
                    {resolvingAddress && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#C98A3E] font-medium mb-1.5">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Detecting from pin…
                      </span>
                    )}
                  </div>
                  <Select
                    id="barangay"
                    value={deliveryBarangay}
                    onChange={(e) => setDeliveryBarangay(e.target.value)}
                    required
                  >
                    <option value="">Select barangay…</option>
                    {detectedBarangayOption &&
                      !activeZones.some((z) => z.barangay === detectedBarangayOption) && (
                        <option value={detectedBarangayOption}>
                          {detectedBarangayOption} (Pinned Location)
                        </option>
                      )}
                    {activeZones.map((z) => (
                      <option key={z.id} value={z.barangay}>
                        {pinDeliveryQuote
                          ? z.barangay
                          : `${z.barangay} — from ${formatPhp(z.fee)} (~${z.estimatedMinutes} mins)`}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <FieldLabel required htmlFor="address">
                    Complete Street / House / Purok Address
                  </FieldLabel>
                  <Input
                    id="address"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="House no., street, purok, subdivision (auto-filled from pin)"
                    required
                  />
                  {deliveryPin && (
                    <p className="text-[11px] text-[#82776D] mt-1">
                      Auto-filled from your map pin — feel free to add house number, gate color, or
                      landmark.
                    </p>
                  )}
                </div>
              </div>
            )}

            {fulfillmentType === 'dine_in' && (
              <div className="space-y-4 pt-4 border-t border-[#E8DDD0]">
                <div>
                  <FieldLabel required htmlFor="guest-count">
                    Number of Guests
                  </FieldLabel>
                  <Input
                    id="guest-count"
                    type="number"
                    min={1}
                    max={40}
                    value={guestCount}
                    onChange={(e) => setGuestCount(Number(e.target.value) || 1)}
                    required
                  />
                </div>
                <div className="flex items-start gap-2.5 text-xs text-[#82776D] bg-[#FAF6F0] p-3.5 rounded-lg border border-[#E8DDD0]">
                  <AlertCircle className="w-4 h-4 text-[#C98A3E] shrink-0 mt-0.5" />
                  <span>
                    Submitting a dine-in order does not automatically guarantee a confirmed table.
                    For groups of 6+, consider our dedicated{' '}
                    <Link to="/group-meals" className="underline text-[#3D2817] font-medium">
                      Group Meals & Long Table Reservation
                    </Link>{' '}
                    page.
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* 2. Customer Contact Details */}
          <section className="bg-white border border-[#E8DDD0] rounded-2xl p-4 sm:p-6 space-y-4">
            <h2 className="font-serif text-xl font-semibold text-[#3D2817]">
              2. Your Details
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel required htmlFor="cust-name">
                  Full Name
                </FieldLabel>
                <Input
                  id="cust-name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Juan Dela Cruz"
                  required
                />
              </div>
              <div>
                <FieldLabel required htmlFor="cust-phone">
                  Mobile Number
                </FieldLabel>
                <Input
                  id="cust-phone"
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="0917 123 4567"
                  required
                />
              </div>
            </div>
            <div>
              <FieldLabel htmlFor="cust-email">Email Address (optional)</FieldLabel>
              <Input
                id="cust-email"
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>
            <div>
              <FieldLabel htmlFor="special-notes">Special Instructions</FieldLabel>
              <Textarea
                id="special-notes"
                rows={2}
                value={specialInstructions}
                onChange={(e) => setSpecialInstructions(e.target.value)}
                placeholder="Allergies, utensils needed, less ice, gate instructions…"
              />
            </div>
          </section>

          {/* 3. Payment Method */}
          <section className="bg-white border border-[#E8DDD0] rounded-2xl p-4 sm:p-6 space-y-4">
            <h2 className="font-serif text-xl font-semibold text-[#3D2817]">
              3. Payment Method
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {
                  id: 'cash_pickup',
                  label: 'Cash on Pickup',
                  show: fulfillmentType === 'pickup',
                },
                {
                  id: 'cash_delivery',
                  label: 'Cash on Delivery',
                  show: fulfillmentType === 'delivery',
                },
                {
                  id: 'cash_dine_in',
                  label: 'Cash for Dine-In',
                  show: fulfillmentType === 'dine_in',
                },
                {
                  id: 'qr_gcash_maya',
                  label: 'GCash / Maya / QRPh',
                  show: true,
                },
                {
                  id: 'card_at_store',
                  label: 'Card at Store Counter',
                  show: fulfillmentType !== 'delivery',
                },
              ]
                .filter((m) => m.show)
                .map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id as any)}
                    className={`p-3.5 rounded-xl border text-left text-sm font-medium transition-colors ${
                      paymentMethod === m.id
                        ? 'border-[#3D2817] bg-[#FAF6F0] text-[#3D2817]'
                        : 'border-[#E8DDD0] bg-white hover:border-[#C98A3E]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
            </div>

            {paymentMethod === 'qr_gcash_maya' && (
              <div className="mt-4 p-4 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] space-y-4">
                <div className="flex flex-col sm:flex-row gap-4 items-start">
                  <div className="w-36 h-36 rounded-lg bg-white border border-[#E8DDD0] flex items-center justify-center overflow-hidden shrink-0">
                    {settings?.paymentQrUrl ? (
                      <SafeImage
                        src={settings.paymentQrUrl}
                        alt="VALCO Cafe Payment QR Code"
                        className="w-full h-full object-contain p-1"
                      />
                    ) : (
                      <div className="text-center p-3">
                        <QrCode className="w-10 h-10 text-[#3D2817] mx-auto mb-1" />
                        <span className="text-[11px] text-[#82776D] leading-tight block">
                          QR Placeholder (Upload in Admin)
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="text-sm space-y-1">
                    <p className="font-semibold text-[#3D2817]">
                      Scan & Pay {formatPhp(grandTotal)}
                    </p>
                    <p className="text-xs text-[#82776D]">
                      Account Name: <strong className="text-[#30251D]">{settings?.paymentAccountName}</strong>
                    </p>
                    <p className="text-xs text-[#82776D]">
                      Account Number:{' '}
                      <strong className="font-mono text-[#30251D]">
                        {settings?.paymentAccountNumber}
                      </strong>
                    </p>
                    <p className="text-xs text-[#C98A3E] pt-1">
                      Payments are marked Pending Verification until confirmed by our staff.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <FieldLabel htmlFor="pay-ref">GCash / Maya Reference No.</FieldLabel>
                    <Input
                      id="pay-ref"
                      value={paymentReferenceNumber}
                      onChange={(e) => setPaymentReferenceNumber(e.target.value)}
                      placeholder="e.g., 1029384756"
                    />
                  </div>
                  <div className="min-w-0">
                    <FieldLabel htmlFor="pay-proof">Upload Payment Screenshot</FieldLabel>
                    <label
                      htmlFor="pay-proof"
                      className="flex items-center justify-center gap-2 h-11 px-3.5 rounded-lg border border-dashed border-[#C98A3E] bg-white text-xs font-medium text-[#3D2817] cursor-pointer hover:bg-[#FAF6F0] max-w-full overflow-hidden"
                    >
                      <Upload className="w-4 h-4 text-[#C98A3E] shrink-0" />
                      <span className="truncate min-w-0">
                        {proofFile ? proofFile.name : 'Choose JPG/PNG receipt'}
                      </span>
                      <input
                        id="pay-proof"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right: Sticky Order Summary */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 bg-white border border-[#E8DDD0] rounded-2xl p-4 sm:p-6 space-y-5 min-w-0">
          <h2 className="font-serif text-xl font-semibold text-[#3D2817]">Order Summary</h2>
          <div className="divide-y divide-[#E8DDD0]/70 max-h-80 overflow-y-auto pr-1">
            {items.map((item) => (
              <div key={item.cartKey} className="py-3 flex justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-[#3D2817]">
                    {item.quantity} × {item.productName}
                  </p>
                  {item.quantity > 1 && (
                    <p className="text-[11px] text-[#82776D] font-mono">
                      {formatPhp(item.unitPrice)} each
                    </p>
                  )}
                  {item.selectedModifiers.length > 0 && (
                    <p className="text-xs text-[#82776D] mt-0.5">
                      {item.selectedModifiers
                        .map((m) =>
                          m.priceDelta > 0
                            ? `${m.optionName} (+${formatPhp(m.priceDelta)})`
                            : m.optionName,
                        )
                        .join(' · ')}
                    </p>
                  )}
                </div>
                <span className="font-mono tabular-nums text-[#3D2817] shrink-0">
                  {formatPhp(item.unitPrice * item.quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-[#E8DDD0] space-y-2 text-sm">
            <div className="flex justify-between text-[#82776D]">
              <span>
                Items Subtotal ({items.reduce((sum, it) => sum + it.quantity, 0)}{' '}
                {items.reduce((sum, it) => sum + it.quantity, 0) === 1 ? 'item' : 'items'})
              </span>
              <span className="font-mono tabular-nums text-[#30251D]">{formatPhp(subtotal)}</span>
            </div>
            <div className="flex justify-between text-[#82776D]">
              <span>
                {fulfillmentType === 'delivery'
                  ? pinDeliveryQuote
                    ? `Delivery Fee (${deliveryBarangay || 'Valencia City'} · ${pinDeliveryQuote.estimatedRoadKm.toFixed(1)} km)`
                    : `Delivery Fee (${deliveryBarangay || 'Valencia City'})`
                  : fulfillmentType === 'dine_in'
                    ? 'Dine-In Service'
                    : 'Store Pickup'}
              </span>
              <span className="font-mono tabular-nums text-[#30251D]">
                {fulfillmentType === 'delivery' ? formatPhp(deliveryFee) : 'Free (₱0)'}
              </span>
            </div>
            <div className="flex justify-between text-[#82776D]">
              <span>Service Fee</span>
              <span className="font-mono tabular-nums text-[#30251D]">₱0</span>
            </div>
            <div className="flex justify-between text-base font-semibold text-[#3D2817] pt-2.5 border-t border-[#E8DDD0]">
              <span>Total to Pay</span>
              <span className="font-mono tabular-nums">{formatPhp(grandTotal)}</span>
            </div>
          </div>

          {staleCartItems.length > 0 && (
            <div className="p-3.5 rounded-lg bg-[#A63A2B]/10 border border-[#A63A2B]/25 text-[#A63A2B] text-xs space-y-2">
              <p className="font-medium">
                Your cart contains items from an older menu session that are no longer valid.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  clearCart();
                  setSubmitError(null);
                }}
              >
                Clear Cart &amp; Re-select Items
              </Button>
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-[#A63A2B]/10 border border-[#A63A2B]/30 text-[#A63A2B] text-xs font-medium flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          {liveStatus?.isOnlineOrderingPaused && (
            <div className="p-3 rounded-lg bg-[#A63A2B]/10 text-[#A63A2B] text-xs font-medium">
              {settings?.pauseMessage || 'Online ordering is temporarily paused.'}
            </div>
          )}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={submitting || Boolean(liveStatus?.isOnlineOrderingPaused)}
          >
            {submitting ? 'Placing Order…' : `Place Order · ${formatPhp(grandTotal)}`}
          </Button>

          <p className="text-[11px] text-[#82776D] flex items-center gap-1.5 justify-center">
            <Clock className="w-3.5 h-3.5" />
            Final prices & availability verified on our server before confirmation.
          </p>
        </aside>
      </form>
    </div>
  );
}
