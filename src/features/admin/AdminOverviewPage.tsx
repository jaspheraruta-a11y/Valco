import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
} from 'recharts';
import { useAuth } from '../../providers/AuthProvider';
import { useAdminRealtime } from './AdminLayout';
import { apiRequest } from '../../lib/api';
import { formatOrderStatus, formatPhp } from '../../lib/utils';

export function AdminOverviewPage({ mode = 'overview' }: { mode?: 'overview' | 'reports' }) {
  const { getFreshToken } = useAuth();
  const { lastEventTick } = useAdminRealtime();
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const token = await getFreshToken();
      const res = await apiRequest<any>('/api/admin/overview', { token });
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Could not load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, [getFreshToken]);

  useEffect(() => {
    void load();
  }, [load, lastEventTick]);

  if (loading) {
    return <div className="text-sm text-[#82776D] py-10">Loading dashboard metrics…</div>;
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-[#E8DDD0] rounded-xl p-6 text-sm text-[#A63A2B]">
        {error || 'No analytics data available.'}
      </div>
    );
  }

  const kpis = data.kpis;
  const kpiCards = [
    { label: "Today's Sales", value: formatPhp(kpis.todaySales), accent: 'text-[#3D2817]' },
    { label: "Today's Orders", value: String(kpis.todayOrders), accent: 'text-[#3D2817]' },
    { label: 'Pending / Confirmed', value: String(kpis.pendingOrders), accent: 'text-[#C98A3E]' },
    { label: 'Preparing Now', value: String(kpis.preparingOrders), accent: 'text-[#5B7A43]' },
    { label: 'Completed Orders', value: String(kpis.completedOrders), accent: 'text-[#3D2817]' },
    { label: 'Upcoming Reservations', value: String(kpis.upcomingReservations), accent: 'text-[#3D2817]' },
    { label: 'New Catering Inquiries', value: String(kpis.newEventInquiries), accent: 'text-[#C98A3E]' },
    { label: 'All-Time Revenue', value: formatPhp(kpis.totalRevenueAllTime), accent: 'text-[#3D2817]' },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817]">
            {mode === 'reports' ? 'Sales & Operational Reports' : 'Cafe Operations Overview'}
          </h1>
          <p className="text-sm text-[#82776D] mt-1">
            Live summary across everyday cafe orders, group reservations, platters, and catering.
          </p>
        </div>
        <Link
          to="/admin/orders"
          className="text-sm font-medium text-[#3D2817] hover:text-[#C98A3E] underline-offset-4 hover:underline shrink-0"
        >
          Open Live Order Board →
        </Link>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {kpiCards.map((card) => (
          <div key={card.label} className="bg-white border border-[#E8DDD0] rounded-xl p-3.5 sm:p-5 min-w-0">
            <p className="text-xs text-[#82776D] leading-snug">{card.label}</p>
            <p className={`font-mono text-lg sm:text-2xl font-bold mt-2 tabular-nums break-words ${card.accent}`}>
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-[#E8DDD0] rounded-xl p-4 sm:p-6 min-w-0">
          <h2 className="font-serif text-lg font-semibold text-[#3D2817] mb-1">
            7-Day Sales Revenue (PHP)
          </h2>
          <p className="text-xs text-[#82776D] mb-4">Excludes cancelled orders</p>
          <div className="h-56 sm:h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.salesSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8DDD0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#82776D' }} />
                <YAxis width={48} tick={{ fontSize: 11, fill: '#82776D' }} />
                <Tooltip formatter={(v: any) => formatPhp(Number(v))} />
                <Area
                  type="monotone"
                  dataKey="sales"
                  stroke="#3D2817"
                  fill="#C98A3E"
                  fillOpacity={0.2}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-[#E8DDD0] rounded-xl p-4 sm:p-6 min-w-0">
          <h2 className="font-serif text-lg font-semibold text-[#3D2817] mb-1">
            Fulfillment Mix
          </h2>
          <p className="text-xs text-[#82776D] mb-4">Orders by channel</p>
          <div className="h-56 sm:h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.fulfillmentSplit} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8DDD0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#82776D' }} />
                <YAxis width={36} allowDecimals={false} tick={{ fontSize: 11, fill: '#82776D' }} />
                <Tooltip />
                <Bar dataKey="value" fill="#5B7A43" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top Selling Products + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-[#E8DDD0] rounded-xl p-4 sm:p-6 min-w-0">
          <h2 className="font-serif text-lg font-semibold text-[#3D2817] mb-4">
            Top Performing Items
          </h2>
          {data.topProducts.length === 0 ? (
            <p className="text-sm text-[#82776D]">No completed line items yet.</p>
          ) : (
            <div className="divide-y divide-[#E8DDD0]">
              {data.topProducts.map((item: any) => (
                <div key={item.name} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0 pr-2">
                    <p className="font-medium text-[#3D2817] truncate">{item.name}</p>
                    <p className="text-xs text-[#82776D] font-mono tabular-nums">
                      {item.quantity} sold
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-[#3D2817] tabular-nums shrink-0">
                    {formatPhp(item.revenue)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-[#E8DDD0] rounded-xl p-4 sm:p-6 min-w-0">
          <h2 className="font-serif text-lg font-semibold text-[#3D2817] mb-4">
            Recent Order Activity
          </h2>
          {data.recentOrders.length === 0 ? (
            <p className="text-sm text-[#82776D]">
              Orders placed by customers will appear here immediately.
            </p>
          ) : (
            <>
              {/* Mobile stacked cards */}
              <div className="md:hidden divide-y divide-[#E8DDD0]/70">
                {data.recentOrders.map((ord: any) => (
                  <div key={ord.id} className="py-3 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[#3D2817] break-all">
                        {ord.orderReference}
                      </span>
                      <span className="font-mono text-sm font-semibold text-[#3D2817] tabular-nums shrink-0">
                        {formatPhp(ord.totalAmount)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                      <span className="text-[#30251D] font-medium truncate">
                        {ord.customerName}
                      </span>
                      <span className="text-[#82776D] capitalize">
                        {ord.fulfillmentType.replace('_', ' ')} ·{' '}
                        <span className="font-medium text-[#5B7A43]">
                          {formatOrderStatus(ord.status)}
                        </span>
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left min-w-[520px]">
                  <thead>
                    <tr className="border-b border-[#E8DDD0] text-xs text-[#82776D]">
                      <th className="py-2 pr-3 font-medium">Reference</th>
                      <th className="py-2 pr-3 font-medium">Customer</th>
                      <th className="py-2 pr-3 font-medium">Channel</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8DDD0]/70">
                    {data.recentOrders.map((ord: any) => (
                      <tr key={ord.id}>
                        <td className="py-2.5 pr-3 font-mono text-xs font-semibold text-[#3D2817]">
                          {ord.orderReference}
                        </td>
                        <td className="py-2.5 pr-3 text-[#30251D]">{ord.customerName}</td>
                        <td className="py-2.5 pr-3 text-xs text-[#82776D] capitalize">
                          {ord.fulfillmentType.replace('_', ' ')}
                        </td>
                        <td className="py-2.5 pr-3 text-xs font-medium text-[#5B7A43]">
                          {formatOrderStatus(ord.status)}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums font-medium">
                          {formatPhp(ord.totalAmount)}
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
    </div>
  );
}
