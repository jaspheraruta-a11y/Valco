import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  Clock,
  ExternalLink,
  Gauge,
  MapPin,
  Navigation,
  Radio,
  RefreshCw,
  Satellite,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../../providers/AuthProvider';
import { useAdminRealtime } from './AdminLayout';
import { apiRequest } from '../../lib/api';
import { supabase } from '../../lib/supabase/client';
import type { AdminRiderLocationRecord } from '../../types/cafe';
import { LiveRiderMap, type LiveMapMarker } from '../../components/map/LiveRiderMap';
import { Button } from '../../components/ui/primitives';
import { formatOrderStatus } from '../../lib/utils';

type FilterId = 'all' | 'delivering' | 'sharing' | 'stale' | 'no_gps' | 'completed';
type Freshness = 'fresh' | 'delayed' | 'stale' | 'unavailable';

const FRESH_MS = 20_000;
const DELAYED_MS = 60_000;

const FILTERS: Array<{ id: FilterId; label: string }> = [
  { id: 'all', label: 'All Active' },
  { id: 'delivering', label: 'Delivering' },
  { id: 'sharing', label: 'Sharing Location' },
  { id: 'stale', label: 'Stale Location' },
  { id: 'no_gps', label: 'GPS Unavailable' },
  { id: 'completed', label: 'Completed' },
];

function getFreshness(updatedAt: string | null | undefined, now: number): Freshness {
  if (!updatedAt) return 'unavailable';
  const timestamp = Date.parse(updatedAt);
  if (!Number.isFinite(timestamp)) return 'unavailable';
  const age = now - timestamp;
  if (age <= FRESH_MS) return 'fresh';
  if (age <= DELAYED_MS) return 'delayed';
  return 'stale';
}

function freshnessMeta(freshness: Freshness) {
  switch (freshness) {
    case 'fresh':
      return {
        label: 'Fresh',
        tone: 'text-[#5B7A43] bg-[#5B7A43]/10 border-[#5B7A43]/30',
        dot: 'bg-[#5B7A43] animate-pulse',
      };
    case 'delayed':
      return {
        label: 'Delayed',
        tone: 'text-[#C98A3E] bg-[#C98A3E]/10 border-[#C98A3E]/30',
        dot: 'bg-[#C98A3E]',
      };
    case 'stale':
      return {
        label: 'Stale',
        tone: 'text-[#A63A2B] bg-[#A63A2B]/10 border-[#A63A2B]/30',
        dot: 'bg-[#A63A2B]',
      };
    default:
      return {
        label: 'No GPS',
        tone: 'text-[#82776D] bg-[#FAF6F0] border-[#E8DDD0]',
        dot: 'bg-[#82776D]',
      };
  }
}

function formatRelative(updatedAt: string | null | undefined, now: number): string {
  if (!updatedAt) return 'No location yet';
  const timestamp = Date.parse(updatedAt);
  if (!Number.isFinite(timestamp)) return 'No location yet';
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000));
  if (seconds < 10) return 'Just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return `${hours}h ago`;
}

