import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, CheckCircle2, Minus, Plus, Info } from 'lucide-react';
import { toast } from 'sonner';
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
import { formatPhp, getTomorrowIsoDate } from '../../lib/utils';

export function PartyPlattersPage() {
  const { data } = useStore();
  const settings = data?.settings;
  const leadHours = settings?.platterLeadTimeHours || 24;
  const downpaymentPct = settings?.platterDownpaymentPercent ?? 50;

  const platterCategories = useMemo(
    () => (data?.categories || []).filter((c) => c.sectionType === 'party_platter'),
    [data],
  );
  const platters = useMemo(
    () => (data?.products || []).filter((p) => p.productType === 'party_platter'),
    [data],
  );
  const activeZones = useMemo(
    () => (data?.deliveryZones || []).filter((z) => z.isActive),
    [data],
  );

  const [activeCategory, setActiveCategory] = useState('all');
  const [quantities, setQuantities] = useState<Record<string, number>>({});

  // Advance order form
  const [customerName, setCustomerName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [fulfillmentType, setFulfillmentType] = useState<'pickup' | 'delivery'>('pickup');
  const [deliveryBarangay, setDeliveryBarangay] = useState(activeZones[0]?.barangay || '');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [preferredDate, setPreferredDate] = useState(getTomorrowIsoDate(leadHours + 2));
  const [preferredTime, setPreferredTime] = useState('12:00');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedOrder, setSubmittedOrder] = useState<any | null>(null);

  const filteredPlatters = useMemo(() => {
    if (activeCategory === 'all') return platters;
    return platters.filter((p) => p.categorySlug === activeCategory);
  }, [platters, activeCategory]);

  const selectedItems = useMemo(() => {
    return platters
      .filter((p) => (quantities[p.id] || 0) > 0)
      .map((p) => ({
        product: p,
        quantity: quantities[p.id] || 0,
        lineTotal: p.price * (quantities[p.id] || 0),
      }));
  }, [platters, quantities]);

  const subtotal = useMemo(
    () => selectedItems.reduce((acc, i) => acc + i.lineTotal, 0),
    [selectedItems],
  );
  const selectedZone = activeZones.find((z) => z.barangay === deliveryBarangay);
  const deliveryFee =
    fulfillmentType === 'delivery'
      ? selectedZone?.fee ?? settings?.defaultDeliveryFee ?? 50
      : 0;
  const totalAmount = subtotal + deliveryFee;
  const downpaymentAmount = Math.round((totalAmount * downpaymentPct) / 100);

  const setQty = (id: string, next: number) => {
    setQuantities((prev) => ({ ...prev, [id]: Math.max(0, Math.min(20, next)) }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedItems.length === 0) {
      toast.error('Please select at least one party platter tray first.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ platterOrder: any; trackingToken?: string }>(
        '/api/party-platter-orders',
        {
        method: 'POST',
        body: {
          customerName,
          contactNumber,
          fulfillmentType,
          deliveryAddress: fulfillmentType === 'delivery' ? deliveryAddress : undefined,
          deliveryBarangay: fulfillmentType === 'delivery' ? deliveryBarangay : undefined,
          preferredDate,
          preferredTime,
          specialInstructions,
          items: selectedItems.map((it) => ({
            productId: it.product.id,
            quantity: it.quantity,
          })),
        },
      });
      setSubmittedOrder(res.platterOrder);
      if (res.platterOrder?.referenceCode) {
        saveRecentOrder({
          referenceCode: res.platterOrder.referenceCode,
          recordType: 'party_platter',
          label: 'Party platter order',
          totalAmount: res.platterOrder.totalAmount,
          trackingToken: res.trackingToken,
        });
      }
      setQuantities({});
      toast.success('Advance party platter request received!');
    } catch (err: any) {
      toast.error(err.message || 'Could not submit party platter order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-12">
      {/* Hero Banner */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center">
          <p className="text-xs font-medium text-[#C98A3E]">
            Advance Ordering · Good for 8–10 Persons per Tray
          </p>
          <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817] mt-1">
            Party Platters for Every Gathering
          </h1>
          <p className="text-sm sm:text-base text-[#30251D]/80 mt-4 leading-relaxed">
            Generous celebration trays ranging from ₱450–₱900 (indicative prices) freshly cooked
            for birthdays, family lunches, office meetings, and reunions.
          </p>
          <div className="mt-5 p-4 rounded-xl bg-white border border-[#E8DDD0] text-sm text-[#30251D] flex items-start gap-3">
            <Info className="w-4 h-4 text-[#C98A3E] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-medium text-[#3D2817]">
                Advance orders are highly encouraged. Availability may vary.
              </p>
              <p className="text-xs text-[#82776D] mt-1">
                Minimum lead time: {leadHours} hours advance notice · Estimated downpayment:{' '}
                {downpaymentPct}% upon staff approval.
              </p>
            </div>
          </div>
        </div>
        <div className="lg:col-span-6">
          <div className="aspect-[16/10] lg:h-full rounded-2xl overflow-hidden border border-[#E8DDD0] bg-[#EFE7DC]">
            <SafeImage
              src="/src/assets/images/platter_feast_spread_1796299327188.jpg"
              alt="VALCO Cafe Party Platters including Bistek Tagalog, Glazed Chicken, and Pancit Canton"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Zero-Scroll Category Filter */}
      <nav aria-label="Party platter categories">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <button
            type="button"
            aria-pressed={activeCategory === 'all'}
            onClick={() => setActiveCategory('all')}
            className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-colors touch-manipulation ${
              activeCategory === 'all'
                ? 'bg-[#3D2817] border-[#3D2817] text-[#FAF6F0] shadow-sm'
                : 'bg-white border-[#E8DDD0] text-[#3D2817] hover:border-[#C98A3E]'
            }`}
          >
            All Platters
          </button>
          {platterCategories.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={activeCategory === c.slug}
              onClick={() => setActiveCategory(c.slug)}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-colors truncate touch-manipulation ${
                activeCategory === c.slug
                  ? 'bg-[#3D2817] border-[#3D2817] text-[#FAF6F0] shadow-sm'
                  : 'bg-white border-[#E8DDD0] text-[#3D2817] hover:border-[#C98A3E]'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </nav>

      {/* Platter Selection + Advance Order Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Platter Grid */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-5">
          {filteredPlatters.map((platter) => {
            const qty = quantities[platter.id] || 0;
            return (
              <article
                key={platter.id}
                className={`bg-white border rounded-xl overflow-hidden flex flex-col ${
                  qty > 0 ? 'border-[#3D2817]' : 'border-[#E8DDD0]'
                } ${!platter.isAvailable ? 'opacity-65' : ''}`}
              >
                <div className="aspect-[16/10] bg-[#EFE7DC]">
                  <SafeImage
                    src={platter.imageUrl}
                    alt={platter.name}
                    fallbackTitle={platter.name}
                    className="w-full h-full"
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col">
                  <div className="text-xs text-[#82776D] flex items-center gap-1.5 flex-wrap">
                    <span>{platter.categoryName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{platter.servingSize || '8–10 persons'}</span>
                    {!platter.isAvailable && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#A63A2B] font-semibold">
                          Temporarily Unavailable
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="font-serif text-lg font-semibold text-[#3D2817] mt-1">
                    {platter.name}
                  </h3>
                  <p className="text-xs text-[#82776D] mt-1.5 flex-1 leading-relaxed">
                    {platter.description}
                  </p>
                  <div className="mt-4 pt-3 border-t border-[#E8DDD0] flex flex-wrap items-center justify-between gap-2.5">
                    <span className="font-mono text-base font-semibold text-[#3D2817] tabular-nums">
                      {formatPhp(platter.price)}
                    </span>
                    {platter.isAvailable ? (
                      qty === 0 ? (
                        <Button size="sm" variant="outline" onClick={() => setQty(platter.id, 1)}>
                          + Select Tray
                        </Button>
                      ) : (
                        <div className="inline-flex items-center border border-[#3D2817] rounded-lg bg-[#FAF6F0]">
                          <button
                            type="button"
                            onClick={() => setQty(platter.id, qty - 1)}
                            aria-label="Decrease trays"
                            className="w-9 h-9 flex items-center justify-center text-[#3D2817] touch-manipulation"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-8 text-center font-mono text-xs font-semibold tabular-nums">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => setQty(platter.id, qty + 1)}
                            aria-label="Increase trays"
                            className="w-9 h-9 flex items-center justify-center text-[#3D2817] touch-manipulation"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )
                    ) : (
                      <span className="text-xs text-[#A63A2B] font-medium">Unavailable</span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Dedicated Advance Order Form */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 bg-white border border-[#E8DDD0] rounded-2xl p-4 sm:p-6 space-y-5 min-w-0">
          {submittedOrder ? (
            <div className="py-4 space-y-4">
              <div className="text-center space-y-2">
                <CheckCircle2 className="w-10 h-10 text-[#5B7A43] mx-auto" />
                <h2 className="font-serif text-2xl font-semibold text-[#3D2817]">
                  Platter Request Received
                </h2>
                <p className="text-sm text-[#82776D]">
                  Reference:{' '}
                  <strong className="font-mono text-[#3D2817]">
                    {submittedOrder.referenceCode}
                  </strong>
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] space-y-2 text-xs">
                <div className="flex justify-between text-[#82776D]">
                  <span>Platters Subtotal</span>
                  <span className="font-mono tabular-nums text-[#30251D]">
                    {formatPhp(
                      typeof submittedOrder.subtotal === 'number'
                        ? submittedOrder.subtotal
                        : Math.max(
                            0,
                            Number(submittedOrder.totalAmount || 0) -
                              Number(submittedOrder.deliveryFee || 0),
                          ),
                    )}
                  </span>
                </div>
                <div className="flex justify-between text-[#82776D]">
                  <span>
                    {submittedOrder.fulfillmentType === 'delivery'
                      ? `Delivery Fee (${submittedOrder.deliveryBarangay || 'Valencia City'})`
                      : 'Store Pickup'}
                  </span>
                  <span className="font-mono tabular-nums text-[#30251D]">
                    {submittedOrder.fulfillmentType === 'delivery'
                      ? formatPhp(submittedOrder.deliveryFee || 0)
                      : 'Free (₱0)'}
                  </span>
                </div>
                <div className="flex justify-between text-[#82776D]">
                  <span>Service Fee</span>
                  <span className="font-mono tabular-nums text-[#30251D]">₱0</span>
                </div>
                <div className="pt-2 border-t border-[#E8DDD0] flex justify-between text-sm font-semibold text-[#3D2817]">
                  <span>Estimated Total</span>
                  <span className="font-mono tabular-nums">
                    {formatPhp(submittedOrder.totalAmount)}
                  </span>
                </div>
                <div className="pt-2 border-t border-[#E8DDD0]/70 space-y-1">
                  <div className="flex justify-between text-[#3D2817]">
                    <span>Required Downpayment (upon approval)</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatPhp(submittedOrder.downpaymentRequired)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#82776D]">
                    <span>Remaining Balance (on fulfillment)</span>
                    <span className="font-mono tabular-nums">
                      {formatPhp(
                        Math.max(
                          0,
                          Number(submittedOrder.totalAmount || 0) -
                            Number(submittedOrder.downpaymentRequired || 0),
                        ),
                      )}
                    </span>
                  </div>
                </div>
              </div>
              <p className="text-xs text-[#82776D] text-center">
                Our kitchen team will verify ingredient availability for{' '}
                {submittedOrder.preferredDate} and contact you to finalize your order.
              </p>
              <div className="flex flex-wrap justify-center gap-3 pt-1">
                <Link to={`/track/${submittedOrder.referenceCode}`}>
                  <Button>Track Platter Status</Button>
                </Link>
                <Button variant="outline" onClick={() => setSubmittedOrder(null)}>
                  Place Another Request
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#3D2817]">
                  Advance Platter Order Form
                </h2>
                <p className="text-xs text-[#82776D] mt-0.5">
                  Separate from same-day menu cart · Requires {leadHours}h advance notice
                </p>
              </div>

              {/* Selected trays summary & full cost breakdown */}
              <div className="p-4 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] space-y-2">
                {selectedItems.length === 0 ? (
                  <p className="text-xs text-[#82776D]">
                    Select one or more party platter trays on the left to build your order.
                  </p>
                ) : (
                  <>
                    {selectedItems.map((it) => (
                      <div key={it.product.id} className="flex justify-between gap-2 text-xs">
                        <div>
                          <span className="font-medium text-[#3D2817]">
                            {it.quantity} × {it.product.name}
                          </span>
                          {it.quantity > 1 && (
                            <span className="text-[11px] text-[#82776D] ml-1.5 font-mono">
                              ({formatPhp(it.product.price)}/tray)
                            </span>
                          )}
                        </div>
                        <span className="font-mono tabular-nums shrink-0">
                          {formatPhp(it.lineTotal)}
                        </span>
                      </div>
                    ))}
                    <div className="pt-2.5 mt-1 border-t border-[#E8DDD0] space-y-1.5 text-xs">
                      <div className="flex justify-between text-[#82776D]">
                        <span>Platters Subtotal</span>
                        <span className="font-mono tabular-nums text-[#30251D]">
                          {formatPhp(subtotal)}
                        </span>
                      </div>
                      <div className="flex justify-between text-[#82776D]">
                        <span>
                          {fulfillmentType === 'delivery'
                            ? `Delivery Fee (${deliveryBarangay || 'Valencia City'})`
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
                    </div>
                    <div className="pt-2 border-t border-[#E8DDD0] flex justify-between text-sm font-semibold text-[#3D2817]">
                      <span>Estimated Total</span>
                      <span className="font-mono tabular-nums">{formatPhp(totalAmount)}</span>
                    </div>
                    <div className="pt-2 border-t border-[#E8DDD0]/70 space-y-1 text-[11px]">
                      <div className="flex justify-between text-[#3D2817]">
                        <span>Required Downpayment ({downpaymentPct}% upon approval)</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {formatPhp(downpaymentAmount)}
                        </span>
                      </div>
                      <div className="flex justify-between text-[#82776D]">
                        <span>Remaining Balance (on fulfillment)</span>
                        <span className="font-mono tabular-nums">
                          {formatPhp(Math.max(0, totalAmount - downpaymentAmount))}
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <FieldLabel required htmlFor="plt-name">
                    Full Name
                  </FieldLabel>
                  <Input
                    id="plt-name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <FieldLabel required htmlFor="plt-phone">
                    Contact Number
                  </FieldLabel>
                  <Input
                    id="plt-phone"
                    type="tel"
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div>
                <FieldLabel required>Fulfillment</FieldLabel>
                <div className="grid grid-cols-2 gap-2">
                  {(['pickup', 'delivery'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setFulfillmentType(mode)}
                      className={`h-10 rounded-lg border text-sm font-medium capitalize ${
                        fulfillmentType === mode
                          ? 'border-[#3D2817] bg-[#FAF6F0] text-[#3D2817]'
                          : 'border-[#E8DDD0] bg-white text-[#82776D]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              {fulfillmentType === 'delivery' && (
                <div className="space-y-3">
                  <div>
                    <FieldLabel required htmlFor="plt-brgy">
                      Valencia City Barangay
                    </FieldLabel>
                    <Select
                      id="plt-brgy"
                      value={deliveryBarangay}
                      onChange={(e) => setDeliveryBarangay(e.target.value)}
                      required
                    >
                      <option value="">Select barangay…</option>
                      {activeZones.map((z) => (
                        <option key={z.id} value={z.barangay}>
                          {z.barangay} ({formatPhp(z.fee)})
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <FieldLabel required htmlFor="plt-addr">
                      Delivery Address
                    </FieldLabel>
                    <Input
                      id="plt-addr"
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Complete street address & landmark"
                      required
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <FieldLabel required htmlFor="plt-date">
                    Preferred Date
                  </FieldLabel>
                  <Input
                    id="plt-date"
                    type="date"
                    min={getTomorrowIsoDate(leadHours)}
                    value={preferredDate}
                    onChange={(e) => setPreferredDate(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <FieldLabel required htmlFor="plt-time">
                    Preferred Time
                  </FieldLabel>
                  <Input
                    id="plt-time"
                    type="time"
                    value={preferredTime}
                    onChange={(e) => setPreferredTime(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div>
                <FieldLabel htmlFor="plt-notes">Special Instructions</FieldLabel>
                <Textarea
                  id="plt-notes"
                  rows={2}
                  value={specialInstructions}
                  onChange={(e) => setSpecialInstructions(e.target.value)}
                  placeholder="Flavor split, spice level, celebration note…"
                />
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={submitting || selectedItems.length === 0}
              >
                <CalendarClock className="w-4 h-4" />
                <span>{submitting ? 'Submitting…' : 'Submit Advance Platter Request'}</span>
              </Button>
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}
