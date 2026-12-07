import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface LiveMapMarker {
  id: string;
  kind: 'rider' | 'destination';
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  meta?: string;
  accuracy?: number | null;
  selected?: boolean;
}

interface LiveRiderMapProps {
  markers: LiveMapMarker[];
  heightClass?: string;
  autoFit?: boolean;
  fitKey?: string;
  focusMarkerId?: string | null;
  focusTick?: number;
  onMarkerClick?: (id: string) => void;
  ariaLabel?: string;
}

const STORE_FALLBACK = { lat: 7.9067379, lng: 125.091239 };

function isValidPoint(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

function createMarkerIcon(kind: 'rider' | 'destination', selected: boolean): L.DivIcon {
  const size = selected ? 46 : 40;
  const background = kind === 'rider' ? '#C98A3E' : '#3D2817';
  const riderSvg = `
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FAF6F0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">
      <circle cx="5.5" cy="17.5" r="3.5"/>
      <circle cx="18.5" cy="17.5" r="3.5"/>
      <path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"/>
      <path d="M12 17.5V14l-3-3 4-3 2 3h3"/>
    </svg>`;
  const destinationSvg = `
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#FAF6F0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>
      <circle cx="12" cy="10" r="2.5"/>
    </svg>`;

  return L.divIcon({
    className: 'valco-live-map-marker',
    html: `
      <div style="width:${size}px;height:${size}px;border-radius:9999px;background:${background};border:${selected ? 3 : 2}px solid #FAF6F0;box-shadow:0 ${selected ? 7 : 4}px ${selected ? 18 : 12}px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;transform:translateZ(0);">
        ${kind === 'rider' ? riderSvg : destinationSvg}
      </div>
    `,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

function buildPopupElement(marker: LiveMapMarker): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.fontFamily = 'DM Sans, ui-sans-serif, system-ui, sans-serif';
  wrap.style.color = '#3D2817';
  wrap.style.minWidth = '180px';
  wrap.style.maxWidth = '240px';

  const title = document.createElement('div');
  title.textContent = marker.title;
  title.style.fontWeight = '700';
  title.style.fontSize = '13px';
  title.style.marginBottom = '2px';
  wrap.appendChild(title);

  if (marker.subtitle) {
    const subtitle = document.createElement('div');
    subtitle.textContent = marker.subtitle;
    subtitle.style.fontSize = '11px';
    subtitle.style.color = '#82776D';
    subtitle.style.marginBottom = '4px';
    wrap.appendChild(subtitle);
  }

  if (marker.meta) {
    const meta = document.createElement('div');
    meta.textContent = marker.meta;
    meta.style.fontSize = '11px';
    meta.style.color = '#30251D';
    meta.style.whiteSpace = 'pre-line';
    wrap.appendChild(meta);
  }

  return wrap;
}

function markerPopupKey(marker: LiveMapMarker): string {
  return [
    marker.title,
    marker.subtitle || '',
    marker.meta || '',
    marker.lat.toFixed(6),
    marker.lng.toFixed(6),
    marker.accuracy ?? '',
  ].join('|');
}

/**
 * Reusable Leaflet map that keeps marker instances alive between GPS updates.
 * The map itself is created once; moving positions only call setLatLng so the
 * admin/customer view does not flicker or lose zoom when a rider moves.
 */
export function LiveRiderMap({
  markers,
  heightClass = 'h-72 sm:h-96',
  autoFit = true,
  fitKey = '',
  focusMarkerId = null,
  focusTick = 0,
  onMarkerClick,
  ariaLabel = 'Live rider map',
}: LiveRiderMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerLayerRef = useRef<
    Map<string, { marker: L.Marker; selected: boolean; popupKey: string }>
  >(new Map());
  const accuracyLayerRef = useRef<Map<string, L.Circle>>(new Map());
  const onMarkerClickRef = useRef(onMarkerClick);
  onMarkerClickRef.current = onMarkerClick;
  const lastFitKeyRef = useRef('');

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [STORE_FALLBACK.lat, STORE_FALLBACK.lng],
      zoom: 13,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(resizeTimer);
      markerLayerRef.current.forEach(({ marker }) => marker.remove());
      markerLayerRef.current.clear();
      accuracyLayerRef.current.forEach((circle) => circle.remove());
      accuracyLayerRef.current.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const validMarkers = markers.filter((marker) => isValidPoint(marker.lat, marker.lng));
    const liveIds = new Set(validMarkers.map((marker) => marker.id));

    for (const [id, entry] of markerLayerRef.current) {
      if (!liveIds.has(id)) {
        entry.marker.remove();
        markerLayerRef.current.delete(id);
      }
    }
    for (const [id, circle] of accuracyLayerRef.current) {
      if (!liveIds.has(id)) {
        circle.remove();
        accuracyLayerRef.current.delete(id);
      }
    }

    for (const markerData of validMarkers) {
      const selected = Boolean(markerData.selected);
      let entry = markerLayerRef.current.get(markerData.id);
      if (!entry) {
        const marker = L.marker([markerData.lat, markerData.lng], {
          icon: createMarkerIcon(markerData.kind, selected),
          title: markerData.title,
          keyboard: true,
        });
        marker.on('click', () => onMarkerClickRef.current?.(markerData.id));
        marker.addTo(map);
        entry = { marker, selected, popupKey: '' };
        markerLayerRef.current.set(markerData.id, entry);
      } else {
        entry.marker.setLatLng([markerData.lat, markerData.lng]);
        if (entry.selected !== selected) {
          entry.marker.setIcon(createMarkerIcon(markerData.kind, selected));
          entry.selected = selected;
        }
      }

      const nextPopupKey = markerPopupKey(markerData);
      if (entry.popupKey !== nextPopupKey) {
        entry.marker.bindPopup(buildPopupElement(markerData), { maxWidth: 260 });
        entry.popupKey = nextPopupKey;
      }

      if (
        markerData.kind === 'rider' &&
        typeof markerData.accuracy === 'number' &&
        markerData.accuracy > 0 &&
        markerData.accuracy <= 300
      ) {
        let circle = accuracyLayerRef.current.get(markerData.id);
        if (!circle) {
          circle = L.circle([markerData.lat, markerData.lng], {
            radius: markerData.accuracy,
            color: '#C98A3E',
            weight: 1,
            fillColor: '#C98A3E',
            fillOpacity: 0.12,
          }).addTo(map);
          accuracyLayerRef.current.set(markerData.id, circle);
        } else {
          circle.setLatLng([markerData.lat, markerData.lng]);
          circle.setRadius(markerData.accuracy);
        }
      }
    }

    const fitSignature = `${fitKey}|${Array.from(liveIds).sort().join(',')}`;
    if (autoFit && validMarkers.length > 0 && lastFitKeyRef.current !== fitSignature) {
      lastFitKeyRef.current = fitSignature;
      const bounds = L.latLngBounds(
        validMarkers.map((marker) => [marker.lat, marker.lng] as [number, number]),
      );
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    }
  }, [markers, autoFit, fitKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusMarkerId) return;
    const entry = markerLayerRef.current.get(focusMarkerId);
    if (!entry) return;
    map.flyTo(entry.marker.getLatLng(), Math.max(map.getZoom(), 15), { duration: 0.6 });
    entry.marker.openPopup();
  }, [focusMarkerId, focusTick]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={ariaLabel}
      className={`w-full rounded-xl overflow-hidden border border-[#E8DDD0] bg-[#EFE7DC] ${heightClass}`}
    />
  );
}
