import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, MapPin, RotateCcw, ExternalLink, Route } from 'lucide-react';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

// Exact VALCO. (Valencia City Coffee) location
export const VALCO_STORE_LOCATION: LatLngPoint = {
  lat: 7.9067379,
  lng: 125.091239,
};

const BARANGAY_CENTERS: Record<string, LatLngPoint> = {
  Poblacion: VALCO_STORE_LOCATION,
  Lumbo: { lat: 7.8935, lng: 125.1065 },
  Bagontaas: { lat: 7.9218, lng: 125.0856 },
  'Batangan / Kahaponan': { lat: 7.9041, lng: 125.1155 },
  'Tongantongan / Mailag': { lat: 7.9432, lng: 125.0752 },
  'Other Valencia City Barangays': VALCO_STORE_LOCATION,
};

function haversineKm(a: LatLngPoint, b: LatLngPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function createValcoPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'valco-leaflet-pin',
    html: `
      <div class="valco-pin-wrapper">
        <span class="valco-pin-pulse"></span>
        <span class="valco-pin-pulse-delayed"></span>
        <svg class="valco-pin-svg" width="34" height="42" viewBox="0 0 34 42" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M17 1.5C8.99187 1.5 2.5 7.99187 2.5 16C2.5 26.6 17 40 17 40C17 40 31.5 26.6 31.5 16C31.5 7.99187 25.0081 1.5 17 1.5Z" fill="#C98A3E" stroke="#FAF6F0" stroke-width="2.2"/>
          <circle cx="17" cy="15.5" r="5.5" fill="#23170E"/>
          <circle cx="17" cy="15.5" r="2.2" fill="#FAF6F0"/>
        </svg>
      </div>
    `,
    iconSize: [56, 56],
    iconAnchor: [28, 46],
    popupAnchor: [0, -44],
  });
}

function createStoreOriginIcon(): L.DivIcon {
  return L.divIcon({
    className: 'valco-leaflet-pin',
    html: `
      <div style="width:36px;height:36px;border-radius:9999px;background:#3D2817;border:2.5px solid #FAF6F0;box-shadow:0 4px 12px rgba(0,0,0,0.65);display:flex;align-items:center;justify-content:center;">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#FAF6F0" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">
          <path d="M17 8h1a4 4 0 1 1 0 8h-1"/>
          <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/>
          <line x1="6" y1="2" x2="6" y2="4"/>
          <line x1="10" y1="2" x2="10" y2="4"/>
          <line x1="14" y1="2" x2="14" y2="4"/>
        </svg>
      </div>
    `,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -20],
  });
}

interface DeliveryLocationPickerProps {
  value: LatLngPoint | null;
  onChange?: (point: LatLngPoint | null) => void;
  barangay?: string;
  readOnly?: boolean;
  showRouteFromStore?: boolean;
  hideRouteSummary?: boolean;
  heightClass?: string;
  promptText?: string;
  routeLabel?: string;
}

