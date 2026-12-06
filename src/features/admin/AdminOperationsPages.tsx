import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, Check, MapPin, Navigation } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../providers/AuthProvider';
import { useStore } from '../../providers/StoreProvider';
import { useAdminRealtime } from './AdminLayout';
import { apiRequest } from '../../lib/api';
import type {
  Category,
  CustomerRecord,
  EventInquiryRecord,
  PlatterOrderRecord,
  Product,
  ReservationRecord,
} from '../../types/cafe';
import { Button, FieldLabel, Input, SafeImage, Select } from '../../components/ui/primitives';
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

// ============================================================================
// 1. CATEGORIES MANAGEMENT
// ============================================================================
export function AdminCategoriesPage() {
  const { getFreshToken } = useAuth();
  const { refresh } = useStore();
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sectionType, setSectionType] = useState<'menu' | 'party_platter'>('menu');

  const load = useCallback(async () => {
    const token = await getFreshToken();
    const res = await apiRequest<{ categories: Category[] }>('/api/admin/catalog', { token });
    setCategories(res.categories);
  }, [getFreshToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const token = await getFreshToken();
      await apiRequest('/api/admin/categories', {
        method: 'POST',
        token,
        body: { name, description, sectionType, displayOrder: categories.length + 1, isActive: true },
      });
      setName('');
      setDescription('');
      toast.success('Category added');
      await load();
      await refresh();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const token = await getFreshToken();
      await apiRequest(`/api/admin/categories/${id}`, { method: 'DELETE', token });
      toast.success('Category deleted');
      await load();
      await refresh();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817]">Categories</h1>
        <p className="text-sm text-[#82776D] mt-1">
          Organize everyday cafe menu categories and advance party platter sections.
        </p>
      </div>

      <form
        onSubmit={handleAdd}
        className="bg-white border border-[#E8DDD0] rounded-xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
      >
        <div className="md:col-span-4">
          <FieldLabel required>Category Name</FieldLabel>
          <Input value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="md:col-span-4">
          <FieldLabel>Description</FieldLabel>
          <Input value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="md:col-span-2">
          <FieldLabel>Section</FieldLabel>
          <Select value={sectionType} onChange={(e) => setSectionType(e.target.value as any)}>
            <option value="menu">Menu</option>
            <option value="party_platter">Party Platter</option>
          </Select>
        </div>
        <div className="md:col-span-2">
          <Button type="submit" className="w-full">
            <Plus className="w-4 h-4" /> Add
          </Button>
        </div>
      </form>

      <div className="bg-white border border-[#E8DDD0] rounded-xl divide-y divide-[#E8DDD0]">
        {categories.map((c) => (
          <div key={c.id} className="p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium text-[#3D2817] break-words">
                {c.name}{' '}
                <span className="text-xs text-[#82776D] font-normal">
                  · {c.sectionType === 'party_platter' ? 'Party Platters' : 'Everyday Menu'}
                </span>
              </p>
              {c.description && <p className="text-xs text-[#82776D] mt-0.5">{c.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => void handleDelete(c.id)}
              className="w-10 h-10 flex items-center justify-center text-[#A63A2B] hover:bg-[#A63A2B]/10 rounded-lg shrink-0"
              aria-label={`Delete ${c.name}`}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// 2. PARTY PLATTERS AVAILABILITY & ADVANCE ORDERS
// ============================================================================
export function AdminPlattersPage() {
  const { getFreshToken } = useAuth();
  const { refresh } = useStore();
  const { lastEventTick } = useAdminRealtime();
  const [platters, setPlatters] = useState<Product[]>([]);
  const [orders, setOrders] = useState<PlatterOrderRecord[]>([]);

  const load = useCallback(async () => {
    const token = await getFreshToken();
    const [catRes, ordRes] = await Promise.all([
      apiRequest<{ products: Product[] }>('/api/admin/catalog', { token }),
      apiRequest<{ platterOrders: PlatterOrderRecord[] }>('/api/admin/platter-orders', { token }),
    ]);
    setPlatters(catRes.products.filter((p) => p.productType === 'party_platter'));
    setOrders(ordRes.platterOrders);
  }, [getFreshToken]);

  useEffect(() => {
    void load();
  }, [load, lastEventTick]);

  const togglePlatter = async (id: string, isAvailable: boolean) => {
    const token = await getFreshToken();
    await apiRequest(`/api/admin/products/${id}/toggle`, {
      method: 'PATCH',
      token,
      body: { isAvailable },
    });
    toast.success('Party platter availability updated');
    await load();
    await refresh();
  };

  const updateOrderStatus = async (id: string, status: string) => {
    const token = await getFreshToken();
    await apiRequest(`/api/admin/platter-orders/${id}`, {
      method: 'PATCH',
      token,
      body: { status },
    });
    toast.success(`Platter order marked ${formatOrderStatus(status)}`);
    await load();
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817]">Party Platters</h1>
        <p className="text-sm text-[#82776D] mt-1">
          Control daily platter availability and approve or decline advance platter orders.
        </p>
      </div>

      {/* Platter Availability Grid */}
      <section className="space-y-3">
        <h2 className="font-serif text-xl font-semibold text-[#3D2817]">Platter Availability</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {platters.map((p) => (
            <div
              key={p.id}
              className="bg-white border border-[#E8DDD0] rounded-xl p-4 flex items-center justify-between gap-3 min-w-0"
            >
              <div className="min-w-0">
                <p className="font-medium text-sm text-[#3D2817] truncate">{p.name}</p>
                <p className="font-mono text-xs text-[#82776D]">{formatPhp(p.price)}</p>
              </div>
              <button
                type="button"
                onClick={() => void togglePlatter(p.id, !p.isAvailable)}
                className={`min-h-[38px] text-xs font-semibold px-3 py-1.5 rounded-lg border shrink-0 ${
                  p.isAvailable
                    ? 'border-[#5B7A43]/40 text-[#5B7A43] bg-[#5B7A43]/10'
                    : 'border-[#A63A2B]/40 text-[#A63A2B] bg-[#A63A2B]/10'
                }`}
              >
                {p.isAvailable ? 'Available' : 'Unavailable'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Advance Platter Orders */}
      <section className="space-y-3">
        <h2 className="font-serif text-xl font-semibold text-[#3D2817]">
          Advance Platter Requests ({orders.length})
        </h2>
        {orders.length === 0 ? (
          <div className="bg-white border border-[#E8DDD0] rounded-xl p-8 text-center text-sm text-[#82776D]">
            No party platter requests submitted yet.
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((ord) => (
              <div
                key={ord.id}
                className="bg-white border border-[#E8DDD0] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-sm font-bold text-[#3D2817] break-all">
                      {ord.referenceCode}
                    </span>
                    <span className="text-xs text-[#82776D]">·</span>
                    <span className="text-sm font-medium">{ord.customerName}</span>
                    <span className="font-mono text-xs text-[#82776D]">{ord.contactNumber}</span>
                  </div>
                  <p className="text-xs text-[#82776D] break-words">
                    {ord.preferredDate} at {ord.preferredTime} ·{' '}
                    <span className="capitalize">{ord.fulfillmentType}</span>
                    {ord.deliveryAddress ? ` (${ord.deliveryAddress}, ${ord.deliveryBarangay})` : ''}
                  </p>
                  <p className="text-xs text-[#30251D] break-words">
                    {ord.itemsJson.map((i) => `${i.quantity}× ${i.productName}`).join(' · ')}
                  </p>
                  <p className="text-xs font-mono text-[#3D2817]">
                    Total: {formatPhp(ord.totalAmount)} · Downpayment:{' '}
                    {formatPhp(ord.downpaymentRequired)}
                  </p>
                </div>

                <div className="w-full lg:w-48 shrink-0">
                  <Select
                    value={ord.status}
                    onChange={(e) => void updateOrderStatus(ord.id, e.target.value)}
                    className="h-10 sm:h-9 text-xs"
                  >
                    <option value="pending">Pending Review</option>
                    <option value="approved">Approved</option>
                    <option value="preparing">Preparing</option>
                    <option value="ready">Ready</option>
                    <option value="completed">Completed</option>
                    <option value="rejected">Declined</option>
                    <option value="cancelled">Cancelled</option>
                  </Select>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

// ============================================================================
// 3. GROUP RESERVATIONS MANAGEMENT
// ============================================================================
export function AdminReservationsPage() {
  const { getFreshToken } = useAuth();
  const { lastEventTick } = useAdminRealtime();
  const [rows, setRows] = useState<ReservationRecord[]>([]);

  const load = useCallback(async () => {
    const token = await getFreshToken();
    const res = await apiRequest<{ reservations: ReservationRecord[] }>('/api/admin/reservations', {
      token,
    });
    setRows(res.reservations);
  }, [getFreshToken]);

  useEffect(() => {
    void load();
  }, [load, lastEventTick]);

  const updateStatus = async (id: string, status: string) => {
    const token = await getFreshToken();
    await apiRequest(`/api/admin/reservations/${id}`, {
      method: 'PATCH',
      token,
      body: { status },
    });
    toast.success(`Reservation marked ${formatOrderStatus(status)}`);
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817]">Group Reservations</h1>
        <p className="text-sm text-[#82776D] mt-1">
          Approve or decline Long Table and group meal dine-in requests.
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="bg-white border border-[#E8DDD0] rounded-xl p-10 text-center text-sm text-[#82776D]">
          No group reservation requests yet.
        </div>
      ) : (
        <div className="space-y-4">
          {rows.map((r) => (
            <div
              key={r.id}
              className="bg-white border border-[#E8DDD0] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-sm font-bold text-[#3D2817] break-all">
                    {r.referenceCode}
                  </span>
                  <span className="text-sm font-medium">{r.customerName}</span>
                  <span className="font-mono text-xs text-[#82776D]">{r.contactNumber}</span>
                  {r.needsLongTable && (
                    <span className="text-xs font-semibold text-[#C98A3E]">
                      · Long Table Requested
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#30251D]">
                  {r.reservationDate} at {r.arrivalTime} · <strong>{r.guestCount} guests</strong>
                  {r.preferredGroupMealName ? ` · Preferred: ${r.preferredGroupMealName}` : ''}
                </p>
                {r.specialRequests && (
                  <p className="text-xs text-[#82776D] break-words">Note: {r.specialRequests}</p>
                )}
              </div>

              <div className="w-full lg:w-48 shrink-0">
                <Select
                  value={r.status}
                  onChange={(e) => void updateStatus(r.id, e.target.value)}
                  className="h-10 sm:h-9 text-xs w-full"
                >
                  <option value="pending">Pending Review</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Declined</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </Select>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 4. VALCO DRINK STATION EVENT INQUIRIES
// ============================================================================
export function AdminInquiriesPage() {
  const { getFreshToken } = useAuth();
  const { lastEventTick } = useAdminRealtime();
  const [rows, setRows] = useState<EventInquiryRecord[]>([]);
  const [expandedMapId, setExpandedMapId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const token = await getFreshToken();
    const res = await apiRequest<{ inquiries: EventInquiryRecord[] }>(
      '/api/admin/event-inquiries',
      { token },
    );
    setRows(res.inquiries);
  }, [getFreshToken]);

  useEffect(() => {
    void load();
  }, [load, lastEventTick]);

  const updateStatus = async (id: string, status: string) => {
    const token = await getFreshToken();
    await apiRequest(`/api/admin/event-inquiries/${id}`, {
      method: 'PATCH',
      token,
      body: { status },
    });
    toast.success(`Inquiry status updated to ${formatOrderStatus(status)}`);
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817]">
          VALCO Drink Station Inquiries
        </h1>
        <p className="text-sm text-[#82776D] mt-1">
          Track wedding, birthday, and corporate mobile coffee bar quotations.
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="bg-white border border-[#E8DDD0] rounded-xl p-10 text-center text-sm text-[#82776D]">
          No catering quotation requests yet.
        </div>
      ) : (
        <div className="space-y-4">
          {rows.map((inq) => {
            const hasPin =
              typeof inq.venueLatitude === 'number' && typeof inq.venueLongitude === 'number';
            const mapOpen = expandedMapId === inq.id;

            return (
              <div
                key={inq.id}
                className="bg-white border border-[#E8DDD0] rounded-xl p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-bold text-[#3D2817] break-all">
                        {inq.referenceCode}
                      </span>
                      <span className="text-sm font-semibold text-[#3D2817]">{inq.eventType}</span>
                      <span className="text-xs text-[#82776D]">· {inq.eventDate}</span>
                    </div>
                    <p className="text-sm text-[#30251D] break-words">
                      {inq.fullName} · <span className="font-mono text-xs">{inq.contactNumber}</span>
                      {inq.email ? ` · ${inq.email}` : ''}
                    </p>
                    <p className="text-xs text-[#82776D] break-words">
                      Venue: {inq.eventVenue} · Est. {inq.estimatedGuests} guests ·{' '}
                      {inq.preferredPackage}
                    </p>
                    {inq.additionalRequests && (
                      <p className="text-xs text-[#82776D] break-words">
                        Requests: {inq.additionalRequests}
                      </p>
                    )}
                    {hasPin && (
                      <div className="pt-1.5 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedMapId(mapOpen ? null : inq.id)}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-lg border border-[#E8DDD0] bg-[#FAF6F0] text-xs font-medium text-[#3D2817] hover:border-[#3D2817] transition-colors"
                        >
                          <MapPin className="w-3.5 h-3.5 text-[#C98A3E]" />
                          <span>{mapOpen ? 'Hide Venue Map' : 'View Pinned Venue Map'}</span>
                        </button>
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&origin=${VALCO_STORE_LOCATION.lat},${VALCO_STORE_LOCATION.lng}&destination=${inq.venueLatitude},${inq.venueLongitude}&travelmode=driving`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-lg border border-[#E8DDD0] bg-white text-xs font-medium text-[#3D2817] hover:border-[#3D2817] transition-colors"
                        >
                          <Navigation className="w-3.5 h-3.5 text-[#C98A3E]" />
                          <span>Directions</span>
                        </a>
                      </div>
                    )}
                  </div>

                  <div className="w-full lg:w-48 shrink-0">
                    <Select
                      value={inq.status}
                      onChange={(e) => void updateStatus(inq.id, e.target.value)}
                      className="h-10 sm:h-9 text-xs"
                    >
                      <option value="new">New</option>
                      <option value="contacted">Contacted</option>
                      <option value="quotation_sent">Quotation Sent</option>
                      <option value="confirmed">Confirmed</option>
                      <option value="completed">Completed</option>
                      <option value="cancelled">Cancelled</option>
                    </Select>
                  </div>
                </div>

                {hasPin && mapOpen && (
                  <div className="pt-3 border-t border-[#E8DDD0]">
                    <DeliveryLocationPicker
                      value={{
                        lat: inq.venueLatitude as number,
                        lng: inq.venueLongitude as number,
                      }}
                      readOnly
                      showRouteFromStore
                      heightClass="h-52 sm:h-60"
                      routeLabel="VALCO Cafe → Event Venue"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 5. CUSTOMERS DIRECTORY
// ============================================================================
export function AdminCustomersPage() {
  const { getFreshToken } = useAuth();
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);

  useEffect(() => {
    void (async () => {
      const token = await getFreshToken();
      const res = await apiRequest<{ customers: CustomerRecord[] }>('/api/admin/customers', {
        token,
      });
      setCustomers(res.customers);
    })();
  }, [getFreshToken]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817]">Customers</h1>
        <p className="text-sm text-[#82776D] mt-1">
          Customer ordering history and repeat guest summaries.
        </p>
      </div>

      <div className="bg-white border border-[#E8DDD0] rounded-xl overflow-hidden">
        {customers.length === 0 ? (
          <div className="py-8 px-4 text-center text-sm text-[#82776D]">
            No customers recorded yet.
          </div>
        ) : (
          <>
            {/* Mobile stacked customer cards */}
            <div className="md:hidden divide-y divide-[#E8DDD0]/70">
              {customers.map((c) => (
                <div key={c.id} className="p-4 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium text-sm text-[#3D2817]">{c.fullName}</p>
                    <span className="font-mono text-sm font-semibold text-[#3D2817] tabular-nums shrink-0">
                      {formatPhp(c.totalSpent)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#82776D]">
                    <span className="font-mono">{c.phone}</span>
                    <span className="font-mono tabular-nums">{c.totalOrders} orders</span>
                  </div>
                  {c.defaultBarangay && (
                    <p className="text-xs text-[#82776D]">Barangay: {c.defaultBarangay}</p>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left min-w-[560px]">
                <thead>
                  <tr className="border-b border-[#E8DDD0] bg-[#FAF6F0] text-xs text-[#82776D]">
                    <th className="py-3 px-4 font-medium">Customer</th>
                    <th className="py-3 px-4 font-medium">Phone</th>
                    <th className="py-3 px-4 font-medium">Barangay</th>
                    <th className="py-3 px-4 font-medium text-right">Orders</th>
                    <th className="py-3 px-4 font-medium text-right">Total Spent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8DDD0]/70">
                  {customers.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 px-4 font-medium text-[#3D2817]">{c.fullName}</td>
                      <td className="py-3 px-4 font-mono text-xs">{c.phone}</td>
                      <td className="py-3 px-4 text-xs text-[#82776D]">{c.defaultBarangay || '—'}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{c.totalOrders}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">
                        {formatPhp(c.totalSpent)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 6. PAYMENTS & QR VERIFICATION LEDGER
// ============================================================================
export function AdminPaymentsPage() {
  const { getFreshToken } = useAuth();
  const { lastEventTick } = useAdminRealtime();
  const [payments, setPayments] = useState<any[]>([]);

  const load = useCallback(async () => {
    const token = await getFreshToken();
    const res = await apiRequest<{ payments: any[] }>('/api/admin/payments', { token });
    setPayments(res.payments);
  }, [getFreshToken]);

  useEffect(() => {
    void load();
  }, [load, lastEventTick]);

  const verifyPayment = async (orderId: string, paymentStatus: string) => {
    const token = await getFreshToken();
    await apiRequest(`/api/admin/orders/${orderId}/payment`, {
      method: 'PATCH',
      token,
      body: { paymentStatus },
    });
    toast.success(`Payment updated to ${formatPaymentStatus(paymentStatus)}`);
    await load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817]">Payments & Receipts</h1>
        <p className="text-sm text-[#82776D] mt-1">
          Verify GCash / Maya / QRPh payment proofs and track order settlement.
        </p>
      </div>

      {payments.length === 0 ? (
        <div className="bg-white border border-[#E8DDD0] rounded-xl p-10 text-center text-sm text-[#82776D]">
          No payment transactions yet.
        </div>
      ) : (
        <div className="space-y-4">
          {payments.map((p) => (
            <div
              key={p.id}
              className="bg-white border border-[#E8DDD0] rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-sm font-bold text-[#3D2817] break-all">
                    {p.orderReference}
                  </span>
                  <span className="text-sm">{p.customerName}</span>
                  <span className="font-mono text-sm font-semibold text-[#3D2817]">
                    {formatPhp(p.amount)}
                  </span>
                </div>
                <p className="text-xs text-[#82776D] break-words">
                  {formatPaymentMethod(p.method)} ·{' '}
                  <strong className="text-[#3D2817]">{formatPaymentStatus(p.status)}</strong>
                  {p.referenceNumber ? ` · Ref: ${p.referenceNumber}` : ''}
                </p>
                {p.proofs?.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-2">
                    {p.proofs.map((pr: any) => (
                      <a
                        key={pr.id}
                        href={pr.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="w-16 h-16 rounded-md overflow-hidden border border-[#E8DDD0] block"
                      >
                        <SafeImage src={pr.fileUrl} alt="Receipt proof" className="w-full h-full" />
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {p.status !== 'paid' && (
                <Button
                  size="sm"
                  variant="matcha"
                  onClick={() => void verifyPayment(p.orderId, 'paid')}
                  className="w-full md:w-auto shrink-0"
                >
                  <Check className="w-4 h-4" />
                  Mark Verified Paid
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
