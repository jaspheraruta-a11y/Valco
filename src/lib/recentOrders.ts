export type TrackableRecordType = 'order' | 'party_platter' | 'reservation' | 'event_inquiry';

export interface RecentOrderEntry {
  referenceCode: string;
  recordType: TrackableRecordType;
  label: string;
  totalAmount?: number;
  trackingToken?: string;
  createdAt: string;
}

const STORAGE_KEY = 'valco_recent_orders_v1';
const MAX_RECENT = 12;

// In-memory cache ensures tokens survive SPA navigation even if browser iframe blocks localStorage
let memoryOrders: RecentOrderEntry[] = [];

function parseStoredList(raw: string | null): RecentOrderEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RecentOrderEntry =>
        Boolean(item && typeof item.referenceCode === 'string' && typeof item.recordType === 'string'),
    );
  } catch {
    return [];
  }
}

function mergeLists(primary: RecentOrderEntry[], secondary: RecentOrderEntry[]): RecentOrderEntry[] {
  const byRef = new Map<string, RecentOrderEntry>();
  for (const item of [...secondary, ...primary]) {
    const ref = item.referenceCode.trim().replace(/^#/, '').toUpperCase();
    if (!ref) continue;
    const prev = byRef.get(ref);
    byRef.set(ref, {
      ...prev,
      ...item,
      referenceCode: ref,
      trackingToken: item.trackingToken || prev?.trackingToken,
      createdAt: item.createdAt || prev?.createdAt || new Date().toISOString(),
    });
  }
  return Array.from(byRef.values())
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, MAX_RECENT);
}

export function getRecentOrders(): RecentOrderEntry[] {
  let localList: RecentOrderEntry[] = [];
  let sessionList: RecentOrderEntry[] = [];
  try {
    localList = parseStoredList(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    // Ignore storage access errors
  }
  try {
    sessionList = parseStoredList(window.sessionStorage.getItem(STORAGE_KEY));
  } catch {
    // Ignore storage access errors
  }
  const merged = mergeLists(memoryOrders, mergeLists(sessionList, localList));
  memoryOrders = merged;
  return merged;
}

export function getOrderTrackingToken(referenceCode: string): string | null {
  const normalizedRef = referenceCode.trim().replace(/^#/, '').toUpperCase();
  if (!normalizedRef) return null;
  const match = getRecentOrders().find((item) => item.referenceCode === normalizedRef);
  return match?.trackingToken || null;
}

export function saveRecentOrder(entry: Omit<RecentOrderEntry, 'createdAt'>) {
  const normalizedRef = entry.referenceCode.trim().replace(/^#/, '').toUpperCase();
  if (!normalizedRef) return;
  const all = getRecentOrders();
  const existing = all.find((i) => i.referenceCode === normalizedRef);
  const current = all.filter((i) => i.referenceCode !== normalizedRef);
  const next: RecentOrderEntry[] = [
    {
      ...existing,
      ...entry,
      referenceCode: normalizedRef,
      trackingToken: entry.trackingToken || existing?.trackingToken,
      createdAt: existing?.createdAt || new Date().toISOString(),
    },
    ...current,
  ].slice(0, MAX_RECENT);

  memoryOrders = next;
  const serialized = JSON.stringify(next);
  try {
    window.localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    // Ignore storage quota or iframe restrictions
  }
  try {
    window.sessionStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    // Ignore storage quota or iframe restrictions
  }
}

export function clearRecentOrders() {
  memoryOrders = [];
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
