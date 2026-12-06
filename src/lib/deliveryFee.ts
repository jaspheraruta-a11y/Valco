export interface Coordinates {
  lat: number;
  lng: number;
}

export const VALCO_STORE_COORDS: Coordinates = {
  lat: 7.9067379,
  lng: 125.091239,
};

export interface ValenciaBarangayPoint {
  name: string;
  lat: number;
  lng: number;
}

// Reference centroids for Valencia City, Bukidnon barangays (used for fast nearest-barangay fallback)
export const VALENCIA_BARANGAY_COORDS: ValenciaBarangayPoint[] = [
  { name: 'Poblacion', lat: 7.9064, lng: 125.0942 },
  { name: 'Lumbo', lat: 7.8935, lng: 125.0989 },
  { name: 'Bagontaas', lat: 7.9242, lng: 125.0884 },
  { name: 'Batangan', lat: 7.9012, lng: 125.1095 },
  { name: 'Kahaponan', lat: 7.8824, lng: 125.1268 },
  { name: 'Tongantongan', lat: 7.9016, lng: 125.0686 },
  { name: 'Mailag', lat: 7.9628, lng: 125.0846 },
  { name: 'Sugod', lat: 7.9436, lng: 125.0928 },
  { name: 'Pinatilan', lat: 7.8789, lng: 125.0764 },
  { name: 'Sinayawan', lat: 7.8615, lng: 125.1062 },
  { name: 'San Carlos', lat: 7.9212, lng: 125.1145 },
  { name: 'San Isidro', lat: 7.9482, lng: 125.1235 },
  { name: 'Guinoyoran', lat: 7.8944, lng: 125.0392 },
  { name: 'Maapag', lat: 7.8562, lng: 125.0812 },
  { name: 'Tugaya', lat: 7.9218, lng: 125.0642 },
  { name: 'Nabag-o', lat: 7.8648, lng: 125.1342 },
  { name: 'Laligan', lat: 7.9295, lng: 125.1585 },
  { name: 'Barobo', lat: 7.8942, lng: 125.1518 },
  { name: 'Hindangon', lat: 7.8665, lng: 125.0495 },
  { name: 'Lurugan', lat: 7.9248, lng: 125.0215 },
  { name: 'Mabuhay', lat: 7.9445, lng: 125.1612 },
  { name: 'Concepcion', lat: 7.9885, lng: 125.0462 },
  { name: 'Banlag', lat: 7.9718, lng: 125.1365 },
  { name: 'Mt. Nebo', lat: 7.9592, lng: 125.0195 },
  { name: 'Catumbalon', lat: 7.8285, lng: 125.0912 },
  { name: 'Lilingayon', lat: 7.9162, lng: 124.9895 },
  { name: 'Colonia', lat: 7.8482, lng: 125.1185 },
  { name: 'Vintar', lat: 7.8415, lng: 125.1462 },
  { name: 'Dagat-Ki Davao', lat: 7.8195, lng: 125.1642 },
  { name: 'Lumbayao', lat: 7.9348, lng: 125.1955 },
  { name: 'Tongan-tongan', lat: 7.9016, lng: 125.0686 },
];

export interface PinDeliveryQuote {
  straightKm: number;
  estimatedRoadKm: number;
  fee: number;
  estimatedMinutes: number;
  baseFee: number;
}

const EARTH_RADIUS_KM = 6371;
const ROAD_DISTANCE_FACTOR = 1.25;
const BASE_DISTANCE_KM = 1.5;
const EXTRA_PER_KM_PHP = 15;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Deterministic delivery fee calculator shared between the browser Checkout UI
 * and authoritative server order creation (`POST /api/orders`).
 *
 * - Within 1.5 estimated road km from VALCO Cafe: baseFee (default ₱45)
 * - Beyond 1.5 km: baseFee + ₱15 per additional km, rounded to nearest ₱5
 */
export function calculatePinDeliveryQuote(
  pin: Coordinates,
  defaultBaseFee = 45,
): PinDeliveryQuote {
  const baseFee =
    Number.isFinite(defaultBaseFee) && defaultBaseFee > 0
      ? Math.round(defaultBaseFee)
      : 45;

  const rawStraightKm = haversineDistanceKm(VALCO_STORE_COORDS, pin);
  const straightKm = Math.round(rawStraightKm * 100) / 100;
  const estimatedRoadKm = Math.max(
    0.1,
    Math.round(rawStraightKm * ROAD_DISTANCE_FACTOR * 10) / 10,
  );

  let fee = baseFee;
  if (estimatedRoadKm > BASE_DISTANCE_KM) {
    const extraKm = estimatedRoadKm - BASE_DISTANCE_KM;
    const rawFee = baseFee + extraKm * EXTRA_PER_KM_PHP;
    fee = Math.max(baseFee, Math.round(rawFee / 5) * 5);
  }

  const estimatedMinutes = Math.max(10, Math.round(10 + estimatedRoadKm * 4));

  return {
    straightKm,
    estimatedRoadKm,
    fee,
    estimatedMinutes,
    baseFee,
  };
}

export function findNearestValenciaBarangay(pin: Coordinates): string {
  let nearest = VALENCIA_BARANGAY_COORDS[0];
  let bestDist = Infinity;

  for (const brgy of VALENCIA_BARANGAY_COORDS) {
    if (brgy.name === 'Tongan-tongan') continue;
    const dist = haversineDistanceKm(pin, brgy);
    if (dist < bestDist) {
      bestDist = dist;
      nearest = brgy;
    }
  }

  return nearest.name;
}

function normalizeLabel(value: string): string {
  return value
    .toLowerCase()
    .replace(/^barangay\s+/i, '')
    .replace(/^brgy\.?\s+/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Matches a detected Valencia City barangay name to an existing delivery zone label
 * if one matches (e.g. "Batangan" -> "Batangan / Kahaponan"), otherwise returns
 * the clean detected barangay name so the Valencia City Barangay field always
 * auto-fills accurately.
 */
export function matchZoneBarangay(
  detectedBarangay: string,
  availableZones: string[],
): string {
  const clean = detectedBarangay
    .replace(/^barangay\s+/i, '')
    .replace(/^brgy\.?\s+/i, '')
    .trim();

  if (!clean) {
    return availableZones[0] ?? 'Poblacion';
  }

  const targetNorm = normalizeLabel(clean);

  // 1. Exact normalized match
  for (const zone of availableZones) {
    if (normalizeLabel(zone) === targetNorm) {
      return zone;
    }
  }

  // 2. Slash/comma-separated zone segment match (e.g. "Batangan / Kahaponan")
  for (const zone of availableZones) {
    const parts = zone.split(/[\/,&]/).map((p) => normalizeLabel(p));
    if (
      parts.some(
        (part) =>
          part &&
          (part === targetNorm ||
            part.includes(targetNorm) ||
            targetNorm.includes(part)),
      )
    ) {
      return zone;
    }
  }

  return clean;
}
