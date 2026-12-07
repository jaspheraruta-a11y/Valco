import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Loader2, MapPin, Navigation, Radio } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type { PublicRiderLocationSnapshot } from '../../types/cafe';
import { LiveRiderMap, type LiveMapMarker } from '../../components/map/LiveRiderMap';

interface CustomerRiderTrackerProps {
  order: any;
  trackingToken: string | null;
  accessToken: string | null;
}

type Freshness = 'fresh' | 'delayed' | 'stale' | 'unknown';

function getFreshness(updatedAt: string | null | undefined, now: number): Freshness {
  if (!updatedAt) return 'unknown';
  const timestamp = Date.parse(updatedAt);
  if (!Number.isFinite(timestamp)) return 'unknown';
  const age = now - timestamp;
  if (age <= 20_000) return 'fresh';
  if (age <= 60_000) return 'delayed';
  return 'stale';
}

function formatLastUpdate(updatedAt: string | null | undefined, now: number): string {
  if (!updatedAt) return 'Waiting for the first GPS update';
  const timestamp = Date.parse(updatedAt);
  if (!Number.isFinite(timestamp)) return 'Waiting for the first GPS update';
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000));
  if (seconds < 10) return 'Updated just now';
  if (seconds < 60) return `Updated ${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  return `Updated ${minutes}m ago`;
}

export function CustomerRiderTracker({
  order,
  trackingToken,
  accessToken,
}: CustomerRiderTrackerProps) {
  const [snapshot, setSnapshot] = useState<PublicRiderLocationSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const isDelivery = order?.fulfillmentType === 'delivery';
  const status = order?.status as string | undefined;
  const hasRider = Boolean(order?.riderFirstName);
  const canTrack = isDelivery && status === 'out_for_delivery' && hasRider;
  const orderReference = order?.orderReference as string | undefined;

  const fetchLocation = useCallback(async () => {
    if (!orderReference) return;
    if (!trackingToken && !accessToken) return;
    setLoading(true);
    try {
      const res = await apiRequest<PublicRiderLocationSnapshot>(
        `/api/tracking/${encodeURIComponent(orderReference)}/rider-location`,
        {
          token: accessToken,
          headers: trackingToken ? { 'x-order-token': trackingToken } : undefined,
        },
      );
      setSnapshot(res);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Live rider location is temporarily unavailable.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, orderReference, trackingToken]);

  useEffect(() => {
    if (!canTrack) return;
    void fetchLocation();
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') void fetchLocation();
    }, 8_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void fetchLocation();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [canTrack, fetchLocation]);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  if (!isDelivery) return null;

  if (status === 'completed') {
    return (
      <div className="rounded-xl border border-[#5B7A43]/30 bg-[#5B7A43]/10 p-4 flex items-start gap-3">
        <CheckCircle2 className="w-5 h-5 text-[#5B7A43] shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-[#3D2817]">Your order has been delivered.</p>
          <p className="text-xs text-[#82776D] mt-0.5">
            Thank you for ordering with VALCO Cafe!
          </p>
        </div>
      </div>
    );
  }

  if (status === 'cancelled') return null;

  if (!hasRider) {
    return (
      <div className="rounded-xl border border-[#E8DDD0] bg-[#FAF6F0] p-4 flex items-start gap-3">
        <Clock className="w-5 h-5 text-[#C98A3E] shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-medium text-[#3D2817]">
            Your order is being prepared.
          </p>
          <p className="text-xs text-[#82776D] mt-0.5">
            A rider will be assigned soon.
          </p>
        </div>
      </div>
    );
  }

  if (status !== 'out_for_delivery') {
    return (
      <div className="rounded-xl border border-[#E8DDD0] bg-[#FAF6F0] p-4 flex items-start gap-3">
        <Clock className="w-5 h-5 text-[#C98A3E] shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-medium text-[#3D2817]">
            Your rider has been assigned.
          </p>
          <p className="text-xs text-[#82776D] mt-0.5">
            Live tracking will become available once your delivery is on the way.
          </p>
        </div>
      </div>
    );
  }

  const freshness = getFreshness(
    snapshot?.available ? snapshot.updatedAt || snapshot.recordedAt : null,
    nowTick,
  );

  const markers: LiveMapMarker[] = [];
  if (
    snapshot?.available &&
    typeof snapshot.latitude === 'number' &&
    typeof snapshot.longitude === 'number'
  ) {
    markers.push({
      id: 'customer-rider',
      kind: 'rider',
      lat: snapshot.latitude,
      lng: snapshot.longitude,
      title: `${snapshot.riderFirstName || 'Your rider'} · On the way`,
      subtitle: formatLastUpdate(snapshot.updatedAt || snapshot.recordedAt, nowTick),
      accuracy: snapshot.accuracy,
      selected: true,
    });
  }
  if (
    typeof snapshot?.destinationLatitude === 'number' &&
    typeof snapshot?.destinationLongitude === 'number'
  ) {
    markers.push({
      id: 'customer-destination',
      kind: 'destination',
      lat: snapshot.destinationLatitude,
      lng: snapshot.destinationLongitude,
      title: 'Your delivery destination',
      subtitle: order.deliveryBarangay || 'Valencia City',
    });
  }

  const showMap = markers.some((marker) => marker.kind === 'rider');
  const hasDestination =
    typeof snapshot?.destinationLatitude === 'number' &&
    typeof snapshot?.destinationLongitude === 'number';

  return (
    <div className="rounded-2xl border border-[#E8DDD0] bg-white p-4 sm:p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#C98A3E]/10 border border-[#C98A3E]/30 flex items-center justify-center shrink-0">
            <Radio className="w-4 h-4 text-[#C98A3E]" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#3D2817]">
              {snapshot?.riderFirstName
                ? `${snapshot.riderFirstName} is on the way!`
                : `${order.riderFirstName} is on the way!`}
            </p>
            <p className="text-xs text-[#82776D] mt-0.5">
              {showMap
                ? 'Follow your rider’s latest position on the map.'
                : 'Your rider is on the way, but their live location is temporarily unavailable.'}
            </p>
          </div>
        </div>
        {showMap && (
          <span
            className={`inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-full border text-[11px] font-medium ${
              freshness === 'fresh'
                ? 'text-[#5B7A43] bg-[#5B7A43]/10 border-[#5B7A43]/30'
                : freshness === 'delayed'
                  ? 'text-[#C98A3E] bg-[#C98A3E]/10 border-[#C98A3E]/30'
                  : 'text-[#A63A2B] bg-[#A63A2B]/10 border-[#A63A2B]/30'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                freshness === 'fresh'
                  ? 'bg-[#5B7A43] animate-pulse'
                  : freshness === 'delayed'
                    ? 'bg-[#C98A3E]'
                    : 'bg-[#A63A2B]'
              }`}
            />
            {freshness === 'fresh'
              ? 'Live'
              : freshness === 'delayed'
                ? 'Delayed'
                : 'Location delayed'}
          </span>
        )}
      </div>

      {showMap ? (
        <>
          <LiveRiderMap
            markers={markers}
            autoFit
            fitKey={`customer-${orderReference || ''}`}
            heightClass="h-60 sm:h-72"
            ariaLabel="Live rider and delivery destination map"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#82776D]">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#C98A3E]" />
              {formatLastUpdate(snapshot?.updatedAt || snapshot?.recordedAt, nowTick)}
              {typeof snapshot?.accuracy === 'number' && (
                <span className="text-[#82776D]/80">· ±{Math.round(snapshot.accuracy)} m</span>
              )}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#5B7A43]" />
              Updates automatically
            </span>
          </div>
          {freshness === 'stale' && (
            <p className="text-xs text-[#A63A2B] bg-[#A63A2B]/8 border border-[#A63A2B]/20 rounded-lg px-3 py-2">
              Location updates are delayed. Please check again shortly.
            </p>
          )}
        </>
      ) : (
        <div className="rounded-xl border border-dashed border-[#E8DDD0] bg-[#FAF6F0] p-4 text-xs text-[#82776D] flex items-start gap-2.5">
          {loading ? (
            <Loader2 className="w-4 h-4 text-[#C98A3E] shrink-0 mt-0.5 animate-spin" />
          ) : (
            <MapPin className="w-4 h-4 text-[#C98A3E] shrink-0 mt-0.5" />
          )}
          <span>
            {error
              ? error
              : loading
                ? 'Connecting to your rider’s live location…'
                : 'Your rider is on the way, but their live location is temporarily unavailable.'}
          </span>
        </div>
      )}

      {showMap && hasDestination && (
        <a
          href={`https://www.google.com/maps/dir/?api=1&destination=${snapshot?.destinationLatitude},${snapshot?.destinationLongitude}&travelmode=driving`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#3D2817] hover:text-[#C98A3E] underline-offset-4 hover:underline"
        >
          <Navigation className="w-3.5 h-3.5" />
          View delivery destination in Maps
        </a>
      )}
    </div>
  );
}