function formatLastSync(value: Date | null): string {
  if (!value) return 'Not synced yet';
  return value.toLocaleTimeString('en-PH', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function AdminRiderTrackingPage() {
  const { profile, getFreshToken } = useAuth();
  const { lastEventTick } = useAdminRealtime();
  const isAuthorized = profile?.role === 'admin' || profile?.role === 'staff';

  const [activeRiders, setActiveRiders] = useState<AdminRiderLocationRecord[]>([]);
  const [historyRiders, setHistoryRiders] = useState<AdminRiderLocationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [filter, setFilter] = useState<FilterId>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const [realtimeStatus, setRealtimeStatus] = useState<
    'connecting' | 'connected' | 'disconnected'
  >('connecting');
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const activeRidersRef = useRef<AdminRiderLocationRecord[]>([]);
  activeRidersRef.current = activeRiders;
  const historyLoadedRef = useRef(false);

  const loadActive = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const token = await getFreshToken();
        const res = await apiRequest<{
          riders: AdminRiderLocationRecord[];
          serverTime: string;
          migrationRequired?: boolean;
        }>('/api/admin/rider-locations', { token });
        setActiveRiders(res.riders || []);
        setMigrationRequired(Boolean(res.migrationRequired));
        setLastSync(new Date());
        setError(null);
      } catch (err: any) {
        if (!silent) setError(err?.message || 'Could not load live rider locations.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [getFreshToken],
  );

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const token = await getFreshToken();
      const res = await apiRequest<{
        riders: AdminRiderLocationRecord[];
        migrationRequired?: boolean;
      }>('/api/admin/rider-locations?scope=history', { token });
      setHistoryRiders(res.riders || []);
      historyLoadedRef.current = true;
      setMigrationRequired((previous) => previous || Boolean(res.migrationRequired));
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Could not load delivery history.');
    } finally {
      setHistoryLoading(false);
    }
  }, [getFreshToken]);

  useEffect(() => {
    if (!isAuthorized) return;
    void loadActive(false);
  }, [isAuthorized, loadActive, lastEventTick]);

  useEffect(() => {
    if (filter !== 'completed') return;
    if (historyLoadedRef.current) return;
    historyLoadedRef.current = true;
    void loadHistory();
  }, [filter, loadHistory]);

  useEffect(() => {
    if (!isAuthorized) return;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (filter === 'completed') {
        historyLoadedRef.current = false;
        void loadHistory();
      } else {
        void loadActive(true);
      }
    }, 15_000);
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (filter === 'completed') {
        historyLoadedRef.current = false;
        void loadHistory();
      } else {
        void loadActive(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [filter, isAuthorized, loadActive, loadHistory]);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  // Live updates. RLS allows staff/admin SELECT on rider_locations.
  useEffect(() => {
    const client = supabase;
    if (!client || !isAuthorized) {
      setRealtimeStatus('disconnected');
      return;
    }

    setRealtimeStatus('connecting');
    const channel = client
      .channel('valco-admin-rider-locations')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rider_locations' },
        (payload) => {
          const row = (payload.new || payload.old) as any;
          const orderId = row?.order_id ? String(row.order_id) : '';
          if (!orderId) return;

          if (payload.eventType === 'DELETE') {
            setActiveRiders((previous) =>
              previous.map((rider) =>
                rider.orderId === orderId
                  ? {
                      ...rider,
                      latitude: null,
                      longitude: null,
                      accuracy: null,
                      recordedAt: null,
                      updatedAt: null,
                    }
                  : rider,
              ),
            );
            return;
          }

          const exists = activeRidersRef.current.some((rider) => rider.orderId === orderId);
          if (!exists) {
            window.setTimeout(() => void loadActive(true), 0);
            return;
          }

          setActiveRiders((previous) =>
            previous.map((rider) =>
              rider.orderId === orderId
                ? {
                    ...rider,
                    latitude: Number(row.latitude),
                    longitude: Number(row.longitude),
                    accuracy: row.accuracy == null ? null : Number(row.accuracy),
                    recordedAt: row.recorded_at || rider.recordedAt,
                    updatedAt: row.updated_at || row.recorded_at || rider.updatedAt,
                  }
                : rider,
            ),
          );
          setLastSync(new Date());
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setRealtimeStatus('connected');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setRealtimeStatus('disconnected');
        }
      });

    return () => {
      void client.removeChannel(channel);
    };
  }, [isAuthorized, loadActive]);

  const filteredRiders = useMemo(() => {
    if (filter === 'completed') return historyRiders;
    const source = activeRiders;
    switch (filter) {
      case 'delivering':
        return source.filter((rider) => rider.status === 'out_for_delivery');
      case 'sharing':
        return source.filter((rider) => {
          const freshness = getFreshness(rider.updatedAt, nowTick);
          return freshness === 'fresh' || freshness === 'delayed';
        });
      case 'stale':
        return source.filter((rider) => getFreshness(rider.updatedAt, nowTick) === 'stale');
      case 'no_gps':
        return source.filter((rider) => getFreshness(rider.updatedAt, nowTick) === 'unavailable');
      default:
        return source;
    }
  }, [activeRiders, filter, historyRiders, nowTick]);

  useEffect(() => {
    if (filteredRiders.length === 0) {
      setSelectedOrderId(null);
      return;
    }
    if (!filteredRiders.some((rider) => rider.orderId === selectedOrderId)) {
      setSelectedOrderId(filteredRiders[0].orderId);
    }
  }, [filteredRiders, selectedOrderId]);

  const selectedRider =
    filteredRiders.find((rider) => rider.orderId === selectedOrderId) || null;

  const summary = useMemo(() => {
    let sharing = 0;
    let stale = 0;
    let noGps = 0;
    for (const rider of activeRiders) {
      const freshness = getFreshness(rider.updatedAt, nowTick);
      if (freshness === 'unavailable') noGps += 1;
      else if (freshness === 'stale') stale += 1;
      else sharing += 1;
    }
    return { total: activeRiders.length, sharing, stale, noGps };
  }, [activeRiders, nowTick]);

  const markers = useMemo<LiveMapMarker[]>(() => {
    const list: LiveMapMarker[] = [];
    for (const rider of filteredRiders) {
      const isSelected = rider.orderId === selectedOrderId;
      if (typeof rider.latitude === 'number' && typeof rider.longitude === 'number') {
        const freshness = getFreshness(rider.updatedAt, nowTick);
        list.push({
          id: `rider-${rider.orderId}`,
          kind: 'rider',
          lat: rider.latitude,
          lng: rider.longitude,
          title: rider.riderName,
          subtitle: `${rider.orderReference} · ${formatOrderStatus(rider.status)}`,
          meta: `${formatRelative(rider.updatedAt, nowTick)}\n${
            typeof rider.accuracy === 'number' ? `Accuracy ±${Math.round(rider.accuracy)} m` : ''
          }`,
          accuracy: rider.accuracy,
          selected: isSelected,
        });
        if (freshness === 'stale') {
          // Keep the marker visible; the sidebar and popup show freshness.
        }
      }
      if (
        typeof rider.destinationLatitude === 'number' &&
        typeof rider.destinationLongitude === 'number'
      ) {
        list.push({
          id: `destination-${rider.orderId}`,
          kind: 'destination',
          lat: rider.destinationLatitude,
          lng: rider.destinationLongitude,
          title: `Customer drop-off · ${rider.customerName}`,
          subtitle: rider.deliveryBarangay || 'Valencia City',
          meta: rider.deliveryAddress || 'Pinned delivery location',
          selected: isSelected,
        });
      }
    }
    return list;
  }, [filteredRiders, nowTick, selectedOrderId]);

  const filterCount = (id: FilterId): number => {
    if (id === 'completed') return historyRiders.length;
    if (id === 'all') return activeRiders.length;
    if (id === 'delivering') {
      return activeRiders.filter((rider) => rider.status === 'out_for_delivery').length;
    }
    if (id === 'sharing') {
      return activeRiders.filter((rider) => {
        const freshness = getFreshness(rider.updatedAt, nowTick);
        return freshness === 'fresh' || freshness === 'delayed';
      }).length;
    }
    if (id === 'stale') {
      return activeRiders.filter((rider) => getFreshness(rider.updatedAt, nowTick) === 'stale')
        .length;
    }
    return activeRiders.filter(
      (rider) => getFreshness(rider.updatedAt, nowTick) === 'unavailable',
    ).length;
  };

  if (!isAuthorized) {
    return (
      <div className="bg-white border border-[#E8DDD0] rounded-xl p-6 text-sm text-[#A63A2B]">
        Staff or admin access is required to view live rider tracking.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Satellite className="w-5 h-5 text-[#C98A3E]" />
            <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817]">
              Live Rider Tracking
            </h1>
          </div>
          <p className="text-sm text-[#82776D] mt-1">
            Monitor active deliveries, rider GPS freshness, and customer drop-off locations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium ${
              realtimeStatus === 'connected'
                ? 'text-[#5B7A43] bg-[#5B7A43]/10 border-[#5B7A43]/30'
                : realtimeStatus === 'connecting'
                  ? 'text-[#C98A3E] bg-[#C98A3E]/10 border-[#C98A3E]/30'
                  : 'text-[#A63A2B] bg-[#A63A2B]/10 border-[#A63A2B]/30'
            }`}
          >
            {realtimeStatus === 'connected' ? (
              <Wifi className="w-3.5 h-3.5" />
            ) : (
              <WifiOff className="w-3.5 h-3.5" />
            )}
            {realtimeStatus === 'connected'
              ? 'Realtime connected'
              : realtimeStatus === 'connecting'
                ? 'Connecting…'
                : 'Polling fallback'}
          </span>
          <span className="text-[11px] text-[#82776D]">
            Synced {formatLastSync(lastSync)}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              if (filter === 'completed') {
                historyLoadedRef.current = false;
                void loadHistory();
              } else {
                void loadActive(false);
              }
            }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {migrationRequired && (
        <div className="rounded-xl border border-[#C98A3E]/30 bg-[#C98A3E]/10 px-4 py-3 text-xs text-[#3D2817] flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-[#C98A3E] shrink-0 mt-0.5" />
          <span>
            The <span className="font-mono">rider_locations</span> table is not installed yet. Run{' '}
            <span className="font-mono">supabase/migrations/006_rider_locations.sql</span> in the
            Supabase SQL Editor to enable GPS tracking.
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#A63A2B]/20 bg-[#A63A2B]/10 px-4 py-3 text-xs text-[#A63A2B]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          { label: 'Total Active Deliveries', value: summary.total, icon: Users, tone: 'text-[#3D2817]' },
          { label: 'Riders Sharing Location', value: summary.sharing, icon: Radio, tone: 'text-[#5B7A43]' },
          { label: 'Riders With Stale Locations', value: summary.stale, icon: Clock, tone: 'text-[#C98A3E]' },
          { label: 'Riders Without GPS Access', value: summary.noGps, icon: WifiOff, tone: 'text-[#A63A2B]' },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white border border-[#E8DDD0] rounded-xl p-3.5 sm:p-4 min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[#82776D] leading-snug">{card.label}</p>
                <Icon className={`w-4 h-4 shrink-0 ${card.tone}`} />
              </div>
              <p className={`font-mono text-2xl font-bold tabular-nums mt-1.5 ${card.tone}`}>
                {card.value}
              </p>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 bg-[#EFE7DC] p-1.5 rounded-xl">
        {FILTERS.map((item) => {
          const active = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-white text-[#3D2817] shadow-sm'
                  : 'text-[#30251D]/75 hover:text-[#3D2817]'
              }`}
            >
              {item.label}{' '}
              <span className="font-mono opacity-70">({filterCount(item.id)})</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-5">
        <div className="bg-white border border-[#E8DDD0] rounded-2xl p-3 sm:p-4 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2 px-1">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[#3D2817]">
                Delivery Map
              </h2>
              <p className="text-[11px] text-[#82776D]">
                Rider positions update live; customer pins show the drop-off destination.
              </p>
            </div>
            <span className="text-[11px] text-[#82776D] hidden sm:inline">
              {markers.filter((m) => m.kind === 'rider').length} riders ·{' '}
              {markers.filter((m) => m.kind === 'destination').length} destinations
            </span>
          </div>
          {loading ? (
            <div className="h-72 sm:h-96 rounded-xl border border-[#E8DDD0] bg-[#FAF6F0] flex items-center justify-center text-sm text-[#82776D]">
              Loading live rider map…
            </div>
          ) : markers.length === 0 ? (
            <div className="h-72 sm:h-96 rounded-xl border border-dashed border-[#E8DDD0] bg-[#FAF6F0] flex flex-col items-center justify-center gap-2 text-center px-6">
              <Bike className="w-8 h-8 text-[#C98A3E]" />
              <p className="text-sm font-medium text-[#3D2817]">
                {filter === 'completed'
                  ? 'No completed delivery history yet.'
                  : 'No active delivery riders with GPS data.'}
              </p>
              <p className="text-xs text-[#82776D] max-w-sm">
                Riders appear here after a delivery is marked Out for Delivery and they start
                sharing their location from the Rider Portal.
              </p>
            </div>
          ) : (
            <LiveRiderMap
              markers={markers}
              autoFit
              fitKey={filter}
              focusMarkerId={selectedRider ? `rider-${selectedRider.orderId}` : null}
              focusTick={focusTick}
              heightClass="h-72 sm:h-[520px]"
              onMarkerClick={(markerId) => {
                const orderId = markerId.replace(/^rider-/, '').replace(/^destination-/, '');
                setSelectedOrderId(orderId);
                setFocusTick((tick) => tick + 1);
              }}
              ariaLabel="Live delivery rider tracking map"
            />
          )}
        </div>

        <aside className="bg-white border border-[#E8DDD0] rounded-2xl p-3 sm:p-4 min-w-0">
          <div className="flex items-center justify-between gap-2 px-1 mb-2">
            <h2 className="font-serif text-lg font-semibold text-[#3D2817]">
              {filter === 'completed' ? 'Delivery History' : 'Active Riders'}
            </h2>
            <span className="font-mono text-xs text-[#82776D]">{filteredRiders.length}</span>
          </div>

          {filter === 'completed' && historyLoading ? (
            <p className="text-sm text-[#82776D] px-1 py-6">Loading delivery history…</p>
          ) : filteredRiders.length === 0 ? (
            <p className="text-sm text-[#82776D] px-1 py-6">
              {filter === 'completed'
                ? 'No completed deliveries recorded.'
                : 'No riders match this filter right now.'}
            </p>
          ) : (
            <div className="space-y-2 max-h-[520px] overflow-y-auto pr-0.5">
              {filteredRiders.map((rider) => {
                const freshness = getFreshness(rider.updatedAt, nowTick);
                const meta = freshnessMeta(freshness);
                const active = rider.orderId === selectedOrderId;
                return (
                  <button
                    key={rider.orderId}
                    type="button"
                    onClick={() => {
                      setSelectedOrderId(rider.orderId);
                      setFocusTick((tick) => tick + 1);
                    }}
                    className={`w-full text-left rounded-xl border p-3 transition-colors ${
                      active
                        ? 'border-[#3D2817] bg-[#FAF6F0]'
                        : 'border-[#E8DDD0] bg-white hover:border-[#C98A3E]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#3D2817] truncate">
                          {rider.riderName}
                        </p>
                        <p className="font-mono text-[11px] text-[#82776D] break-all">
                          {rider.orderReference}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-medium shrink-0 ${meta.tone}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                        {meta.label}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#82776D]">
                      <span className="inline-flex items-center gap-1">
                        <Bike className="w-3 h-3 text-[#C98A3E]" />
                        {formatOrderStatus(rider.status)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-[#C98A3E]" />
                        {formatRelative(rider.updatedAt, nowTick)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {selectedRider && (
            <div className="mt-4 pt-4 border-t border-[#E8DDD0] space-y-3">
              <div>
                <p className="text-[11px] font-medium text-[#82776D]">Selected rider</p>
                <p className="text-sm font-semibold text-[#3D2817] break-words">
                  {selectedRider.riderName}
                </p>
                <p className="font-mono text-[10px] text-[#82776D] break-all">
                  ID {selectedRider.riderId}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg bg-[#FAF6F0] border border-[#E8DDD0] px-2.5 py-2">
                  <p className="text-[#82776D]">Order</p>
                  <p className="font-mono font-semibold text-[#3D2817] break-all">
                    {selectedRider.orderReference}
                  </p>
                </div>
                <div className="rounded-lg bg-[#FAF6F0] border border-[#E8DDD0] px-2.5 py-2">
                  <p className="text-[#82776D]">Status</p>
                  <p className="font-semibold text-[#3D2817]">
                    {formatOrderStatus(selectedRider.status)}
                  </p>
                </div>
                <div className="rounded-lg bg-[#FAF6F0] border border-[#E8DDD0] px-2.5 py-2 col-span-2">
                  <p className="text-[#82776D]">Customer</p>
                  <p className="font-semibold text-[#3D2817] break-words">
                    {selectedRider.customerName}
                  </p>
                </div>
                <div className="rounded-lg bg-[#FAF6F0] border border-[#E8DDD0] px-2.5 py-2 col-span-2">
                  <p className="text-[#82776D]">Drop-off</p>
                  <p className="font-medium text-[#3D2817] break-words">
                    {selectedRider.deliveryAddress || 'Pinned location'}
                    {selectedRider.deliveryBarangay
                      ? `, ${selectedRider.deliveryBarangay}`
                      : ''}
                  </p>
                </div>
                <div className="rounded-lg bg-[#FAF6F0] border border-[#E8DDD0] px-2.5 py-2">
                  <p className="text-[#82776D]">GPS accuracy</p>
                  <p className="font-semibold text-[#3D2817]">
                    {typeof selectedRider.accuracy === 'number'
                      ? `±${Math.round(selectedRider.accuracy)} m`
                      : '—'}
                  </p>
                </div>
                <div className="rounded-lg bg-[#FAF6F0] border border-[#E8DDD0] px-2.5 py-2">
                  <p className="text-[#82776D]">Last update</p>
                  <p className="font-semibold text-[#3D2817]">
                    {formatRelative(selectedRider.updatedAt, nowTick)}
                  </p>
                </div>
                <div className="rounded-lg bg-[#FAF6F0] border border-[#E8DDD0] px-2.5 py-2 col-span-2">
                  <p className="text-[#82776D]">Coordinates</p>
                  <p className="font-mono text-[11px] text-[#3D2817] break-all">
                    {typeof selectedRider.latitude === 'number' &&
                    typeof selectedRider.longitude === 'number'
                      ? `${selectedRider.latitude.toFixed(6)}, ${selectedRider.longitude.toFixed(6)}`
                      : 'No GPS position received yet'}
                  </p>
                </div>
                <div className="col-span-2">
                  <p className="text-[#82776D] mb-1">Freshness</p>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium ${
                      freshnessMeta(getFreshness(selectedRider.updatedAt, nowTick)).tone
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        freshnessMeta(getFreshness(selectedRider.updatedAt, nowTick)).dot
                      }`}
                    />
                    {freshnessMeta(getFreshness(selectedRider.updatedAt, nowTick)).label}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                {typeof selectedRider.latitude === 'number' &&
                  typeof selectedRider.longitude === 'number' && (
                    <a
                      href={`https://www.google.com/maps?q=${selectedRider.latitude},${selectedRider.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-[#E8DDD0] bg-[#FAF6F0] text-xs font-medium text-[#3D2817] hover:border-[#3D2817]"
                    >
                      <Navigation className="w-3.5 h-3.5 text-[#C98A3E]" />
                      Open rider location
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                {typeof selectedRider.destinationLatitude === 'number' &&
                  typeof selectedRider.destinationLongitude === 'number' && (
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${selectedRider.destinationLatitude},${selectedRider.destinationLongitude}&travelmode=driving`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-[#E8DDD0] bg-[#FAF6F0] text-xs font-medium text-[#3D2817] hover:border-[#3D2817]"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#C98A3E]" />
                      Navigate to customer
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
              </div>
            </div>
          )}
        </aside>
      </div>

      <p className="text-[11px] text-[#82776D] flex items-start gap-1.5">
        <Gauge className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        Freshness thresholds: fresh ≤ 20s, delayed 20–60s, stale &gt; 60s, unavailable means no GPS
        update has been received. Freshness is a display indicator, not proof that a rider is
        offline.
      </p>
    </div>
  );
}
