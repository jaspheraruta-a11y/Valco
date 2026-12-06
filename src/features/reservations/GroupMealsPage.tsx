import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, Calendar, CheckCircle2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useStore } from '../../providers/StoreProvider';
import { useCart } from '../../providers/CartProvider';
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
import { formatPhp, getTodayIsoDate } from '../../lib/utils';

export function GroupMealsPage() {
  const { data } = useStore();
  const { quickAddProduct } = useCart();

  const groupMeals = useMemo(
    () => (data?.products || []).filter((p) => p.productType === 'group_meal'),
    [data],
  );

  const [customerName, setCustomerName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [reservationDate, setReservationDate] = useState(getTodayIsoDate());
  const [arrivalTime, setArrivalTime] = useState('12:30');
  const [guestCount, setGuestCount] = useState(6);
  const [needsLongTable, setNeedsLongTable] = useState(true);
  const [preferredGroupMealId, setPreferredGroupMealId] = useState('');
  const [specialRequests, setSpecialRequests] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const handleGuestChange = (n: number) => {
    setGuestCount(n);
    if (n >= 6) setNeedsLongTable(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        reservation: { referenceCode: string };
        trackingToken?: string;
      }>('/api/reservations', {
        method: 'POST',
        body: {
          customerName,
          contactNumber,
          reservationDate,
          arrivalTime,
          guestCount,
          needsLongTable: guestCount >= 6 ? needsLongTable : false,
          preferredGroupMealId: preferredGroupMealId || undefined,
          specialRequests,
        },
      });
      setSubmittedRef(res.reservation.referenceCode);
      saveRecentOrder({
        referenceCode: res.reservation.referenceCode,
        recordType: 'reservation',
        label: `Table for ${guestCount}`,
        trackingToken: res.trackingToken,
      });
      toast.success('Reservation request submitted for staff review.');
    } catch (err: any) {
      toast.error(err.message || 'Could not submit reservation request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-14">
      {/* Header */}
      <section className="max-w-3xl">
        <p className="text-xs font-medium text-[#C98A3E]">Group Dining & Order Ahead</p>
        <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817] mt-1">
          Group Meals & Long Table Reservations
        </h1>
        <p className="text-sm sm:text-base text-[#30251D]/80 mt-4 leading-relaxed">
          Skip the waiting time when dining with barkadas, coworkers, or family. Choose a ready-to-share
          group bundle and reserve your arrival time so our kitchen prepares your table fresh.
        </p>
      </section>

      {/* Group Meal Packages */}
      <section>
        <h2 className="font-serif text-2xl font-semibold text-[#3D2817] mb-6">
          Sharing Bundles & Packages
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {groupMeals.map((pkg) => (
            <article
              key={pkg.id}
              className="bg-white border border-[#E8DDD0] rounded-2xl overflow-hidden flex flex-col"
            >
              <div className="aspect-[16/10] bg-[#EFE7DC]">
                <SafeImage
                  src={pkg.imageUrl}
                  alt={pkg.name}
                  fallbackTitle={pkg.name}
                  className="w-full h-full"
                />
              </div>
              <div className="p-4 sm:p-6 flex-1 flex flex-col">
                <div className="text-xs text-[#82776D] flex items-center gap-1.5 flex-wrap">
                  <Users className="w-3.5 h-3.5 text-[#C98A3E] shrink-0" />
                  <span>{pkg.servingSize || 'Group Bundle'}</span>
                  {pkg.isVegetarian && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#5B7A43] font-medium">Vegetarian</span>
                    </>
                  )}
                </div>
                <h3 className="font-serif text-xl font-semibold text-[#3D2817] mt-1.5">
                  {pkg.name}
                </h3>
                <p className="text-sm text-[#82776D] mt-1.5">{pkg.description}</p>

                {pkg.includedItems && pkg.includedItems.length > 0 && (
                  <ul className="mt-4 pt-4 border-t border-[#E8DDD0] space-y-1.5 text-sm text-[#30251D]/85 flex-1">
                    {pkg.includedItems.map((line, i) => (
                      <li key={i}>· {line}</li>
                    ))}
                  </ul>
                )}

                <div className="mt-6 pt-4 border-t border-[#E8DDD0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="font-mono text-lg font-semibold text-[#3D2817] tabular-nums">
                    {formatPhp(pkg.price)}
                  </span>
                  <div className="grid grid-cols-2 sm:flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full sm:w-auto"
                      onClick={() => {
                        setPreferredGroupMealId(pkg.id);
                        document
                          .getElementById('reservation-form')
                          ?.scrollIntoView({ behavior: 'smooth' });
                      }}
                    >
                      Reserve
                    </Button>
                    <Button
                      size="sm"
                      className="w-full sm:w-auto"
                      disabled={!pkg.isAvailable}
                      onClick={(e) => {
                        quickAddProduct(pkg, e.currentTarget);
                        toast.success(`Added ${pkg.name} to cart`);
                      }}
                    >
                      Add to Cart
                    </Button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Dine-In Reservation Request Form */}
      <section id="reservation-form" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-4">
          <p className="text-xs font-medium text-[#C98A3E]">Table Request</p>
          <h2 className="font-serif text-fluid-section font-semibold text-[#3D2817]">
            Request a Group Table
          </h2>
          <p className="text-sm text-[#30251D]/80 leading-relaxed">
            Let us know when your group is arriving and which group meal you prefer. Our cafe team
            will review table availability and contact you to confirm.
          </p>
          <div className="p-4 rounded-xl bg-white border border-[#E8DDD0] text-xs text-[#82776D] flex items-start gap-2.5 leading-relaxed">
            <AlertCircle className="w-4 h-4 text-[#C98A3E] shrink-0 mt-0.5" />
            <span>
              Please note that submitting a reservation request does not automatically guarantee a
              confirmed table. Confirmation is finalized once our staff approves your booking.
            </span>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-[#E8DDD0] rounded-2xl p-4 sm:p-8 min-w-0">
          {submittedRef ? (
            <div className="py-6 text-center space-y-4">
              <CheckCircle2 className="w-10 h-10 text-[#5B7A43] mx-auto" />
              <h3 className="font-serif text-2xl font-semibold text-[#3D2817]">
                Reservation Request Received
              </h3>
              <p className="text-sm text-[#82776D] max-w-md mx-auto">
                Reference Code:{' '}
                <strong className="font-mono text-[#3D2817]">{submittedRef}</strong>. Our team
                will review your preferred time and contact you via{' '}
                <strong className="text-[#3D2817]">{contactNumber}</strong> to confirm your table.
              </p>
              <div className="flex flex-wrap justify-center gap-3 pt-1">
                <Link to={`/track/${submittedRef}`}>
                  <Button>Track Reservation Status</Button>
                </Link>
                <Button variant="outline" onClick={() => setSubmittedRef(null)}>
                  Submit Another Request
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <FieldLabel required htmlFor="res-name">
                    Customer Name
                  </FieldLabel>
                  <Input
                    id="res-name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Full name"
                    required
                  />
                </div>
                <div>
                  <FieldLabel required htmlFor="res-phone">
                    Contact Number
                  </FieldLabel>
                  <Input
                    id="res-phone"
                    type="tel"
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    placeholder="0917 123 4567"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <FieldLabel required htmlFor="res-date">
                    Date
                  </FieldLabel>
                  <Input
                    id="res-date"
                    type="date"
                    min={getTodayIsoDate()}
                    value={reservationDate}
                    onChange={(e) => setReservationDate(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <FieldLabel required htmlFor="res-time">
                    Arrival Time
                  </FieldLabel>
                  <Input
                    id="res-time"
                    type="time"
                    value={arrivalTime}
                    onChange={(e) => setArrivalTime(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <FieldLabel required htmlFor="res-guests">
                    Number of Guests
                  </FieldLabel>
                  <Input
                    id="res-guests"
                    type="number"
                    min={1}
                    max={40}
                    value={guestCount}
                    onChange={(e) => handleGuestChange(Number(e.target.value) || 1)}
                    required
                  />
                </div>
              </div>

              {guestCount >= 6 && (
                <div className="p-4 rounded-xl bg-[#FAF6F0] border border-[#C98A3E]/50 flex items-start gap-3">
                  <input
                    id="long-table"
                    type="checkbox"
                    checked={needsLongTable}
                    onChange={(e) => setNeedsLongTable(e.target.checked)}
                    className="mt-1 h-4 w-4 accent-[#3D2817]"
                  />
                  <label htmlFor="long-table" className="text-sm text-[#3D2817] cursor-pointer">
                    <span className="font-semibold block">
                      Need the Long Table? Let us know so we can prepare your space.
                    </span>
                    <span className="text-xs text-[#82776D]">
                      Recommended for groups of 6 or more guests.
                    </span>
                  </label>
                </div>
              )}

              <div>
                <FieldLabel htmlFor="res-meal">Preferred Group Meal (optional)</FieldLabel>
                <Select
                  id="res-meal"
                  value={preferredGroupMealId}
                  onChange={(e) => setPreferredGroupMealId(e.target.value)}
                >
                  <option value="">We’ll order from the menu at the cafe</option>
                  {groupMeals.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} — {formatPhp(m.price)} ({m.servingSize})
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <FieldLabel htmlFor="res-notes">Special Requests</FieldLabel>
                <Textarea
                  id="res-notes"
                  rows={3}
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                  placeholder="High chairs, dietary notes, birthday setup, or preferred drink flavors…"
                />
              </div>

              <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                <Calendar className="w-4 h-4" />
                <span>{submitting ? 'Submitting Request…' : 'Submit Reservation Request'}</span>
              </Button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