export function DeliveryLocationPicker({
  value,
  onChange,
  barangay,
  readOnly = false,
  showRouteFromStore = false,
  hideRouteSummary = false,
  heightClass = 'h-64 sm:h-72',
  promptText = 'Tap the map or drag the pin to mark your exact drop-off spot.',
  routeLabel = 'VALCO Cafe → Customer',
}: DeliveryLocationPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const storeMarkerRef = useRef<L.Marker | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const userInteractedRef = useRef(false);

  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [routeMeta, setRouteMeta] = useState<{
    distanceKm: number;
    durationMin: number;
    isRoadRoute: boolean;
  } | null>(null);

  // Initialize dark-mode Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const initialCenter =
      value || (barangay && BARANGAY_CENTERS[barangay]) || VALCO_STORE_LOCATION;
    const map = L.map(el, {
      center: [initialCenter.lat, initialCenter.lng],
      zoom: value ? 16 : 15,
      zoomControl: true,
      scrollWheelZoom: !readOnly,
      dragging: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    if (!readOnly) {
      map.on('click', (evt: L.LeafletMouseEvent) => {
        userInteractedRef.current = true;
        const next: LatLngPoint = {
          lat: Number(evt.latlng.lat.toFixed(6)),
          lng: Number(evt.latlng.lng.toFixed(6)),
        };
        setGeoError(null);
        onChangeRef.current?.(next);
      });
    }

    mapRef.current = map;

    // Ensure tiles size correctly inside modals / dynamic sections
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    // Auto-center to the customer's current location on initial open (silent fallback if denied)
    let cancelled = false;
    if (!readOnly && !value && navigator.geolocation) {
      setLocating(true);
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (cancelled || userInteractedRef.current || !mapRef.current) {
            setLocating(false);
            return;
          }
          const next: LatLngPoint = {
            lat: Number(position.coords.latitude.toFixed(6)),
            lng: Number(position.coords.longitude.toFixed(6)),
          };
          mapRef.current.setView([next.lat, next.lng], 17, { animate: true });
          onChangeRef.current?.(next);
          setLocating(false);
        },
        () => {
          if (!cancelled) setLocating(false);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
      );
    }

    return () => {
      cancelled = true;
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      storeMarkerRef.current = null;
      routeLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly]);

  // Keep customer marker synced with controlled `value`
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!value) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      return;
    }

    if (!markerRef.current) {
      const marker = L.marker([value.lat, value.lng], {
        icon: createValcoPinIcon(),
        draggable: !readOnly,
      }).addTo(map);

      if (showRouteFromStore) {
        marker.bindTooltip('Customer Drop-off', { direction: 'top', offset: [0, -38] });
      }

      if (!readOnly) {
        marker.on('dragend', () => {
          userInteractedRef.current = true;
          const pos = marker.getLatLng();
          onChangeRef.current?.({
            lat: Number(pos.lat.toFixed(6)),
            lng: Number(pos.lng.toFixed(6)),
          });
        });
      }

      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng([value.lat, value.lng]);
    }

    if (!showRouteFromStore) {
      map.panTo([value.lat, value.lng], { animate: true });
    }
  }, [value, readOnly, showRouteFromStore]);

  // Draw road route from VALCO Cafe store to customer's pinned drop-off location
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!showRouteFromStore || !value) {
      storeMarkerRef.current?.remove();
      storeMarkerRef.current = null;
      routeLayerRef.current?.remove();
      routeLayerRef.current = null;
      setRouteMeta(null);
      return;
    }

    if (!storeMarkerRef.current) {
      storeMarkerRef.current = L.marker(
        [VALCO_STORE_LOCATION.lat, VALCO_STORE_LOCATION.lng],
        {
          icon: createStoreOriginIcon(),
          interactive: true,
        },
      )
        .bindTooltip('VALCO Cafe (Store)', { direction: 'top', offset: [0, -18] })
        .addTo(map);
    }

    const controller = new AbortController();
    let active = true;

    const drawPolyline = (
      latLngs: [number, number][],
      meta: { distanceKm: number; durationMin: number; isRoadRoute: boolean },
    ) => {
      if (!active || !mapRef.current) return;
      routeLayerRef.current?.remove();
      const group = L.layerGroup().addTo(mapRef.current);

      // Soft warm outer glow
      L.polyline(latLngs, {
        color: '#C98A3E',
        weight: 9,
        opacity: 0.28,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(group);

      // Crisp solid base route line
      L.polyline(latLngs, {
        color: '#C98A3E',
        weight: 4,
        opacity: 0.85,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(group);

      // Animated bright caramel dash overlay flowing from store -> customer
      L.polyline(latLngs, {
        color: '#FAF6F0',
        weight: 2.5,
        opacity: 0.9,
        dashArray: '6 12',
        lineCap: 'round',
        className: 'valco-route-flow',
      }).addTo(group);

      routeLayerRef.current = group;
      setRouteMeta(meta);

      const bounds = L.latLngBounds(latLngs);
      bounds.extend([VALCO_STORE_LOCATION.lat, VALCO_STORE_LOCATION.lng]);
      bounds.extend([value.lat, value.lng]);
      mapRef.current.fitBounds(bounds, { padding: [36, 36], maxZoom: 17, animate: true });
    };

    const drawDirectFallback = () => {
      const km = haversineKm(VALCO_STORE_LOCATION, value);
      drawPolyline(
        [
          [VALCO_STORE_LOCATION.lat, VALCO_STORE_LOCATION.lng],
          [value.lat, value.lng],
        ],
        {
          distanceKm: km,
          durationMin: Math.max(2, Math.round((km / 24) * 60)),
          isRoadRoute: false,
        },
      );
    };

    // Draw immediate fallback right away so the route appears instantaneously, then refine with OSRM road geometry
    drawDirectFallback();

    const url = `https://router.project-osrm.org/route/v1/driving/${VALCO_STORE_LOCATION.lng},${VALCO_STORE_LOCATION.lat};${value.lng},${value.lat}?overview=full&geometries=geojson`;
    fetch(url, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json?.routes?.[0]?.geometry?.coordinates?.length) return;
        const route = json.routes[0];
        const coords: [number, number][] = route.geometry.coordinates.map(
          ([lng, lat]: [number, number]) => [lat, lng],
        );
        drawPolyline(coords, {
          distanceKm: Number(route.distance || 0) / 1000,
          durationMin: Math.max(1, Math.round(Number(route.duration || 0) / 60)),
          isRoadRoute: true,
        });
      })
      .catch(() => {
        // Keep clean direct fallback already rendered
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [showRouteFromStore, value]);

  // Smoothly frame selected barangay when no pin has been dropped yet
  useEffect(() => {
    const map = mapRef.current;
    if (!map || value || readOnly || !barangay) return;
    const preset = BARANGAY_CENTERS[barangay];
    if (preset) {
      map.setView([preset.lat, preset.lng], 15, { animate: true });
    }
  }, [barangay, value, readOnly]);

  const handleUseCurrentLocation = () => {
    userInteractedRef.current = true;
    if (!navigator.geolocation) {
      setGeoError('Geolocation is not supported by your browser. Tap directly on the map instead.');
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next: LatLngPoint = {
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
        };
        onChange?.(next);
        mapRef.current?.setView([next.lat, next.lng], 17, { animate: true });
        setLocating(false);
      },
      () => {
        setGeoError(
          'Could not access GPS location. Please allow location permission or tap directly on the map to drop a pin.',
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div className="space-y-2.5">
      {!readOnly && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[#82776D]">{promptText}</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={locating}
              className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-0 sm:h-8 px-3 rounded-lg border border-[#E8DDD0] bg-[#FAF6F0] text-xs font-medium text-[#3D2817] hover:border-[#3D2817] disabled:opacity-50 transition-colors touch-manipulation"
            >
              <Crosshair className="w-3.5 h-3.5 text-[#C98A3E]" />
              <span>{locating ? 'Locating…' : 'Use My Location'}</span>
            </button>
            {value && (
              <button
                type="button"
                onClick={() => {
                  userInteractedRef.current = true;
                  onChange?.(null);
                }}
                className="inline-flex items-center gap-1 min-h-[38px] sm:min-h-0 sm:h-8 px-2.5 rounded-lg border border-[#E8DDD0] bg-white text-xs text-[#82776D] hover:text-[#3D2817] transition-colors touch-manipulation"
                title="Clear pinned location"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>
      )}

      <div className="relative rounded-xl overflow-hidden border border-[#3D2817]/30 bg-[#14110F]">
        <div ref={containerRef} className={`valco-dark-map w-full ${heightClass} z-0`} />
      </div>

      {geoError && <p className="text-xs text-[#A63A2B]">{geoError}</p>}

      {showRouteFromStore && !hideRouteSummary && routeMeta && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-3 py-2 rounded-lg bg-[#FAF6F0] border border-[#E8DDD0]">
          <span className="inline-flex items-center gap-1.5 text-[#3D2817] font-medium">
            <Route className="w-3.5 h-3.5 text-[#C98A3E] shrink-0" />
            <span>{routeLabel}</span>
          </span>
          <span className="font-mono text-[#3D2817] tabular-nums">
            {routeMeta.distanceKm.toFixed(1)} km · ~{routeMeta.durationMin} min
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        {value ? (
          <span className="inline-flex items-center gap-1.5 text-[#3D2817] font-medium">
            <MapPin className="w-3.5 h-3.5 text-[#C98A3E] shrink-0" />
            <span>Pinned:</span>
            <span className="font-mono text-[#82776D] tabular-nums">
              {value.lat.toFixed(5)}, {value.lng.toFixed(5)}
            </span>
          </span>
        ) : (
          <span className="text-[#82776D]">No map pin dropped yet.</span>
        )}

        {value && (
          <a
            href={`https://www.openstreetmap.org/?mlat=${value.lat}&mlon=${value.lng}#map=18/${value.lat}/${value.lng}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[#C98A3E] hover:text-[#3D2817] font-medium"
          >
            <span>Open in Map</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    </div>
  );
}
