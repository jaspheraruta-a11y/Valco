import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  Pause,
  Play,
  Satellite,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type { OrderRecord } from '../../types/cafe';
import { Button } from '../../components/ui/primitives';

type SharingStatus =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'paused'
  | 'denied'
  | 'unsupported'
  | 'offline'
  | 'finished'
  | 'error';

interface RiderLocationSharingProps {
  activeDeliveries: OrderRecord[];
  getFreshToken: () => Promise<string | null>;
  onDeliveryClosed?: () => void;
}

interface PendingPosition {
  lat: number;
  lng: number;
  accuracy: number | null;
}

function haversineMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const radius = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * radius * Math.asin(Math.sqrt(h));
}

function formatRelative(timestamp: Date | null, now: number): string {
  if (!timestamp) return 'No update yet';
  const seconds = Math.max(0, Math.round((now - timestamp.getTime()) / 1000));
  if (seconds < 5) return 'Just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return timestamp.toLocaleTimeString('en-PH', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

const STATUS_META: Record<
  SharingStatus,
  { label: string; tone: string; dot: string; message: string }
> = {
  idle: {
    label: 'Not Sharing',
    tone: 'text-[#82776D] bg-[#FAF6F0] border-[#E8DDD0]',
    dot: 'bg-[#82776D]',
    message:
      'Start sharing when you leave the cafe so the owner and your customer can follow your delivery.',
  },
  requesting: {
    label: 'Acquiring GPS…',
    tone: 'text-[#C98A3E] bg-[#C98A3E]/10 border-[#C98A3E]/30',
    dot: 'bg-[#C98A3E] animate-pulse',
    message: 'Waiting for the device GPS signal. Keep this page open.',
  },
  active: {
    label: 'Location Sharing Active',
    tone: 'text-[#5B7A43] bg-[#5B7A43]/10 border-[#5B7A43]/30',
    dot: 'bg-[#5B7A43] animate-pulse',
    message: 'Your live position is being sent during this delivery.',
  },
  paused: {
    label: 'Location Sharing Paused',
    tone: 'text-[#C98A3E] bg-[#C98A3E]/10 border-[#C98A3E]/30',
    dot: 'bg-[#C98A3E]',
    message: 'Tracking is paused. Resume sharing when you are moving again.',
  },
  denied: {
    label: 'GPS Permission Required',
    tone: 'text-[#A63A2B] bg-[#A63A2B]/10 border-[#A63A2B]/30',
    dot: 'bg-[#A63A2B]',
    message:
      'Location permission was denied. Allow location access for this site in your browser settings, then try again.',
  },
  unsupported: {
    label: 'GPS Unavailable',
    tone: 'text-[#A63A2B] bg-[#A63A2B]/10 border-[#A63A2B]/30',
    dot: 'bg-[#A63A2B]',
    message: 'This browser does not support GPS location sharing.',
  },
  offline: {
    label: 'Reconnecting',
    tone: 'text-[#C98A3E] bg-[#C98A3E]/10 border-[#C98A3E]/30',
    dot: 'bg-[#C98A3E] animate-pulse',
    message:
      'You are offline. The latest position is kept in memory and will be sent when the connection returns.',
  },
  finished: {
    label: 'Delivery Completed',
    tone: 'text-[#5B7A43] bg-[#5B7A43]/10 border-[#5B7A43]/30',
    dot: 'bg-[#5B7A43]',
    message: 'This delivery is closed, so location sharing has stopped.',
  },
  error: {
    label: 'Location Update Error',
    tone: 'text-[#A63A2B] bg-[#A63A2B]/10 border-[#A63A2B]/30',
    dot: 'bg-[#A63A2B]',
    message: 'The last GPS update could not be sent. We will retry automatically.',
  },
};

export function RiderLocationSharing({
  activeDeliveries,
  getFreshToken,
  onDeliveryClosed,
}: RiderLocationSharingProps) {
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [status, setStatus] = useState<SharingStatus>('idle');
  const [permission, setPermission] = useState<
    'unknown' | 'granted' | 'denied' | 'prompt' | 'unsupported'
  >('unknown');
  const [online, setOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [lastSentAt, setLastSentAt] = useState<Date | null>(null);
  const [lastAccuracy, setLastAccuracy] = useState<number | null>(null);
  const [currentAccuracy, setCurrentAccuracy] = useState<number | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const watchIdRef = useRef<number | null>(null);
  const intervalRef = useRef<number | null>(null);
  const sharingOrderIdRef = useRef<string | null>(null);
  const latestPositionRef = useRef<PendingPosition | null>(null);
  const lastSentRef = useRef<{ lat: number; lng: number; sentAt: number } | null>(null);
  const sendingRef = useRef(false);
  const flushRef = useRef<() => Promise<void>>(async () => {});
  const onDeliveryClosedRef = useRef(onDeliveryClosed);
  onDeliveryClosedRef.current = onDeliveryClosed;

  useEffect(() => {
    if (activeDeliveries.length === 0) {
      setSelectedOrderId('');
      return;
    }
    if (!activeDeliveries.some((order) => order.id === selectedOrderId)) {
      setSelectedOrderId(activeDeliveries[0].id);
    }
  }, [activeDeliveries, selectedOrderId]);

  const selectedOrder =
    activeDeliveries.find((order) => order.id === selectedOrderId) ||
    activeDeliveries[0] ||
    null;

  const clearWatch = useCallback(() => {
    if (watchIdRef.current != null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = null;
    if (intervalRef.current != null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    sharingOrderIdRef.current = null;
    latestPositionRef.current = null;
  }, []);

  const stopSharing = useCallback(
    (nextStatus: SharingStatus = 'paused') => {
      clearWatch();
      setStatus(nextStatus);
      setCurrentAccuracy(null);
    },
    [clearWatch],
  );

  const flushLocation = useCallback(async () => {
    const orderId = sharingOrderIdRef.current;
    const position = latestPositionRef.current;
    if (!orderId || !position || sendingRef.current) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setOnline(false);
      setStatus('offline');
      return;
    }

    const lastSent = lastSentRef.current;
    const movedMeters = lastSent ? haversineMeters(lastSent, position) : Infinity;
    if (lastSent && Date.now() - lastSent.sentAt < 5000 && movedMeters < 8) {
      return;
    }

    sendingRef.current = true;
    try {
      const token = await getFreshToken();
      if (!token) {
        setStatus('error');
        setLastError('Your session expired. Please sign in again.');
        return;
      }

      const res = await apiRequest<{ savedAt?: string }>('/api/rider/location', {
        method: 'POST',
        token,
        body: {
          orderId,
          latitude: position.lat,
          longitude: position.lng,
          accuracy: position.accuracy,
        },
      });

      lastSentRef.current = {
        lat: position.lat,
        lng: position.lng,
        sentAt: Date.now(),
      };
      setLastSentAt(new Date(res.savedAt || Date.now()));
      setLastAccuracy(position.accuracy);
      setLastError(null);
      setStatus('active');
    } catch (err: any) {
      if (
        err?.code === 'DELIVERY_CLOSED' ||
        err?.code === 'DELIVERY_NOT_STARTED' ||
        err?.status === 403 ||
        err?.status === 404 ||
        err?.status === 409
      ) {
        clearWatch();
        setStatus('finished');
        onDeliveryClosedRef.current?.();
        return;
      }

      if (err?.status === 429) {
        // The server throttles writes; the next interval will retry.
        return;
      }

      setStatus(navigator.onLine ? 'error' : 'offline');
      setLastError(err?.message || 'Could not send your location.');
    } finally {
      sendingRef.current = false;
    }
  }, [clearWatch, getFreshToken]);

  flushRef.current = flushLocation;

  const startSharing = useCallback(() => {
    if (!selectedOrder) return;

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setStatus('unsupported');
      setPermission('unsupported');
      return;
    }

    if (watchIdRef.current != null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (intervalRef.current != null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    sharingOrderIdRef.current = selectedOrder.id;
    latestPositionRef.current = null;
    setStatus('requesting');
    setLastError(null);

    try {
      watchIdRef.current = navigator.geolocation.watchPosition(
        (position) => {
          const next: PendingPosition = {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            accuracy:
              typeof position.coords.accuracy === 'number' &&
              Number.isFinite(position.coords.accuracy)
                ? position.coords.accuracy
                : null,
          };
          latestPositionRef.current = next;
          setCurrentAccuracy(next.accuracy);
          setPermission('granted');
          setStatus((previous) =>
            previous === 'offline' ? 'offline' : previous === 'requesting' ? 'requesting' : 'active',
          );
          void flushRef.current();
        },
        (error) => {
          if (error.code === error.PERMISSION_DENIED) {
            clearWatch();
            setPermission('denied');
            setStatus('denied');
            setLastError('Location permission was denied.');
          } else if (error.code === error.POSITION_UNAVAILABLE) {
            setStatus('error');
            setLastError('GPS signal unavailable. Move to an open area and try again.');
          } else {
            setStatus('error');
            setLastError('GPS request timed out. We will keep trying.');
          }
        },
        {
          enableHighAccuracy: true,
          maximumAge: 5000,
          timeout: 15000,
        },
      );

      intervalRef.current = window.setInterval(() => {
        void flushRef.current();
      }, 6000);
    } catch (err: any) {
      setStatus('error');
      setLastError(err?.message || 'Could not start GPS tracking.');
    }
  }, [clearWatch, selectedOrder]);

  // Stop sharing when the selected delivery is no longer an active
  // out_for_delivery assignment.
  useEffect(() => {
    if (!selectedOrder) {
      if (sharingOrderIdRef.current) stopSharing('finished');
      else setStatus((previous) => (previous === 'finished' ? previous : 'idle'));
      return;
    }
    if (sharingOrderIdRef.current && sharingOrderIdRef.current !== selectedOrder.id) {
      stopSharing('paused');
    }
  }, [selectedOrder, stopSharing]);

  // Network status.
  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      if (sharingOrderIdRef.current) {
        setStatus('active');
        void flushRef.current();
      }
    };
    const handleOffline = () => {
      setOnline(false);
      if (sharingOrderIdRef.current) setStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Browser permission state (where supported).
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setPermission('unsupported');
      return;
    }
    const nav = navigator as any;
    let permissionStatus: any = null;
    let cancelled = false;
    if (nav.permissions?.query) {
      nav.permissions
        .query({ name: 'geolocation' })
        .then((result: any) => {
          if (cancelled) return;
          permissionStatus = result;
          setPermission(result.state);
          result.onchange = () => setPermission(result.state);
        })
        .catch(() => {
          // Permissions API not available; browser prompt will decide.
        });
    }
    return () => {
      cancelled = true;
      if (permissionStatus) permissionStatus.onchange = null;
    };
  }, []);

  // Refresh relative timestamps.
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  // Always release the watch when the rider leaves the page.
  useEffect(() => {
    return () => {
      if (
        watchIdRef.current != null &&
        typeof navigator !== 'undefined' &&
        navigator.geolocation
      ) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      if (intervalRef.current != null) window.clearInterval(intervalRef.current);
      watchIdRef.current = null;
      intervalRef.current = null;
      sharingOrderIdRef.current = null;
    };
  }, []);

  const meta = STATUS_META[status];
  const isSharing = status === 'active' || status === 'requesting' || status === 'offline';
  const permissionLabel =
    permission === 'granted'
      ? 'Granted'
      : permission === 'denied'
        ? 'Denied'
        : permission === 'unsupported'
          ? 'Unsupported'
          : permission === 'prompt'
            ? 'Permission required'
            : 'Not requested';

  return (
    <section className="bg-white border border-[#E8DDD0] rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] flex items-center justify-center shrink-0">
            <Satellite className="w-5 h-5 text-[#C98A3E]" />
          </div>
          <div className="min-w-0">
            <h2 className="font-serif text-lg font-semibold text-[#3D2817]">
              Live GPS Sharing
            </h2>
            <p className="text-xs text-[#82776D] mt-0.5">
              Share your real position only while a delivery is on the way.
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-full border text-[11px] font-medium ${meta.tone}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
          {meta.label}
        </span>
      </div>

      {activeDeliveries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E8DDD0] bg-[#FAF6F0] p-4 text-sm text-[#82776D]">
          No delivery is currently Out for Delivery. Start a delivery from the queue below and
          this panel will activate.
        </div>
      ) : (
        <>
          {activeDeliveries.length > 1 ? (
            <div>
              <label
                htmlFor="rider-tracking-order"
                className="block text-xs font-medium text-[#3D2817] mb-1.5"
              >
                Delivery to share
              </label>
              <select
                id="rider-tracking-order"
                value={selectedOrder?.id || ''}
                onChange={(event) => {
                  if (
                    sharingOrderIdRef.current &&
                    sharingOrderIdRef.current !== event.target.value
                  ) {
                    stopSharing('paused');
                  }
                  setSelectedOrderId(event.target.value);
                }}
                className="w-full h-10 px-3 rounded-lg border border-[#E8DDD0] bg-white text-sm text-[#3D2817] focus:outline-none focus:ring-2 focus:ring-[#C98A3E]/40"
              >
                {activeDeliveries.map((order) => (
                  <option key={order.id} value={order.id}>
                    {order.orderReference} · {order.customerName}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-[#82776D]">Active delivery</p>
                <p className="font-mono text-sm font-bold text-[#3D2817] break-all">
                  {selectedOrder?.orderReference}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5B7A43]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Out for Delivery
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-[#E8DDD0] bg-[#FAF6F0] px-3 py-2.5 min-w-0">
              <p className="text-[10px] uppercase tracking-wide text-[#82776D]">GPS Permission</p>
              <p className="text-xs font-semibold text-[#3D2817] mt-0.5 break-words">
                {permissionLabel}
              </p>
            </div>
            <div className="rounded-xl border border-[#E8DDD0] bg-[#FAF6F0] px-3 py-2.5 min-w-0">
              <p className="text-[10px] uppercase tracking-wide text-[#82776D]">Connection</p>
              <p className="text-xs font-semibold text-[#3D2817] mt-0.5 inline-flex items-center gap-1.5">
                {online ? (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-[#5B7A43]" /> Online
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-[#A63A2B]" /> Offline
                  </>
                )}
              </p>
            </div>
            <div className="rounded-xl border border-[#E8DDD0] bg-[#FAF6F0] px-3 py-2.5 min-w-0">
              <p className="text-[10px] uppercase tracking-wide text-[#82776D]">Last Update</p>
              <p className="text-xs font-semibold text-[#3D2817] mt-0.5 inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#C98A3E]" />
                {formatRelative(lastSentAt, nowTick)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E8DDD0] bg-[#FAF6F0] px-3 py-2.5 min-w-0">
              <p className="text-[10px] uppercase tracking-wide text-[#82776D]">GPS Accuracy</p>
              <p className="text-xs font-semibold text-[#3D2817] mt-0.5">
                {typeof (currentAccuracy ?? lastAccuracy) === 'number'
                  ? `±${Math.round(currentAccuracy ?? lastAccuracy ?? 0)} m`
                  : '—'}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-[#E8DDD0] bg-[#FAF6F0] px-3.5 py-3">
            <MapPin className="w-4 h-4 text-[#C98A3E] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#3D2817]">{meta.message}</p>
              {lastError && (
                <p className="text-[11px] text-[#A63A2B] mt-1 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{lastError}</span>
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            {isSharing ? (
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => stopSharing('paused')}
              >
                <Pause className="w-4 h-4" />
                Pause Sharing
              </Button>
            ) : (
              <Button
                type="button"
                className="w-full sm:w-auto"
                onClick={startSharing}
                disabled={!selectedOrder || status === 'unsupported' || status === 'denied'}
              >
                <Play className="w-4 h-4" />
                {lastSentAt ? 'Resume Sharing' : 'Start Sharing'}
              </Button>
            )}
            {status === 'denied' && (
              <p className="text-[11px] text-[#82776D] sm:self-center">
                Allow location in your browser site settings, then reload this page.
              </p>
            )}
          </div>

          <p className="text-[11px] leading-relaxed text-[#82776D]">
            Keep this page open while delivering. Mobile browsers may pause GPS when the screen
            locks, the browser is closed, or the operating system suspends background tabs — so
            live tracking cannot be guaranteed in those cases.
          </p>
        </>
      )}
    </section>
  );
}
