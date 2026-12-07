import express, { Request, Response } from 'express';
import crypto from 'crypto';
import multer from 'multer';
import { getSupabaseAdmin, getSupabaseConfigStatus } from '../lib/supabase/server.ts';
import { ensureSupabaseSeeded } from '../lib/supabase/seed.ts';
import {
  AuthRequest,
  requireAdmin,
  requireAdminOnly,
  requireAuth,
  requireRider,
} from '../middleware/auth.ts';
import {
  computeStoreStatus,
  getManilaNowParts,
  validateScheduledOrderWindow,
} from '../lib/schedule.ts';
import {
  broadcastAdminEvent,
  broadcastOrderTrackUpdate,
  dispatchExternalNotification,
  registerAdminSseClient,
  registerOrderTrackClient,
} from '../lib/notifications.ts';
import { getPaymentGatewayStatus } from '../lib/payments.ts';
import {
  checkVerifyRateLimit,
  createOrderTrackingToken,
  normalizePhoneDigits,
  phonesMatch,
  verifyOrderTrackingToken,
} from '../lib/trackingToken.ts';
import {
  adminCategorySchema,
  adminProductSchema,
  adminStoreHoursSchema,
  adminStoreSettingsSchema,
  createEventInquirySchema,
  createOrderSchema,
  createPlatterOrderSchema,
  createReservationSchema,
} from '../lib/validations.ts';

import {
  calculatePinDeliveryQuote,
  findNearestValenciaBarangay,
  VALENCIA_BARANGAY_COORDS,
} from '../lib/deliveryFee.ts';

const router = express.Router();

const ALLOWED_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME[file.mimetype]) {
      return cb(new Error('Only JPG, PNG, and WebP images are allowed.'));
    }
    cb(null, true);
  },
});

function roundPhp(val: number): number {
  return Math.round(val * 100) / 100;
}

function makeReference(prefix: string): string {
  const manila = getManilaNowParts();
  const datePart = manila.isoDate.replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${datePart}-${rand}`;
}

function slugify(str: string): string {
  return (
    str
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') +
    '-' +
    crypto.randomBytes(2).toString('hex')
  );
}

// ============================================================================
// SNAKE_CASE -> CAMELCASE MAPPERS
// ============================================================================

function mapSettings(r: any) {
  return {
    id: r.id,
    cafeName: r.cafe_name,
    tagline: r.tagline,
    phoneNumber: r.phone_number,
    address: r.address,
    city: r.city,
    facebookUrl: r.facebook_url,
    instagramUrl: r.instagram_url,
    timezone: r.timezone,
    isTemporarilyClosed: r.is_temporarily_closed,
    temporaryClosureMessage: r.temporary_closure_message,
    isOnlineOrderingPaused: r.is_online_ordering_paused,
    pauseMessage: r.pause_message,
    isDeliveryEnabled: r.is_delivery_enabled,
    defaultDeliveryFee: r.default_delivery_fee,
    estimatedPrepMinutes: r.estimated_prep_minutes,
    platterLeadTimeHours: r.platter_lead_time_hours,
    platterDownpaymentPercent: r.platter_downpayment_percent,
    paymentQrUrl: r.payment_qr_url,
    paymentAccountName: r.payment_account_name,
    paymentAccountNumber: r.payment_account_number,
    cateringStartingPrice: r.catering_starting_price,
    updatedAt: r.updated_at,
  };
}

function mapHour(r: any) {
  return {
    id: r.id,
    dayOfWeek: r.day_of_week,
    dayName: r.day_name,
    isOpen: r.is_open,
    openTime: r.open_time,
    closeTime: r.close_time,
    dineInLastOrder: r.dine_in_last_order,
    pickupLastOrder: r.pickup_last_order,
    deliveryLastOrder: r.delivery_last_order,
    updatedAt: r.updated_at,
  };
}

function mapClosure(r: any) {
  return {
    id: r.id,
    closureDate: r.closure_date,
    reason: r.reason,
    isFullDay: r.is_full_day,
    openTime: r.open_time,
    closeTime: r.close_time,
    createdAt: r.created_at,
  };
}

function mapZone(r: any) {
  return {
    id: r.id,
    barangay: r.barangay,
    fee: r.fee,
    minOrderAmount: r.min_order_amount,
    estimatedMinutes: r.estimated_minutes,
    isActive: r.is_active,
  };
}

function mapCategory(r: any) {
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    sectionType: r.section_type,
    displayOrder: r.display_order,
    isActive: r.is_active,
  };
}

function parseFallbackPin(
  landmark?: string | null,
  instructions?: string | null,
): { lat: number | null; lng: number | null } {
  const sources = [landmark || '', instructions || ''];
  for (const text of sources) {
    const match = text.match(/(?:PIN:|Map Pin:)\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i);
    if (match) {
      const lat = Number(match[1]);
      const lng = Number(match[2]);
      if (!Number.isNaN(lat) && !Number.isNaN(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        return { lat, lng };
      }
    }
  }
  return { lat: null, lng: null };
}

function parseFallbackRider(instructions?: string | null): {
  riderId: string | null;
  riderName: string | null;
} {
  if (!instructions) return { riderId: null, riderName: null };
  const match = instructions.match(/\[RIDER:([^|\]]+)\|([^\]]+)\]/);
  if (match) {
    return { riderId: match[1].trim(), riderName: match[2].trim() };
  }
  return { riderId: null, riderName: null };
}

interface StoredOrderReview {
  rating: number;
  comment: string | null;
  createdAt: string;
}

function parseFallbackReview(notes?: string | null): StoredOrderReview | null {
  if (!notes) return null;
  const match = notes.match(/\[REVIEW:([A-Za-z0-9_-]+)\]/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8'));
    const rating = Number(parsed?.r ?? parsed?.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return null;
    const rawComment = typeof parsed?.c === 'string' ? parsed.c : typeof parsed?.comment === 'string' ? parsed.comment : '';
    const comment = rawComment.trim() || null;
    const createdAt =
      typeof parsed?.t === 'string'
        ? parsed.t
        : typeof parsed?.createdAt === 'string'
          ? parsed.createdAt
          : new Date().toISOString();
    return { rating, comment, createdAt };
  } catch {
    return null;
  }
}

function stripInternalOrderTags(instructions?: string | null): string | null {
  if (!instructions) return null;
  const cleaned = instructions
    .replace(/\s*\[RIDER:[^\]]+\]/g, '')
    .replace(/\s*\[REVIEW:[A-Za-z0-9_-]+\]/g, '')
    .replace(/\s*\|\s*Map Pin:\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?/gi, '')
    .replace(/^Map Pin:\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*$/gi, '')
    .trim();
  return cleaned || null;
}

async function persistOrderRiderAssignment(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  orderRow: any,
  riderId: string | null,
  riderName: string | null,
  extraUpdates: Record<string, any> = {},
) {
  const nowIso = new Date().toISOString();
  const nativeUpdate = {
    ...extraUpdates,
    rider_id: riderId,
    rider_name: riderName,
    updated_at: nowIso,
  };
  const primary = await supabase
    .from('orders')
    .update(nativeUpdate)
    .eq('id', orderRow.id)
    .select()
    .maybeSingle();

  if (!primary.error) return primary;

  if (primary.error.code === '42703') {
    const baseText = String(orderRow.special_instructions || '')
      .replace(/\s*\[RIDER:[^\]]+\]/g, '')
      .trim();
    const safeName = riderName ? riderName.replace(/[\[\]|]/g, '').slice(0, 80) : '';
    const encoded =
      riderId && safeName
        ? [baseText, `[RIDER:${riderId}|${safeName}]`].filter(Boolean).join(' ')
        : baseText || null;

    return supabase
      .from('orders')
      .update({
        ...extraUpdates,
        special_instructions: encoded,
        updated_at: nowIso,
      })
      .eq('id', orderRow.id)
      .select()
      .maybeSingle();
  }

  return primary;
}

function mapOrder(r: any) {
  const fallbackPin =
    typeof r.delivery_latitude === 'number' && typeof r.delivery_longitude === 'number'
      ? { lat: r.delivery_latitude, lng: r.delivery_longitude }
      : parseFallbackPin(r.delivery_landmark, r.special_instructions);
  const fallbackRider = r.rider_id
    ? { riderId: r.rider_id as string, riderName: (r.rider_name as string) || null }
    : parseFallbackRider(r.special_instructions);

  return {
    id: r.id,
    orderReference: r.order_reference,
    customerId: r.customer_id,
    customerName: r.customer_name,
    customerPhone: r.customer_phone,
    customerEmail: r.customer_email,
    fulfillmentType: r.fulfillment_type,
    orderTiming: r.order_timing,
    scheduledDate: r.scheduled_date,
    scheduledTime: r.scheduled_time,
    deliveryAddress: r.delivery_address,
    deliveryBarangay: r.delivery_barangay,
    deliveryLatitude: fallbackPin.lat,
    deliveryLongitude: fallbackPin.lng,
    guestCount: r.guest_count,
    specialInstructions: stripInternalOrderTags(r.special_instructions),
    subtotal: r.subtotal,
    deliveryFee: r.delivery_fee,
    totalAmount: r.total_amount,
    status: r.status,
    paymentMethod: r.payment_method,
    paymentStatus: r.payment_status,
    estimatedPrepMinutes: r.estimated_prep_minutes,
    riderId: fallbackRider.riderId,
    riderName: fallbackRider.riderName,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapReservation(r: any) {
  return {
    id: r.id,
    referenceCode: r.reference_code,
    customerName: r.customer_name,
    contactNumber: r.contact_number,
    reservationDate: r.reservation_date,
    arrivalTime: r.arrival_time,
    guestCount: r.guest_count,
    needsLongTable: r.needs_long_table,
    preferredGroupMealId: r.preferred_group_meal_id,
    preferredGroupMealName: r.preferred_group_meal_name,
    specialRequests: r.special_requests,
    status: r.status,
    adminNotes: r.admin_notes,
    createdAt: r.created_at,
  };
}

function mapPlatterOrder(r: any) {
  return {
    id: r.id,
    referenceCode: r.reference_code,
    customerName: r.customer_name,
    contactNumber: r.contact_number,
    fulfillmentType: r.fulfillment_type,
    deliveryAddress: r.delivery_address,
    deliveryBarangay: r.delivery_barangay,
    preferredDate: r.preferred_date,
    preferredTime: r.preferred_time,
    itemsJson: r.items_json,
    subtotal: r.subtotal,
    deliveryFee: r.delivery_fee,
    totalAmount: r.total_amount,
    downpaymentRequired: r.downpayment_required,
    specialInstructions: r.special_instructions,
    status: r.status,
    adminNotes: r.admin_notes,
    createdAt: r.created_at,
  };
}

function mapEventInquiry(r: any) {
  const fallbackPin =
    typeof r.venue_latitude === 'number' && typeof r.venue_longitude === 'number'
      ? { lat: r.venue_latitude, lng: r.venue_longitude }
      : parseFallbackPin(r.additional_requests);

  return {
    id: r.id,
    referenceCode: r.reference_code,
    fullName: r.full_name,
    contactNumber: r.contact_number,
    email: r.email,
    eventType: r.event_type,
    eventDate: r.event_date,
    eventVenue: r.event_venue,
    venueLatitude: fallbackPin.lat,
    venueLongitude: fallbackPin.lng,
    estimatedGuests: r.estimated_guests,
    preferredPackage: r.preferred_package,
    additionalRequests: stripInternalOrderTags(r.additional_requests),
    status: r.status,
    adminNotes: r.admin_notes,
    createdAt: r.created_at,
  };
}

function mapCustomer(r: any) {
  return {
    id: r.id,
    fullName: r.full_name,
    phone: r.phone,
    email: r.email,
    defaultAddress: r.default_address,
    defaultBarangay: r.default_barangay,
    totalOrders: r.total_orders,
    totalSpent: r.total_spent,
    lastOrderAt: r.last_order_at,
  };
}

// Guard middleware so missing Supabase Secrets yield a clear actionable status
router.use((req, res, next) => {
  if (req.path === '/health/supabase') return next();
  const status = getSupabaseConfigStatus();
  if (!status.configured) {
    return res.status(503).json({
      code: 'SUPABASE_NOT_CONFIGURED',
      error:
        'Supabase credentials are not configured yet. Add VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SUPABASE_URL, and SUPABASE_SERVICE_ROLE_KEY in Settings -> Secrets, then run supabase/migrations/001_valco_schema.sql in your Supabase SQL Editor.',
    });
  }
  next();
});

router.get('/health/supabase', (_req: Request, res: Response) => {
  const status = getSupabaseConfigStatus();
  res.json({
    configured: status.configured,
    hasUrl: status.hasUrl,
    hasAnonKey: status.hasAnonKey,
    hasServiceRoleKey: status.hasServiceRoleKey,
    serverKeyRole: status.serverKeyRole,
  });
});

async function getStoreBootstrapData() {
  await ensureSupabaseSeeded();
  const supabase = getSupabaseAdmin();

  const [settingsRes, hoursRes, closuresRes, zonesRes] = await Promise.all([
    supabase.from('store_settings').select('*').eq('id', 1).single(),
    supabase.from('store_hours').select('*').order('day_of_week', { ascending: true }),
    supabase.from('special_closures').select('*').order('closure_date', { ascending: true }),
    supabase.from('delivery_zones').select('*').order('fee', { ascending: true }),
  ]);

  if (settingsRes.error) throw settingsRes.error;
  const settings = mapSettings(settingsRes.data);
  const hours = (hoursRes.data || []).map(mapHour);
  const closures = (closuresRes.data || []).map(mapClosure);
  const deliveryZones = (zonesRes.data || []).map(mapZone);
  const liveStatus = computeStoreStatus(hours, closures, settings);

  return {
    settings,
    hours,
    closures,
    deliveryZones,
    liveStatus,
    paymentGateway: getPaymentGatewayStatus(),
  };
}

async function getFullCatalog() {
  await ensureSupabaseSeeded();
  const supabase = getSupabaseAdmin();

  const [catsRes, prodsRes, modsRes, optsRes] = await Promise.all([
    supabase.from('categories').select('*').order('display_order', { ascending: true }),
    supabase.from('products').select('*').order('display_order', { ascending: true }),
    supabase.from('product_modifiers').select('*').order('display_order', { ascending: true }),
    supabase.from('modifier_options').select('*').order('display_order', { ascending: true }),
  ]);

  if (catsRes.error) throw catsRes.error;
  if (prodsRes.error) throw prodsRes.error;

  const categories = (catsRes.data || []).map(mapCategory);
  const catMap = new Map(categories.map((c) => [c.id, c]));

  const optsByMod = new Map<string, any[]>();
  for (const o of optsRes.data || []) {
    const list = optsByMod.get(o.modifier_id) || [];
    list.push({
      id: o.id,
      modifierId: o.modifier_id,
      name: o.name,
      priceDelta: o.price_delta,
      isDefault: o.is_default,
      isAvailable: o.is_available,
      displayOrder: o.display_order,
    });
    optsByMod.set(o.modifier_id, list);
  }

  const modsByProd = new Map<string, any[]>();
  for (const m of modsRes.data || []) {
    const list = modsByProd.get(m.product_id) || [];
    list.push({
      id: m.id,
      productId: m.product_id,
      name: m.name,
      selectionType: m.selection_type,
      isRequired: m.is_required,
      displayOrder: m.display_order,
      options: optsByMod.get(m.id) || [],
    });
    modsByProd.set(m.product_id, list);
  }

  const products = (prodsRes.data || []).map((p: any) => ({
    id: p.id,
    categoryId: p.category_id,
    categoryName: catMap.get(p.category_id)?.name || '',
    categorySlug: catMap.get(p.category_id)?.slug || '',
    name: p.name,
    slug: p.slug,
    description: p.description,
    price: p.price,
    imageUrl: p.image_url,
    productType: p.product_type,
    servingSize: p.serving_size,
    includedItems: p.included_items || [],
    isAvailable: p.is_available,
    isBestSeller: p.is_best_seller,
    isVegetarian: p.is_vegetarian,
    isComboUpsell: p.is_combo_upsell,
    displayOrder: p.display_order,
    modifiers: modsByProd.get(p.id) || [],
  }));

  return { categories, products };
}

// ============================================================================
// PUBLIC CUSTOMER ENDPOINTS
// ============================================================================

router.get('/bootstrap', async (_req: Request, res: Response) => {
  try {
    const [store, catalog] = await Promise.all([getStoreBootstrapData(), getFullCatalog()]);
    res.json({
      ...store,
      categories: catalog.categories.filter((c) => c.isActive),
      products: catalog.products,
    });
  } catch (error: any) {
    console.error('Supabase bootstrap error:', error);
    const msg =
      error?.code === '42P01' || error?.code === 'PGRST205'
        ? 'Database tables are not created yet. Run supabase/migrations/001_valco_schema.sql in your Supabase SQL Editor.'
        : 'Unable to load store data from Supabase.';
    res.status(500).json({ error: msg, code: error?.code });
  }
});

function formatPublicReviewerName(rawName?: string | null): string {
  const parts = String(rawName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'VALCO Guest';
  if (parts.length === 1) return parts[0].slice(0, 24);
  const first = parts[0].slice(0, 20);
  const lastInitial = parts[parts.length - 1][0]?.toUpperCase();
  return lastInitial ? `${first} ${lastInitial}.` : first;
}

// Public Verified Customer Reviews Feed (privacy-safe — no phone, email, address, or reference code)
router.get('/reviews', async (req: Request, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const rawLimit = Number(req.query.limit || 50);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, Math.floor(rawLimit))) : 50;

    const [tableRes, ordersRes, plattersRes, reservationsRes, inquiriesRes] = await Promise.all([
      supabase
        .from('order_reviews')
        .select('id, order_reference, record_type, customer_name, rating, comment, created_at')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('orders')
        .select('id, order_reference, customer_name, fulfillment_type, special_instructions, status')
        .eq('status', 'completed')
        .order('updated_at', { ascending: false })
        .limit(150),
      supabase
        .from('party_platter_orders')
        .select('id, reference_code, customer_name, fulfillment_type, special_instructions, status')
        .eq('status', 'completed')
        .order('updated_at', { ascending: false })
        .limit(60),
      supabase
        .from('reservations')
        .select('id, reference_code, customer_name, special_requests, status')
        .eq('status', 'completed')
        .order('updated_at', { ascending: false })
        .limit(60),
      supabase
        .from('event_inquiries')
        .select('id, reference_code, full_name, additional_requests, status')
        .eq('status', 'completed')
        .order('updated_at', { ascending: false })
        .limit(60),
    ]);

    const fulfillmentByRef = new Map<string, string | null>();
    for (const o of ordersRes.data || []) {
      if (o.order_reference) {
        fulfillmentByRef.set(String(o.order_reference).toUpperCase(), o.fulfillment_type || null);
      }
    }
    for (const p of plattersRes.data || []) {
      if (p.reference_code) {
        fulfillmentByRef.set(String(p.reference_code).toUpperCase(), p.fulfillment_type || null);
      }
    }

    const byRef = new Map<
      string,
      {
        id: string;
        reviewerName: string;
        rating: number;
        comment: string | null;
        recordType: 'order' | 'party_platter' | 'reservation' | 'event_inquiry';
        fulfillmentType: string | null;
        createdAt: string;
      }
    >();

    if (!tableRes.error && Array.isArray(tableRes.data)) {
      for (const row of tableRes.data) {
        const ref = String(row.order_reference || '').toUpperCase();
        const rating = Number(row.rating);
        if (!ref || !Number.isInteger(rating) || rating < 1 || rating > 5) continue;
        byRef.set(ref, {
          id: String(row.id),
          reviewerName: formatPublicReviewerName(row.customer_name),
          rating,
          comment: row.comment ? String(row.comment).trim() : null,
          recordType: (row.record_type as any) || 'order',
          fulfillmentType: fulfillmentByRef.get(ref) || null,
          createdAt: row.created_at,
        });
      }
    }

    for (const o of ordersRes.data || []) {
      const ref = String(o.order_reference || '').toUpperCase();
      if (!ref || byRef.has(ref)) continue;
      const fb = parseFallbackReview(o.special_instructions);
      if (!fb) continue;
      byRef.set(ref, {
        id: `ord-${o.id}`,
        reviewerName: formatPublicReviewerName(o.customer_name),
        rating: fb.rating,
        comment: fb.comment,
        recordType: 'order',
        fulfillmentType: o.fulfillment_type || null,
        createdAt: fb.createdAt,
      });
    }

    for (const p of plattersRes.data || []) {
      const ref = String(p.reference_code || '').toUpperCase();
      if (!ref || byRef.has(ref)) continue;
      const fb = parseFallbackReview(p.special_instructions);
      if (!fb) continue;
      byRef.set(ref, {
        id: `plt-${p.id}`,
        reviewerName: formatPublicReviewerName(p.customer_name),
        rating: fb.rating,
        comment: fb.comment,
        recordType: 'party_platter',
        fulfillmentType: p.fulfillment_type || null,
        createdAt: fb.createdAt,
      });
    }

    for (const r of reservationsRes.data || []) {
      const ref = String(r.reference_code || '').toUpperCase();
      if (!ref || byRef.has(ref)) continue;
      const fb = parseFallbackReview(r.special_requests);
      if (!fb) continue;
      byRef.set(ref, {
        id: `res-${r.id}`,
        reviewerName: formatPublicReviewerName(r.customer_name),
        rating: fb.rating,
        comment: fb.comment,
        recordType: 'reservation',
        fulfillmentType: 'dine_in',
        createdAt: fb.createdAt,
      });
    }

    for (const q of inquiriesRes.data || []) {
      const ref = String(q.reference_code || '').toUpperCase();
      if (!ref || byRef.has(ref)) continue;
      const fb = parseFallbackReview(q.additional_requests);
      if (!fb) continue;
      byRef.set(ref, {
        id: `cat-${q.id}`,
        reviewerName: formatPublicReviewerName(q.full_name),
        rating: fb.rating,
        comment: fb.comment,
        recordType: 'event_inquiry',
        fulfillmentType: null,
        createdAt: fb.createdAt,
      });
    }

    const allReviews = Array.from(byRef.values()).sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );

    const distribution: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let ratingSum = 0;
    for (const rv of allReviews) {
      const bucket = Math.max(1, Math.min(5, rv.rating)) as 1 | 2 | 3 | 4 | 5;
      distribution[bucket] += 1;
      ratingSum += rv.rating;
    }

    const totalReviews = allReviews.length;
    const averageRating = totalReviews > 0 ? Math.round((ratingSum / totalReviews) * 10) / 10 : 0;

    return res.json({
      averageRating,
      totalReviews,
      distribution,
      reviews: allReviews.slice(0, limit),
    });
  } catch (error) {
    console.error('Public reviews fetch failed:', error);
    return res.status(500).json({ error: 'Unable to load customer reviews right now.' });
  }
});

router.get('/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
  res.json({ user: req.dbUser });
});

// Reverse-geocode pinned delivery coordinates into Valencia City barangay, address, and distance-based delivery fee
router.get('/geocode/reverse', async (req: Request, res: Response) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
  }

  let defaultBaseFee = 45;
  try {
    await ensureSupabaseSeeded();
    const store = await getStoreBootstrapData();
    if (Number.isFinite(store.settings.defaultDeliveryFee) && store.settings.defaultDeliveryFee > 0) {
      defaultBaseFee = store.settings.defaultDeliveryFee;
    }
  } catch {
    // Keep default base fee if store bootstrap is momentarily unavailable
  }

  const quote = calculatePinDeliveryQuote({ lat, lng }, defaultBaseFee);
  const fallbackBarangay = findNearestValenciaBarangay({ lat, lng });

  let resolvedBarangay = fallbackBarangay;
  let resolvedAddress = `${fallbackBarangay}, Valencia City, Bukidnon`;
  let resolvedCity = 'Valencia City';
  let source: 'nominatim' | 'fallback' = 'fallback';

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);

  try {
    const url = new URL('https://nominatim.openstreetmap.org/reverse');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('lat', lat.toFixed(6));
    url.searchParams.set('lon', lng.toFixed(6));
    url.searchParams.set('zoom', '18');
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('accept-language', 'en');

    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent': 'VALCO-Cafe-ValenciaCity/1.0',
        Accept: 'application/json',
      },
    });

    if (response.ok) {
      const json: any = await response.json();
      const addr = json?.address || {};
      const knownBarangayMap = new Map(
        VALENCIA_BARANGAY_COORDS.map((b) => [b.name.toLowerCase(), b.name]),
      );

      const cleanBrgy = (val?: string) =>
        typeof val === 'string'
          ? val
              .replace(/^barangay\s+/i, '')
              .replace(/^brgy\.?\s+/i, '')
              .trim()
          : '';

      const rawCandidates = [
        addr.quarter,
        addr.suburb,
        addr.village,
        addr.city_district,
        addr.hamlet,
        addr.neighbourhood,
      ]
        .map(cleanBrgy)
        .filter(Boolean);

      // Prefer an exact known Valencia City barangay if present in any field
      const knownMatch = rawCandidates.find((c) => knownBarangayMap.has(c.toLowerCase()));
      const nonPurokCandidate = rawCandidates.find((c) => !/^(purok|sitio|zone)\b/i.test(c));

      if (knownMatch) {
        resolvedBarangay = knownBarangayMap.get(knownMatch.toLowerCase()) || knownMatch;
      } else if (nonPurokCandidate) {
        resolvedBarangay = nonPurokCandidate;
      }

      const cityName =
        addr.city || addr.town || addr.municipality || 'Valencia City';
      resolvedCity = String(cityName).trim() || 'Valencia City';

      const streetLine = [addr.house_number, addr.road || addr.pedestrian || addr.residential]
        .filter(Boolean)
        .join(' ')
        .trim();

      const landmarkOrPlace =
        typeof json?.name === 'string' &&
        json.name.trim() &&
        json.name.trim().toLowerCase() !== streetLine.toLowerCase() &&
        json.name.trim().toLowerCase() !== resolvedBarangay.toLowerCase()
          ? json.name.trim()
          : '';

      const purokPart = rawCandidates.find(
        (c) =>
          c.toLowerCase() !== resolvedBarangay.toLowerCase() &&
          /^(purok|sitio|zone|phase|block|subdivision)/i.test(c),
      );

      const parts: string[] = [];
      const pushUnique = (part?: string) => {
        if (!part) return;
        const trimmed = part.trim();
        if (!trimmed) return;
        if (!parts.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
          parts.push(trimmed);
        }
      };

      pushUnique(landmarkOrPlace);
      pushUnique(streetLine);
      pushUnique(purokPart);
      pushUnique(resolvedBarangay);
      pushUnique(resolvedCity);

      if (parts.length > 0) {
        resolvedAddress = parts.join(', ');
      }
      source = 'nominatim';
    }
  } catch {
    // Graceful fallback to nearest Valencia City barangay centroid
  } finally {
    clearTimeout(timeout);
  }

  return res.json({
    barangay: resolvedBarangay,
    address: resolvedAddress,
    city: resolvedCity,
    distanceKm: quote.estimatedRoadKm,
    straightKm: quote.straightKm,
    deliveryFee: quote.fee,
    estimatedMinutes: quote.estimatedMinutes,
    source,
  });
});

// Place Everyday / Scheduled Order (Server-authoritative pricing & availability)
router.post('/orders', async (req: Request, res: Response) => {
  try {
    await ensureSupabaseSeeded();
    const supabase = getSupabaseAdmin();
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please check your order details.',
      });
    }
    const data = parsed.data;

    if (data.idempotencyKey) {
      const { data: existing } = await supabase
        .from('orders')
        .select('*')
        .eq('idempotency_key', data.idempotencyKey)
        .maybeSingle();
      if (existing) {
        return res.status(200).json({
          order: mapOrder(existing),
          trackingToken: createOrderTrackingToken(
            existing.order_reference,
            existing.customer_phone,
          ),
          duplicate: true,
        });
      }
    }

    const store = await getStoreBootstrapData();
    if (store.settings.isOnlineOrderingPaused) {
      return res.status(400).json({
        error: store.settings.pauseMessage || 'Online ordering is currently paused.',
      });
    }

    if (data.fulfillmentType === 'delivery' && !store.settings.isDeliveryEnabled) {
      return res.status(400).json({
        error: 'Delivery is currently unavailable. Please choose Pickup or Dine-in.',
      });
    }

    if (data.orderTiming === 'asap') {
      if (!store.liveStatus.canOrderAsap[data.fulfillmentType]) {
        return res.status(400).json({
          error:
            "Same-day ASAP ordering is currently closed for this fulfillment option. Switch to 'Schedule Advance Order' to pre-order for our next opening.",
        });
      }
    } else {
      if (!data.scheduledDate || !data.scheduledTime) {
        return res
          .status(400)
          .json({ error: 'Please select a date and time for your scheduled order.' });
      }
      const win = validateScheduledOrderWindow(
        data.scheduledDate,
        data.scheduledTime,
        data.fulfillmentType,
        store.hours,
        store.closures,
      );
      if (!win.valid) return res.status(400).json({ error: win.reason });
    }

    let deliveryFee = 0;
    if (data.fulfillmentType === 'delivery') {
      if (!data.deliveryAddress || !data.deliveryBarangay) {
        return res
          .status(400)
          .json({ error: 'Complete delivery address and barangay are required.' });
      }
      if (
        typeof data.deliveryLatitude !== 'number' ||
        typeof data.deliveryLongitude !== 'number'
      ) {
        return res
          .status(400)
          .json({ error: 'Please pinpoint your delivery location on the map.' });
      }
      const pinQuote = calculatePinDeliveryQuote(
        { lat: data.deliveryLatitude, lng: data.deliveryLongitude },
        store.settings.defaultDeliveryFee,
      );
      deliveryFee = pinQuote.fee;
    }

    const productIds = Array.from(new Set(data.items.map((i) => i.productId)));
    const { data: dbProducts, error: pErr } = await supabase
      .from('products')
      .select('*')
      .in('id', productIds);
    if (pErr) throw pErr;
    const productMap = new Map((dbProducts || []).map((p: any) => [p.id, p]));

    const { data: dbMods } = await supabase
      .from('product_modifiers')
      .select('*')
      .in('product_id', productIds);
    const modMap = new Map((dbMods || []).map((m: any) => [m.id, m]));
    const modIds = (dbMods || []).map((m: any) => m.id);
    const { data: dbOpts } =
      modIds.length > 0
        ? await supabase.from('modifier_options').select('*').in('modifier_id', modIds)
        : { data: [] };
    const optMap = new Map((dbOpts || []).map((o: any) => [o.id, o]));

    let subtotal = 0;
    const computedItems: Array<{
      productId: string;
      productName: string;
      unitPrice: number;
      quantity: number;
      lineTotal: number;
      modifiers: Array<{ modifierName: string; optionName: string; priceDelta: number }>;
    }> = [];

    for (const item of data.items) {
      const prod: any = productMap.get(item.productId);
      if (!prod) {
        return res.status(400).json({ error: 'One or more items in your cart no longer exist.' });
      }
      if (prod.product_type === 'party_platter') {
        return res
          .status(400)
          .json({ error: 'Party platters must be ordered through the Party Platters page.' });
      }
      if (!prod.is_available) {
        return res.status(409).json({
          error: `"${prod.name}" is currently Sold Out. Please remove it from your cart.`,
        });
      }

      const prodMods = (dbMods || []).filter((m: any) => m.product_id === prod.id);
      const selectedOpts = item.selectedOptionIds
        .map((id) => optMap.get(id))
        .filter((o): o is any => Boolean(o));

      let modDeltaSum = 0;
      const itemModsSnapshot: Array<{
        modifierName: string;
        optionName: string;
        priceDelta: number;
      }> = [];

      for (const opt of selectedOpts) {
        const parentMod: any = modMap.get(opt.modifier_id);
        if (!parentMod || parentMod.product_id !== prod.id) continue;
        if (!opt.is_available) {
          return res.status(409).json({
            error: `Option "${opt.name}" on "${prod.name}" is unavailable.`,
          });
        }
        modDeltaSum += opt.price_delta;
        itemModsSnapshot.push({
          modifierName: parentMod.name,
          optionName: opt.name,
          priceDelta: opt.price_delta,
        });
      }

      for (const reqMod of prodMods.filter((m: any) => m.is_required)) {
        if (!selectedOpts.some((o: any) => o.modifier_id === reqMod.id)) {
          return res.status(400).json({ error: `Please select "${reqMod.name}" for ${prod.name}.` });
        }
      }

      const unitPrice = roundPhp(prod.price + modDeltaSum);
      const lineTotal = roundPhp(unitPrice * item.quantity);
      subtotal = roundPhp(subtotal + lineTotal);

      computedItems.push({
        productId: prod.id,
        productName: prod.name,
        unitPrice,
        quantity: item.quantity,
        lineTotal,
        modifiers: itemModsSnapshot,
      });
    }

    const totalAmount = roundPhp(subtotal + deliveryFee);
    const orderReference = makeReference('VAL');
    const initialPaymentStatus =
      data.paymentMethod === 'qr_gcash_maya' ? 'pending_verification' : 'unpaid';

    // Upsert customer
    const { data: existingCust, error: findCustErr } = await supabase
      .from('customers')
      .select('*')
      .eq('phone', data.customerPhone)
      .maybeSingle();
    if (findCustErr) console.error('Customer lookup error:', findCustErr);

    let customerId: string | null = null;
    if (existingCust) {
      const { data: updatedCust, error: updCustErr } = await supabase
        .from('customers')
        .update({
          full_name: data.customerName,
          email: data.customerEmail || existingCust.email,
          default_address: data.deliveryAddress || existingCust.default_address,
          default_barangay: data.deliveryBarangay || existingCust.default_barangay,
          total_orders: existingCust.total_orders + 1,
          total_spent: roundPhp(existingCust.total_spent + totalAmount),
          last_order_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingCust.id)
        .select('id')
        .single();
      if (updCustErr) console.error('Customer update error:', updCustErr);
      customerId = updatedCust?.id || existingCust.id;
    } else {
      const { data: createdCust, error: insCustErr } = await supabase
        .from('customers')
        .insert({
          full_name: data.customerName,
          phone: data.customerPhone,
          email: data.customerEmail || null,
          default_address: data.deliveryAddress || null,
          default_barangay: data.deliveryBarangay || null,
          total_orders: 1,
          total_spent: totalAmount,
          last_order_at: new Date().toISOString(),
        })
        .select('id')
        .single();
      if (insCustErr) console.error('Customer insert error:', insCustErr);
      customerId = createdCust?.id || null;
    }

    const baseOrderPayload: Record<string, any> = {
      order_reference: orderReference,
      customer_id: customerId,
      customer_name: data.customerName,
      customer_phone: data.customerPhone,
      customer_email: data.customerEmail || null,
      fulfillment_type: data.fulfillmentType,
      order_timing: data.orderTiming,
      scheduled_date: data.scheduledDate || null,
      scheduled_time: data.scheduledTime || null,
      delivery_address: data.deliveryAddress || null,
      delivery_barangay: data.deliveryBarangay || null,
      guest_count: data.guestCount || null,
      special_instructions: data.specialInstructions || null,
      subtotal,
      delivery_fee: deliveryFee,
      total_amount: totalAmount,
      status: 'new',
      payment_method: data.paymentMethod,
      payment_status: initialPaymentStatus,
      estimated_prep_minutes: store.settings.estimatedPrepMinutes,
      idempotency_key: data.idempotencyKey || null,
    };

    const hasDeliveryPin =
      data.fulfillmentType === 'delivery' &&
      typeof data.deliveryLatitude === 'number' &&
      typeof data.deliveryLongitude === 'number';

    const pinTag = hasDeliveryPin
      ? `PIN:${data.deliveryLatitude!.toFixed(6)},${data.deliveryLongitude!.toFixed(6)}`
      : null;

    let { data: createdOrder, error: orderErr } = await supabase
      .from('orders')
      .insert({
        ...baseOrderPayload,
        delivery_latitude: hasDeliveryPin ? data.deliveryLatitude : null,
        delivery_longitude: hasDeliveryPin ? data.deliveryLongitude : null,
      })
      .select()
      .single();

    // Graceful fallback if 002_delivery_map_pin.sql has not been applied to Supabase yet
    const isMissingPinColError = Boolean(
      orderErr &&
        (orderErr.code === 'PGRST204' ||
          orderErr.code === '42703' ||
          /delivery_latitude|delivery_longitude/i.test(orderErr.message || '')),
    );

    if (isMissingPinColError) {
      // Try storing pin tag cleanly in legacy delivery_landmark column first
      const retryWithLandmark = await supabase
        .from('orders')
        .insert({
          ...baseOrderPayload,
          delivery_landmark: pinTag,
        })
        .select()
        .single();

      if (
        retryWithLandmark.error &&
        (retryWithLandmark.error.code === 'PGRST204' ||
          retryWithLandmark.error.code === '42703' ||
          /delivery_landmark/i.test(retryWithLandmark.error.message || ''))
      ) {
        const mergedInstructions = [data.specialInstructions || '', pinTag || '']
          .filter(Boolean)
          .join(' | ');
        const retryBase = await supabase
          .from('orders')
          .insert({
            ...baseOrderPayload,
            special_instructions: mergedInstructions || null,
          })
          .select()
          .single();
        createdOrder = retryBase.data;
        orderErr = retryBase.error;
      } else {
        createdOrder = retryWithLandmark.data;
        orderErr = retryWithLandmark.error;
      }
    }

    if (orderErr || !createdOrder) {
      console.error('Supabase orders insert error:', orderErr);
      throw orderErr || new Error('Failed to create order');
    }

    for (const ci of computedItems) {
      const { data: oi, error: oiErr } = await supabase
        .from('order_items')
        .insert({
          order_id: createdOrder.id,
          product_id: ci.productId,
          product_name: ci.productName,
          unit_price: ci.unitPrice,
          quantity: ci.quantity,
          line_total: ci.lineTotal,
        })
        .select('id')
        .single();
      if (oiErr) console.error('Order item insert error:', oiErr);

      if (oi && ci.modifiers.length > 0) {
        const { error: oimErr } = await supabase.from('order_item_modifiers').insert(
          ci.modifiers.map((m) => ({
            order_item_id: oi.id,
            modifier_name: m.modifierName,
            option_name: m.optionName,
            price_delta: m.priceDelta,
          })),
        );
        if (oimErr) console.error('Order item modifiers insert error:', oimErr);
      }
    }

    const { data: createdPayment, error: payErr } = await supabase
      .from('payments')
      .insert({
        order_id: createdOrder.id,
        provider: 'manual',
        method: data.paymentMethod,
        amount: totalAmount,
        status: initialPaymentStatus,
        reference_number: data.paymentReferenceNumber || null,
      })
      .select('id')
      .single();
    if (payErr) console.error('Payment insert error:', payErr);

    const ev = {
      type: 'order_created' as const,
      reference: orderReference,
      summary: `New ${data.fulfillmentType.replace('_', ' ')} order from ${data.customerName} (₱${totalAmount.toFixed(2)})`,
      timestamp: new Date().toISOString(),
    };
    broadcastAdminEvent(ev);
    void dispatchExternalNotification(ev);

    res.status(201).json({
      order: {
        ...mapOrder(createdOrder),
        items: computedItems,
        paymentId: createdPayment?.id,
      },
      trackingToken: createOrderTrackingToken(
        createdOrder.order_reference,
        createdOrder.customer_phone,
      ),
    });
  } catch (error) {
    console.error('Supabase order creation failed:', error);
    res.status(500).json({ error: 'Could not place your order right now. Please try again.' });
  }
});

// Upload Payment Proof to private Supabase Storage bucket `payment-proofs`
router.post(
  '/orders/:reference/payment-proof',
  upload.single('proof'),
  async (req: Request, res: Response) => {
    try {
      const supabase = getSupabaseAdmin();
      const reference = req.params.reference;
      const phone = String(req.body.phone || '').trim();
      const referenceNumber = String(req.body.referenceNumber || '').trim();

      if (!req.file) {
        return res.status(400).json({ error: 'Please attach a valid JPG, PNG, or WebP receipt.' });
      }

      const { data: ord } = await supabase
        .from('orders')
        .select('*')
        .eq('order_reference', reference)
        .maybeSingle();

      if (!ord) return res.status(404).json({ error: 'Order reference not found.' });
      if (!phonesMatch(ord.customer_phone, phone)) {
        return res.status(403).json({ error: 'Contact number does not match this order.' });
      }

      const ext = ALLOWED_MIME[req.file.mimetype] || '.jpg';
      const storagePath = `${ord.order_reference}/${crypto.randomUUID()}${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from('payment-proofs')
        .upload(storagePath, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: false,
        });

      if (uploadErr) {
        console.error('Supabase storage proof upload failed:', uploadErr);
        return res.status(500).json({ error: 'Failed to store payment proof in Supabase Storage.' });
      }

      const { data: existingPay } = await supabase
        .from('payments')
        .select('*')
        .eq('order_id', ord.id)
        .maybeSingle();

      let paymentId = existingPay?.id;
      if (!paymentId) {
        const { data: newPay } = await supabase
          .from('payments')
          .insert({
            order_id: ord.id,
            provider: 'manual',
            method: ord.payment_method,
            amount: ord.total_amount,
            status: 'pending_verification',
            reference_number: referenceNumber || null,
          })
          .select('id')
          .single();
        paymentId = newPay?.id;
      } else {
        await supabase
          .from('payments')
          .update({
            status: 'pending_verification',
            reference_number: referenceNumber || existingPay.reference_number,
            updated_at: new Date().toISOString(),
          })
          .eq('id', paymentId);
      }

      await supabase
        .from('orders')
        .update({ payment_status: 'pending_verification', updated_at: new Date().toISOString() })
        .eq('id', ord.id);

      const { data: proof } = await supabase
        .from('payment_proofs')
        .insert({
          payment_id: paymentId,
          order_id: ord.id,
          file_url: storagePath,
          storage_path: storagePath,
          original_filename: req.file.originalname.slice(0, 120),
        })
        .select()
        .single();

      broadcastAdminEvent({
        type: 'payment_proof_uploaded',
        reference: ord.order_reference,
        summary: `Payment proof uploaded for ${ord.order_reference}`,
        timestamp: new Date().toISOString(),
      });
      broadcastOrderTrackUpdate(ord.order_reference, {
        paymentStatus: 'pending_verification',
      });

      res.status(201).json({ proof, paymentStatus: 'pending_verification' });
    } catch (error) {
      console.error('Payment proof upload error:', error);
      res.status(500).json({ error: 'Failed to upload payment proof.' });
    }
  },
);

type TrackableRecord =
  | { recordType: 'order'; reference: string; phone: string | null; email: string | null; row: any }
  | {
      recordType: 'party_platter';
      reference: string;
      phone: string | null;
      email: string | null;
      row: any;
    }
  | {
      recordType: 'reservation';
      reference: string;
      phone: string | null;
      email: string | null;
      row: any;
    }
  | {
      recordType: 'event_inquiry';
      reference: string;
      phone: string | null;
      email: string | null;
      row: any;
    };

const TRACK_ADMIN_EMAILS = new Set(['jaspheraruta@gmail.com']);

async function lookupTrackableRecord(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  ref: string,
): Promise<TrackableRecord | null> {
  const { data: ord, error: ordErr } = await supabase
    .from('orders')
    .select('*')
    .ilike('order_reference', ref)
    .maybeSingle();
  if (ordErr) console.error('Track orders lookup error:', ordErr);
  if (ord) {
    return {
      recordType: 'order',
      reference: ord.order_reference,
      phone: ord.customer_phone || null,
      email: ord.customer_email || null,
      row: ord,
    };
  }

  const { data: platter, error: pltErr } = await supabase
    .from('party_platter_orders')
    .select('*')
    .ilike('reference_code', ref)
    .maybeSingle();
  if (pltErr) console.error('Track platter lookup error:', pltErr);
  if (platter) {
    return {
      recordType: 'party_platter',
      reference: platter.reference_code,
      phone: platter.contact_number || null,
      email: null,
      row: platter,
    };
  }

  const { data: reservation, error: resErr } = await supabase
    .from('reservations')
    .select('*')
    .ilike('reference_code', ref)
    .maybeSingle();
  if (resErr) console.error('Track reservation lookup error:', resErr);
  if (reservation) {
    return {
      recordType: 'reservation',
      reference: reservation.reference_code,
      phone: reservation.contact_number || null,
      email: null,
      row: reservation,
    };
  }

  const { data: inquiry, error: inqErr } = await supabase
    .from('event_inquiries')
    .select('*')
    .ilike('reference_code', ref)
    .maybeSingle();
  if (inqErr) console.error('Track inquiry lookup error:', inqErr);
  if (inquiry) {
    return {
      recordType: 'event_inquiry',
      reference: inquiry.reference_code,
      phone: inquiry.contact_number || null,
      email: inquiry.email || null,
      row: inquiry,
    };
  }

  return null;
}

async function resolveTrackSessionViewer(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  req: Request,
): Promise<{ userId: string; email: string; isStaffOrAdmin: boolean } | null> {
  const authHeader = req.headers.authorization;
  const queryJwt = typeof req.query.authToken === 'string' ? req.query.authToken.trim() : '';
  const jwt =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : queryJwt;
  if (!jwt) return null;

  try {
    const { data, error } = await supabase.auth.getUser(jwt);
    if (error || !data.user) return null;
    const email = (data.user.email || '').toLowerCase();
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', data.user.id)
      .maybeSingle();
    const role = (profile?.role || '').toLowerCase();
    const isStaffOrAdmin =
      role === 'admin' || role === 'staff' || TRACK_ADMIN_EMAILS.has(email);
    return { userId: data.user.id, email, isStaffOrAdmin };
  } catch {
    return null;
  }
}

function getHeaderOrderToken(req: Request): string {
  const headerVal = req.headers['x-order-token'];
  if (typeof headerVal === 'string' && headerVal.trim()) return headerVal.trim();
  if (typeof req.query.token === 'string' && req.query.token.trim()) return req.query.token.trim();
  return '';
}

function isViewerAuthorizedForRecord(
  record: TrackableRecord,
  orderToken: string,
  viewer: { userId: string; email: string; isStaffOrAdmin: boolean } | null,
): boolean {
  if (orderToken && verifyOrderTrackingToken(record.reference, record.phone, orderToken)) {
    return true;
  }
  if (!viewer) return false;
  if (viewer.isStaffOrAdmin) return true;
  if (record.email && viewer.email && record.email.toLowerCase() === viewer.email) {
    return true;
  }
  if (record.recordType === 'order') {
    const fallbackRider = record.row.rider_id
      ? { riderId: record.row.rider_id as string }
      : parseFallbackRider(record.row.special_instructions);
    if (fallbackRider.riderId && fallbackRider.riderId === viewer.userId) {
      return true;
    }
  }
  return false;
}

// Verify Order Ownership via Reference Code + Checkout Mobile Number (for opening on another device)
router.post('/orders/track/verify', async (req: Request, res: Response) => {
  try {
    const forwarded = req.headers['x-forwarded-for'];
    const clientIp =
      (typeof forwarded === 'string' ? forwarded.split(',')[0]?.trim() : req.ip) || 'unknown';
    const rate = checkVerifyRateLimit(`track-verify:${clientIp}`);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({
        error: 'Too many verification attempts. Please wait a few minutes and try again.',
        code: 'RATE_LIMITED',
      });
    }

    const ref = String(req.body?.reference || '')
      .trim()
      .replace(/^#/, '')
      .toUpperCase();
    const phone = String(req.body?.phone || '').trim();

    if (!ref || ref.length < 4 || normalizePhoneDigits(phone).length < 7) {
      return res.status(400).json({
        error: 'Please enter both your order reference code and mobile number.',
      });
    }

    const supabase = getSupabaseAdmin();
    const record = await lookupTrackableRecord(supabase, ref);

    if (!record || !phonesMatch(record.phone, phone)) {
      return res.status(400).json({
        error:
          'Reference code and mobile number do not match any order. Please double-check both and try again.',
        code: 'VERIFICATION_FAILED',
      });
    }

    const trackingToken = createOrderTrackingToken(record.reference, record.phone);
    return res.json({
      trackingToken,
      referenceCode: record.reference,
      recordType: record.recordType,
    });
  } catch (error) {
    console.error('Order ownership verification failed:', error);
    return res.status(500).json({ error: 'Unable to verify order right now.' });
  }
});

function getRecordFallbackNotesField(record: TrackableRecord): {
  table: string;
  column: string;
  value: string | null;
  customerName: string;
} {
  if (record.recordType === 'order') {
    return {
      table: 'orders',
      column: 'special_instructions',
      value: record.row.special_instructions || null,
      customerName: String(record.row.customer_name || 'Guest'),
    };
  }
  if (record.recordType === 'party_platter') {
    return {
      table: 'party_platter_orders',
      column: 'special_instructions',
      value: record.row.special_instructions || null,
      customerName: String(record.row.customer_name || 'Guest'),
    };
  }
  if (record.recordType === 'reservation') {
    return {
      table: 'reservations',
      column: 'special_requests',
      value: record.row.special_requests || null,
      customerName: String(record.row.customer_name || 'Guest'),
    };
  }
  return {
    table: 'event_inquiries',
    column: 'additional_requests',
    value: record.row.additional_requests || null,
    customerName: String(record.row.full_name || 'Guest'),
  };
}

function isMissingReviewTableError(err: any): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    /order_reviews/i.test(String(err.message || ''))
  );
}

async function fetchReviewForRecord(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  record: TrackableRecord,
): Promise<StoredOrderReview | null> {
  const { data, error } = await supabase
    .from('order_reviews')
    .select('rating, comment, created_at')
    .ilike('order_reference', record.reference)
    .maybeSingle();

  if (!error && data) {
    return {
      rating: Number(data.rating),
      comment: data.comment || null,
      createdAt: data.created_at,
    };
  }

  const fallbackMeta = getRecordFallbackNotesField(record);
  return parseFallbackReview(fallbackMeta.value);
}

async function persistReviewForRecord(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  record: TrackableRecord,
  rating: number,
  comment: string | null,
): Promise<StoredOrderReview> {
  const nowIso = new Date().toISOString();
  const fallbackMeta = getRecordFallbackNotesField(record);

  const upsertPayload: Record<string, any> = {
    order_reference: record.reference,
    record_type: record.recordType,
    customer_name: fallbackMeta.customerName,
    rating,
    comment,
    updated_at: nowIso,
  };
  if (record.recordType === 'order') {
    upsertPayload.order_id = record.row.id;
  }

  const primary = await supabase
    .from('order_reviews')
    .upsert(upsertPayload, { onConflict: 'order_reference' })
    .select('rating, comment, created_at')
    .single();

  if (!primary.error && primary.data) {
    return {
      rating: Number(primary.data.rating),
      comment: primary.data.comment || null,
      createdAt: primary.data.created_at,
    };
  }

  if (primary.error && !isMissingReviewTableError(primary.error)) {
    throw primary.error;
  }

  // Fallback persistence when 004_order_reviews.sql has not been applied yet
  const encodedPayload = Buffer.from(
    JSON.stringify({ r: rating, c: comment || '', t: nowIso }),
    'utf8',
  ).toString('base64url');
  const baseNotes = String(fallbackMeta.value || '')
    .replace(/\s*\[REVIEW:[A-Za-z0-9_-]+\]/g, '')
    .trim();
  const updatedNotes = [baseNotes, `[REVIEW:${encodedPayload}]`].filter(Boolean).join(' ');

  const { error: fbErr } = await supabase
    .from(fallbackMeta.table)
    .update({
      [fallbackMeta.column]: updatedNotes,
      updated_at: nowIso,
    })
    .eq('id', record.row.id);

  if (fbErr) throw fbErr;
  return { rating, comment, createdAt: nowIso };
}

async function handlePrivateOrderLookup(
  req: Request,
  res: Response,
  rawRef: string,
  explicitToken?: string,
) {
  try {
    const supabase = getSupabaseAdmin();
    const ref = decodeURIComponent(rawRef || '')
      .trim()
      .replace(/^#/, '')
      .toUpperCase();

    if (!ref || ref.length < 4) {
      return res.status(400).json({ error: 'Please enter a valid reference code.' });
    }

    const orderToken = (explicitToken || '').trim() || getHeaderOrderToken(req);
    const viewer = await resolveTrackSessionViewer(supabase, req);

    const verificationRequiredPayload = {
      requiresVerification: true,
      order: null,
      code: 'ORDER_VERIFICATION_REQUIRED',
      message:
        'This order is private. Enter the mobile number used when placing it to view details.',
    };

    // Prevent unauthenticated reference enumeration: require either a device token or verified session
    if (!orderToken && !viewer) {
      return res.status(200).json(verificationRequiredPayload);
    }

    const record = await lookupTrackableRecord(supabase, ref);
    if (!record) {
      if (viewer?.isStaffOrAdmin || orderToken) {
        return res.status(404).json({
          error:
            'Order or booking reference not found. Please double-check your code (e.g. VAL-..., PLT-..., RES-..., or CAT-...).',
        });
      }
      return res.status(200).json(verificationRequiredPayload);
    }

    if (!isViewerAuthorizedForRecord(record, orderToken, viewer)) {
      return res.status(200).json(verificationRequiredPayload);
    }

    const existingReview = await fetchReviewForRecord(supabase, record);

    // 1. Everyday / Scheduled Cafe Orders (VAL-...)
    if (record.recordType === 'order') {
      const ord = record.row;
      const { data: items } = await supabase.from('order_items').select('*').eq('order_id', ord.id);
      const itemIds = (items || []).map((i: any) => i.id);
      const { data: mods } =
        itemIds.length > 0
          ? await supabase.from('order_item_modifiers').select('*').in('order_item_id', itemIds)
          : { data: [] };
      const { count: proofCount } = await supabase
        .from('payment_proofs')
        .select('*', { count: 'exact', head: true })
        .eq('order_id', ord.id);

      const fallbackPin =
        typeof ord.delivery_latitude === 'number' && typeof ord.delivery_longitude === 'number'
          ? { lat: ord.delivery_latitude, lng: ord.delivery_longitude }
          : parseFallbackPin(ord.delivery_landmark, ord.special_instructions);
      const fallbackRider = ord.rider_id
        ? { riderId: ord.rider_id as string, riderName: (ord.rider_name as string) || null }
        : parseFallbackRider(ord.special_instructions);

      return res.json({
        order: {
          recordType: 'order',
          orderReference: ord.order_reference,
          customerFirstName: String(ord.customer_name || 'Guest').split(' ')[0],
          fulfillmentType: ord.fulfillment_type,
          orderTiming: ord.order_timing,
          scheduledDate: ord.scheduled_date,
          scheduledTime: ord.scheduled_time,
          deliveryBarangay: ord.delivery_barangay,
          deliveryLatitude: fallbackPin.lat,
          deliveryLongitude: fallbackPin.lng,
          riderFirstName: fallbackRider.riderName
            ? String(fallbackRider.riderName).trim().split(/\s+/)[0]
            : null,
          guestCount: ord.guest_count,
          subtotal: ord.subtotal,
          deliveryFee: ord.delivery_fee,
          totalAmount: ord.total_amount,
          status: ord.status,
          paymentMethod: ord.payment_method,
          paymentStatus: ord.payment_status,
          estimatedPrepMinutes: ord.estimated_prep_minutes,
          hasPaymentProof: (proofCount ?? 0) > 0,
          review: existingReview,
          createdAt: ord.created_at,
          updatedAt: ord.updated_at,
          items: (items || []).map((it: any) => ({
            id: it.id,
            productName: it.product_name,
            unitPrice: it.unit_price,
            quantity: it.quantity,
            lineTotal: it.line_total,
            modifiers: (mods || [])
              .filter((m: any) => m.order_item_id === it.id)
              .map((m: any) => ({
                modifierName: m.modifier_name,
                optionName: m.option_name,
                priceDelta: m.price_delta,
              })),
          })),
        },
      });
    }

    // 2. Advance Party Platter Orders (PLT-...)
    if (record.recordType === 'party_platter') {
      const platter = record.row;
      const parsedItems = Array.isArray(platter.items_json)
        ? platter.items_json
        : typeof platter.items_json === 'string'
          ? JSON.parse(platter.items_json)
          : [];
      return res.json({
        order: {
          recordType: 'party_platter',
          orderReference: platter.reference_code,
          customerFirstName: String(platter.customer_name || 'Guest').split(' ')[0],
          fulfillmentType: platter.fulfillment_type,
          orderTiming: 'scheduled',
          scheduledDate: platter.preferred_date,
          scheduledTime: platter.preferred_time,
          deliveryBarangay: platter.delivery_barangay,
          subtotal: platter.subtotal,
          deliveryFee: platter.delivery_fee,
          totalAmount: platter.total_amount,
          downpaymentRequired: platter.downpayment_required,
          status: platter.status,
          paymentMethod: 'downpayment_upon_approval',
          paymentStatus: 'unpaid',
          review: existingReview,
          createdAt: platter.created_at,
          updatedAt: platter.updated_at,
          items: parsedItems.map((it: any, idx: number) => ({
            id: `${platter.id}-${idx}`,
            productName: it.productName || it.name || 'Party Platter',
            unitPrice: it.unitPrice ?? it.price ?? 0,
            quantity: it.quantity ?? 1,
            lineTotal: it.lineTotal ?? (it.unitPrice ?? 0) * (it.quantity ?? 1),
            modifiers: [],
          })),
        },
      });
    }

    // 3. Group Meals & Long Table Reservations (RES-...)
    if (record.recordType === 'reservation') {
      const reservation = record.row;
      return res.json({
        order: {
          recordType: 'reservation',
          orderReference: reservation.reference_code,
          customerFirstName: String(reservation.customer_name || 'Guest').split(' ')[0],
          fulfillmentType: 'dine_in',
          orderTiming: 'scheduled',
          scheduledDate: reservation.reservation_date,
          scheduledTime: reservation.arrival_time,
          guestCount: reservation.guest_count,
          needsLongTable: reservation.needs_long_table,
          preferredGroupMealName: reservation.preferred_group_meal_name,
          status: reservation.status,
          review: existingReview,
          createdAt: reservation.created_at,
          updatedAt: reservation.updated_at,
          items: [],
        },
      });
    }

    // 4. VALCO Drink Station Event Catering Inquiries (CAT-...)
    const inquiry = record.row;
    const venuePin =
      typeof inquiry.venue_latitude === 'number' && typeof inquiry.venue_longitude === 'number'
        ? { lat: inquiry.venue_latitude, lng: inquiry.venue_longitude }
        : parseFallbackPin(inquiry.additional_requests);

    return res.json({
      order: {
        recordType: 'event_inquiry',
        orderReference: inquiry.reference_code,
        customerFirstName: String(inquiry.full_name || 'Guest').split(' ')[0],
        eventType: inquiry.event_type,
        eventDate: inquiry.event_date,
        eventVenue: inquiry.event_venue,
        venueLatitude: venuePin.lat,
        venueLongitude: venuePin.lng,
        estimatedGuests: inquiry.estimated_guests,
        preferredPackage: inquiry.preferred_package,
        status: inquiry.status,
        review: existingReview,
        createdAt: inquiry.created_at,
        updatedAt: inquiry.updated_at,
        items: [],
      },
    });
  } catch (error) {
    console.error('Track order failed:', error);
    res.status(500).json({ error: 'Unable to look up order status.' });
  }
}

// Track Order via JSON body (avoids custom headers / proxy stripping)
router.post('/orders/track/lookup', async (req: Request, res: Response) => {
  const ref = String(req.body?.reference || '');
  const trackingToken =
    typeof req.body?.trackingToken === 'string' ? req.body.trackingToken : undefined;
  return handlePrivateOrderLookup(req, res, ref, trackingToken);
});

// Submit Customer 1-5 Star Review for a Completed Order (Owner Only)
router.post('/orders/track/review', async (req: Request, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const ref = String(req.body?.reference || '')
      .trim()
      .replace(/^#/, '')
      .toUpperCase();
    const rating = Number(req.body?.rating);
    const rawComment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';
    const comment = rawComment ? rawComment.slice(0, 600) : null;
    const explicitToken =
      typeof req.body?.trackingToken === 'string' ? req.body.trackingToken.trim() : '';

    if (!ref || ref.length < 4) {
      return res.status(400).json({ error: 'Invalid order reference code.' });
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Please select a star rating from 1 to 5.' });
    }

    const orderToken = explicitToken || getHeaderOrderToken(req);
    const viewer = await resolveTrackSessionViewer(supabase, req);

    const record = await lookupTrackableRecord(supabase, ref);
    if (!record || !isViewerAuthorizedForRecord(record, orderToken, viewer)) {
      return res.status(401).json({
        error: 'Please verify your order first before submitting a review.',
      });
    }

    if (record.row.status !== 'completed') {
      return res.status(400).json({
        error: 'Reviews can only be submitted once your order has been completed.',
      });
    }

    const saved = await persistReviewForRecord(supabase, record, rating, comment);

    const starsText = '★'.repeat(saved.rating) + '☆'.repeat(5 - saved.rating);
    const ev = {
      type: 'review_submitted' as const,
      reference: record.reference,
      summary: `New ${saved.rating}/5 review (${starsText}) for ${record.reference}`,
      timestamp: new Date().toISOString(),
    };
    broadcastAdminEvent(ev);

    return res.status(201).json({ review: saved });
  } catch (error) {
    console.error('Submit order review failed:', error);
    return res.status(500).json({ error: 'Could not save your review right now. Please try again.' });
  }
});

// Track Order, Party Platter, Reservation, or Drink Station Inquiry (Private — Owner or Staff Only)
router.get('/orders/track/:reference', async (req: Request, res: Response) => {
  return handlePrivateOrderLookup(req, res, req.params.reference || '');
});

// Scoped Real-Time SSE Stream for a single verified customer order/booking reference
router.get('/orders/track/:reference/stream', async (req: Request, res: Response) => {
  try {
    const ref = decodeURIComponent(req.params.reference || '')
      .trim()
      .replace(/^#/, '')
      .toUpperCase();

    if (!ref || ref.length < 4) {
      return res.status(400).json({ error: 'Invalid reference code.' });
    }

    const supabase = getSupabaseAdmin();
    const orderToken = getHeaderOrderToken(req);
    const viewer = await resolveTrackSessionViewer(supabase, req);

    if (!orderToken && !viewer) {
      return res.status(403).json({ error: 'Order verification required.' });
    }

    const record = await lookupTrackableRecord(supabase, ref);
    if (!record || !isViewerAuthorizedForRecord(record, orderToken, viewer)) {
      return res.status(403).json({ error: 'Unauthorized order stream.' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(
      `data: ${JSON.stringify({ type: 'connected', reference: record.reference, timestamp: new Date().toISOString() })}\n\n`,
    );
    registerOrderTrackClient(record.reference, res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
    });
  } catch (error) {
    console.error('Order SSE stream auth failed:', error);
    return res.status(500).json({ error: 'Unable to open live order stream.' });
  }
});

// Group Meals & Long Table Reservation
router.post('/reservations', async (req: Request, res: Response) => {
  try {
    await ensureSupabaseSeeded();
    const supabase = getSupabaseAdmin();
    const parsed = createReservationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reservation' });
    }
    const data = parsed.data;
    let preferredGroupMealName: string | null = null;
    if (data.preferredGroupMealId) {
      const { data: foundMeal } = await supabase
        .from('products')
        .select('name')
        .eq('id', data.preferredGroupMealId)
        .maybeSingle();
      if (foundMeal) preferredGroupMealName = foundMeal.name;
    }

    const referenceCode = makeReference('RES');
    const { data: created, error } = await supabase
      .from('reservations')
      .insert({
        reference_code: referenceCode,
        customer_name: data.customerName,
        contact_number: data.contactNumber,
        reservation_date: data.reservationDate,
        arrival_time: data.arrivalTime,
        guest_count: data.guestCount,
        needs_long_table: data.guestCount >= 6 ? true : data.needsLongTable,
        preferred_group_meal_id: data.preferredGroupMealId || null,
        preferred_group_meal_name: preferredGroupMealName,
        special_requests: data.specialRequests || null,
        status: 'pending',
      })
      .select()
      .single();

    if (error) throw error;

    const ev = {
      type: 'reservation_created' as const,
      reference: referenceCode,
      summary: `Group reservation request (${data.guestCount} pax) from ${data.customerName}`,
      timestamp: new Date().toISOString(),
    };
    broadcastAdminEvent(ev);
    void dispatchExternalNotification(ev);

    res.status(201).json({
      reservation: mapReservation(created),
      trackingToken: createOrderTrackingToken(created.reference_code, created.contact_number),
    });
  } catch (error) {
    console.error('Reservation failed:', error);
    res.status(500).json({ error: 'Unable to submit reservation request.' });
  }
});

// Advance Party Platter Order
router.post('/party-platter-orders', async (req: Request, res: Response) => {
  try {
    await ensureSupabaseSeeded();
    const supabase = getSupabaseAdmin();
    const parsed = createPlatterOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid platter order' });
    }
    const data = parsed.data;
    const store = await getStoreBootstrapData();

    const leadHours = store.settings.platterLeadTimeHours || 24;
    const requestedMs = Date.parse(`${data.preferredDate}T${data.preferredTime}:00+08:00`);
    const minAllowedMs = Date.now() + leadHours * 60 * 60 * 1000;
    if (Number.isNaN(requestedMs) || requestedMs < minAllowedMs) {
      return res.status(400).json({
        error: `Party platters require at least ${leadHours} hours advance notice. Please choose a later date or time.`,
      });
    }

    const ids = Array.from(new Set(data.items.map((i) => i.productId)));
    const { data: dbPlatters } = await supabase.from('products').select('*').in('id', ids);
    const platterMap = new Map((dbPlatters || []).map((p: any) => [p.id, p]));

    let subtotal = 0;
    const itemsSnapshot = [];
    for (const item of data.items) {
      const p: any = platterMap.get(item.productId);
      if (!p || p.product_type !== 'party_platter') {
        return res.status(400).json({ error: 'Invalid party platter item selected.' });
      }
      if (!p.is_available) {
        return res.status(409).json({
          error: `"${p.name}" is temporarily unavailable. Please adjust your selection.`,
        });
      }
      const lineTotal = roundPhp(p.price * item.quantity);
      subtotal = roundPhp(subtotal + lineTotal);
      itemsSnapshot.push({
        productId: p.id,
        productName: p.name,
        unitPrice: p.price,
        quantity: item.quantity,
        lineTotal,
      });
    }

    let deliveryFee = 0;
    if (data.fulfillmentType === 'delivery') {
      if (!data.deliveryAddress || !data.deliveryBarangay) {
        return res.status(400).json({ error: 'Delivery address and barangay are required.' });
      }
      const zone = store.deliveryZones.find(
        (z) => z.isActive && z.barangay.toLowerCase() === data.deliveryBarangay!.toLowerCase(),
      );
      deliveryFee = zone ? zone.fee : store.settings.defaultDeliveryFee;
    }

    const totalAmount = roundPhp(subtotal + deliveryFee);
    const downpaymentRequired = roundPhp(
      (totalAmount * (store.settings.platterDownpaymentPercent || 0)) / 100,
    );
    const referenceCode = makeReference('PLT');

    const { data: created, error } = await supabase
      .from('party_platter_orders')
      .insert({
        reference_code: referenceCode,
        customer_name: data.customerName,
        contact_number: data.contactNumber,
        fulfillment_type: data.fulfillmentType,
        delivery_address: data.deliveryAddress || null,
        delivery_barangay: data.deliveryBarangay || null,
        preferred_date: data.preferredDate,
        preferred_time: data.preferredTime,
        items_json: itemsSnapshot,
        subtotal,
        delivery_fee: deliveryFee,
        total_amount: totalAmount,
        downpayment_required: downpaymentRequired,
        special_instructions: data.specialInstructions || null,
        status: 'pending',
      })
      .select()
      .single();

    if (error) throw error;

    const ev = {
      type: 'platter_order_created' as const,
      reference: referenceCode,
      summary: `Advance Party Platter order from ${data.customerName} (₱${totalAmount.toFixed(2)})`,
      timestamp: new Date().toISOString(),
    };
    broadcastAdminEvent(ev);
    void dispatchExternalNotification(ev);

    res.status(201).json({
      platterOrder: mapPlatterOrder(created),
      trackingToken: createOrderTrackingToken(created.reference_code, created.contact_number),
    });
  } catch (error) {
    console.error('Platter order failed:', error);
    res.status(500).json({ error: 'Unable to submit party platter order.' });
  }
});

// VALCO Drink Station Event Inquiry
router.post('/event-inquiries', async (req: Request, res: Response) => {
  try {
    await ensureSupabaseSeeded();
    const supabase = getSupabaseAdmin();
    const parsed = createEventInquirySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid inquiry' });
    }
    const data = parsed.data;
    const referenceCode = makeReference('CAT');

    const hasVenuePin =
      typeof data.venueLatitude === 'number' && typeof data.venueLongitude === 'number';

    const baseInsert = {
      reference_code: referenceCode,
      full_name: data.fullName,
      contact_number: data.contactNumber,
      email: data.email || null,
      event_type: data.eventType,
      event_date: data.eventDate,
      event_venue: data.eventVenue,
      estimated_guests: data.estimatedGuests,
      preferred_package: data.preferredPackage,
      additional_requests: data.additionalRequests || null,
      status: 'new',
    };

    let created: any = null;
    let insertError: any = null;

    if (hasVenuePin) {
      const primary = await supabase
        .from('event_inquiries')
        .insert({
          ...baseInsert,
          venue_latitude: data.venueLatitude,
          venue_longitude: data.venueLongitude,
        })
        .select()
        .single();

      if (!primary.error) {
        created = primary.data;
      } else if (primary.error.code === '42703') {
        const pinTag = `Map Pin: ${Number(data.venueLatitude).toFixed(6)}, ${Number(data.venueLongitude).toFixed(6)}`;
        const combinedNotes = data.additionalRequests
          ? `${data.additionalRequests} | ${pinTag}`
          : pinTag;
        const fallback = await supabase
          .from('event_inquiries')
          .insert({
            ...baseInsert,
            additional_requests: combinedNotes,
          })
          .select()
          .single();
        created = fallback.data;
        insertError = fallback.error;
      } else {
        insertError = primary.error;
      }
    } else {
      const resInsert = await supabase
        .from('event_inquiries')
        .insert(baseInsert)
        .select()
        .single();
      created = resInsert.data;
      insertError = resInsert.error;
    }

    if (insertError || !created) throw insertError || new Error('Failed to create event inquiry');

    const ev = {
      type: 'event_inquiry_created' as const,
      reference: referenceCode,
      summary: `VALCO Drink Station quote request for ${data.eventType} (${data.estimatedGuests} guests)`,
      timestamp: new Date().toISOString(),
    };
    broadcastAdminEvent(ev);
    void dispatchExternalNotification(ev);

    res.status(201).json({
      inquiry: mapEventInquiry(created),
      trackingToken: createOrderTrackingToken(created.reference_code, created.contact_number),
    });
  } catch (error) {
    console.error('Event inquiry failed:', error);
    res.status(500).json({ error: 'Unable to submit catering inquiry.' });
  }
});

// ============================================================================
// ADMIN PROTECTED ENDPOINTS (Supabase Auth + profiles RBAC)
// ============================================================================

router.get('/admin/events', requireAdmin, (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ type: 'connected', timestamp: new Date().toISOString() })}\n\n`);
  registerAdminSseClient(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(`: heartbeat\n\n`);
    } catch {
      clearInterval(heartbeat);
    }
  }, 25000);

  req.on('close', () => clearInterval(heartbeat));
});

router.get('/admin/overview', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    await ensureSupabaseSeeded();
    const supabase = getSupabaseAdmin();
    const [ordersRes, resRes, inqRes, pltRes, itemsRes] = await Promise.all([
      supabase.from('orders').select('*').order('created_at', { ascending: false }),
      supabase.from('reservations').select('*').order('created_at', { ascending: false }),
      supabase.from('event_inquiries').select('*').order('created_at', { ascending: false }),
      supabase.from('party_platter_orders').select('*').order('created_at', { ascending: false }),
      supabase.from('order_items').select('*'),
    ]);

    const allOrders = (ordersRes.data || []).map(mapOrder);
    const allReservations = resRes.data || [];
    const allInquiries = inqRes.data || [];
    const allPlatters = pltRes.data || [];
    const allItems = itemsRes.data || [];

    const manila = getManilaNowParts();
    const todayOrders = allOrders.filter(
      (o) => getManilaNowParts(new Date(o.createdAt)).isoDate === manila.isoDate,
    );
    const todaySales = roundPhp(
      todayOrders.filter((o) => o.status !== 'cancelled').reduce((a, o) => a + o.totalAmount, 0),
    );

    const dailyMap = new Map<string, { date: string; sales: number; orders: number }>();
    for (let i = 6; i >= 0; i--) {
      const iso = getManilaNowParts(new Date(Date.now() - i * 86400000)).isoDate;
      dailyMap.set(iso, { date: iso.slice(5), sales: 0, orders: 0 });
    }
    for (const o of allOrders) {
      if (o.status === 'cancelled') continue;
      const iso = getManilaNowParts(new Date(o.createdAt)).isoDate;
      const bucket = dailyMap.get(iso);
      if (bucket) {
        bucket.sales = roundPhp(bucket.sales + o.totalAmount);
        bucket.orders += 1;
      }
    }

    const productStats = new Map<string, { name: string; quantity: number; revenue: number }>();
    for (const it of allItems) {
      const cur = productStats.get(it.product_name) || {
        name: it.product_name,
        quantity: 0,
        revenue: 0,
      };
      cur.quantity += it.quantity;
      cur.revenue = roundPhp(cur.revenue + it.line_total);
      productStats.set(it.product_name, cur);
    }

    const fulfillmentCounts = { pickup: 0, delivery: 0, dine_in: 0 };
    for (const o of allOrders.filter((x) => x.status !== 'cancelled')) {
      if (o.fulfillmentType in fulfillmentCounts) {
        fulfillmentCounts[o.fulfillmentType as keyof typeof fulfillmentCounts] += 1;
      }
    }

    res.json({
      kpis: {
        todaySales,
        todayOrders: todayOrders.length,
        pendingOrders: allOrders.filter((o) => o.status === 'new' || o.status === 'confirmed').length,
        preparingOrders: allOrders.filter((o) => o.status === 'preparing').length,
        completedOrders: allOrders.filter((o) => o.status === 'completed').length,
        upcomingReservations: allReservations.filter(
          (r: any) => r.status === 'pending' || r.status === 'approved',
        ).length,
        newEventInquiries: allInquiries.filter((e: any) => e.status === 'new').length,
        pendingPlatters: allPlatters.filter((p: any) => p.status === 'pending').length,
        totalRevenueAllTime: roundPhp(
          allOrders.filter((o) => o.status !== 'cancelled').reduce((a, o) => a + o.totalAmount, 0),
        ),
      },
      salesSeries: Array.from(dailyMap.values()),
      topProducts: Array.from(productStats.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 6),
      fulfillmentSplit: [
        { name: 'Pickup', value: fulfillmentCounts.pickup },
        { name: 'Delivery', value: fulfillmentCounts.delivery },
        { name: 'Dine-In', value: fulfillmentCounts.dine_in },
      ],
      recentOrders: allOrders.slice(0, 8),
    });
  } catch (error) {
    console.error('Admin overview failed:', error);
    res.status(500).json({ error: 'Failed to load dashboard overview.' });
  }
});

async function resolveSignedProofUrls(proofRows: any[]) {
  const supabase = getSupabaseAdmin();
  return Promise.all(
    proofRows.map(async (pr) => {
      const storagePath = pr.storage_path || pr.file_url;
      let signedUrl = pr.file_url;
      if (storagePath && !storagePath.startsWith('http') && !storagePath.startsWith('/')) {
        const { data } = await supabase.storage
          .from('payment-proofs')
          .createSignedUrl(storagePath, 3600);
        if (data?.signedUrl) signedUrl = data.signedUrl;
      }
      return {
        id: pr.id,
        paymentId: pr.payment_id,
        orderId: pr.order_id,
        fileUrl: signedUrl,
        originalFilename: pr.original_filename,
        uploadedAt: pr.uploaded_at,
      };
    }),
  );
}

router.get('/admin/orders', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const [ordersRes, itemsRes, modsRes, paysRes, proofsRes, reviewsRes] = await Promise.all([
      supabase.from('orders').select('*').order('created_at', { ascending: false }),
      supabase.from('order_items').select('*'),
      supabase.from('order_item_modifiers').select('*'),
      supabase.from('payments').select('*'),
      supabase.from('payment_proofs').select('*'),
      supabase.from('order_reviews').select('order_reference, rating, comment, created_at'),
    ]);

    const resolvedProofs = await resolveSignedProofUrls(proofsRes.data || []);
    const reviewsByRef = new Map<string, StoredOrderReview>();
    if (!reviewsRes.error && Array.isArray(reviewsRes.data)) {
      for (const rv of reviewsRes.data) {
        if (rv.order_reference) {
          reviewsByRef.set(String(rv.order_reference).toUpperCase(), {
            rating: Number(rv.rating),
            comment: rv.comment || null,
            createdAt: rv.created_at,
          });
        }
      }
    }

    const hydrated = (ordersRes.data || []).map((o: any) => ({
      ...mapOrder(o),
      review:
        reviewsByRef.get(String(o.order_reference || '').toUpperCase()) ||
        parseFallbackReview(o.special_instructions),
      items: (itemsRes.data || [])
        .filter((it: any) => it.order_id === o.id)
        .map((it: any) => ({
          id: it.id,
          productName: it.product_name,
          unitPrice: it.unit_price,
          quantity: it.quantity,
          lineTotal: it.line_total,
          modifiers: (modsRes.data || [])
            .filter((m: any) => m.order_item_id === it.id)
            .map((m: any) => ({
              modifierName: m.modifier_name,
              optionName: m.option_name,
              priceDelta: m.price_delta,
            })),
        })),
      payment: (() => {
        const p = (paysRes.data || []).find((x: any) => x.order_id === o.id);
        return p
          ? { id: p.id, referenceNumber: p.reference_number, status: p.status, notes: p.notes }
          : null;
      })(),
      proofs: resolvedProofs.filter((pr) => pr.orderId === o.id),
    }));

    res.json({ orders: hydrated });
  } catch (error) {
    console.error('Admin orders failed:', error);
    res.status(500).json({ error: 'Failed to load orders.' });
  }
});

router.patch('/admin/orders/:id/status', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const allowed = [
      'new',
      'confirmed',
      'preparing',
      'ready_for_pickup',
      'out_for_delivery',
      'completed',
      'cancelled',
    ];
    const status = String(req.body.status || '');
    if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid order status.' });

    const { data: updated, error } = await supabase
      .from('orders')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select()
      .maybeSingle();

    if (error) throw error;
    if (!updated) return res.status(404).json({ error: 'Order not found.' });

    broadcastAdminEvent({
      type: 'order_updated',
      reference: updated.order_reference,
      summary: `Order ${updated.order_reference} marked ${status.replace(/_/g, ' ')}`,
      timestamp: new Date().toISOString(),
    });
    broadcastOrderTrackUpdate(updated.order_reference, {
      status: updated.status,
      paymentStatus: updated.payment_status,
    });

    res.json({ order: mapOrder(updated) });
  } catch (error) {
    console.error('Update order status failed:', error);
    res.status(500).json({ error: 'Failed to update order status.' });
  }
});

router.patch('/admin/orders/:id/payment', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const allowed = ['unpaid', 'pending_verification', 'paid', 'rejected'];
    const paymentStatus = String(req.body.paymentStatus || '');
    const notes = typeof req.body.notes === 'string' ? req.body.notes.slice(0, 300) : undefined;
    if (!allowed.includes(paymentStatus)) {
      return res.status(400).json({ error: 'Invalid payment status.' });
    }

    const { data: updatedOrder, error } = await supabase
      .from('orders')
      .update({ payment_status: paymentStatus, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select()
      .maybeSingle();

    if (error) throw error;
    if (!updatedOrder) return res.status(404).json({ error: 'Order not found.' });

    await supabase
      .from('payments')
      .update({
        status: paymentStatus,
        verified_by_uid: paymentStatus === 'paid' ? req.user?.id || null : null,
        verified_at: paymentStatus === 'paid' ? new Date().toISOString() : null,
        ...(notes !== undefined ? { notes } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('order_id', updatedOrder.id);

    broadcastOrderTrackUpdate(updatedOrder.order_reference, {
      status: updatedOrder.status,
      paymentStatus: updatedOrder.payment_status,
    });

    res.json({ order: mapOrder(updatedOrder) });
  } catch (error) {
    console.error('Update payment status failed:', error);
    res.status(500).json({ error: 'Failed to update payment status.' });
  }
});

router.get('/admin/catalog', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const catalog = await getFullCatalog();
    res.json(catalog);
  } catch (error) {
    console.error('Admin catalog failed:', error);
    res.status(500).json({ error: 'Failed to load catalog.' });
  }
});

// Upload Product Photo / Payment QR to public Supabase Storage bucket `valco-media`
router.post(
  '/admin/upload',
  requireAdmin,
  upload.single('image'),
  async (req: AuthRequest, res: Response) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Please upload a JPG, PNG, or WebP image (max 5MB).' });
      }
      const supabase = getSupabaseAdmin();
      const ext = ALLOWED_MIME[req.file.mimetype] || '.jpg';
      const filePath = `uploads/${crypto.randomUUID()}${ext}`;

      const { error } = await supabase.storage
        .from('valco-media')
        .upload(filePath, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: false,
        });

      if (error) {
        console.error('Supabase media upload error:', error);
        return res.status(500).json({ error: 'Failed to upload image to Supabase Storage.' });
      }

      const { data } = supabase.storage.from('valco-media').getPublicUrl(filePath);
      res.status(201).json({ url: data.publicUrl });
    } catch (error) {
      console.error('Admin upload error:', error);
      res.status(500).json({ error: 'Image upload failed.' });
    }
  },
);

router.post('/admin/products', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const parsed = adminProductSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product' });
    }
    const data = parsed.data;
    const { data: created, error } = await supabase
      .from('products')
      .insert({
        category_id: data.categoryId,
        name: data.name,
        slug: slugify(data.name),
        description: data.description,
        price: roundPhp(data.price),
        image_url: data.imageUrl || null,
        product_type: data.productType,
        serving_size: data.servingSize || null,
        included_items: data.includedItems || [],
        is_available: data.isAvailable,
        is_best_seller: data.isBestSeller,
        is_vegetarian: data.isVegetarian,
        is_combo_upsell: data.isComboUpsell,
        display_order: data.displayOrder,
      })
      .select()
      .single();

    if (error || !created) throw error || new Error('Insert failed');

    if (data.modifiers && data.modifiers.length > 0) {
      for (let idx = 0; idx < data.modifiers.length; idx++) {
        const mod = data.modifiers[idx];
        const { data: mRow } = await supabase
          .from('product_modifiers')
          .insert({
            product_id: created.id,
            name: mod.name,
            selection_type: mod.selectionType,
            is_required: mod.isRequired,
            display_order: idx + 1,
          })
          .select('id')
          .single();

        if (mRow) {
          await supabase.from('modifier_options').insert(
            mod.options.map((opt, optIdx) => ({
              modifier_id: mRow.id,
              name: opt.name,
              price_delta: roundPhp(opt.priceDelta),
              is_default: opt.isDefault,
              is_available: opt.isAvailable,
              display_order: optIdx + 1,
            })),
          );
        }
      }
    }

    res.status(201).json({ product: created });
  } catch (error) {
    console.error('Create product failed:', error);
    res.status(500).json({ error: 'Failed to create product.' });
  }
});

router.put('/admin/products/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const parsed = adminProductSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product' });
    }
    const data = parsed.data;
    const { data: updated, error } = await supabase
      .from('products')
      .update({
        category_id: data.categoryId,
        name: data.name,
        description: data.description,
        price: roundPhp(data.price),
        image_url: data.imageUrl || null,
        product_type: data.productType,
        serving_size: data.servingSize || null,
        included_items: data.includedItems || [],
        is_available: data.isAvailable,
        is_best_seller: data.isBestSeller,
        is_vegetarian: data.isVegetarian,
        is_combo_upsell: data.isComboUpsell,
        display_order: data.displayOrder,
        updated_at: new Date().toISOString(),
      })
      .eq('id', req.params.id)
      .select()
      .maybeSingle();

    if (error) throw error;
    if (!updated) return res.status(404).json({ error: 'Product not found.' });

    if (data.modifiers !== undefined) {
      await supabase.from('product_modifiers').delete().eq('product_id', updated.id);
      for (let idx = 0; idx < data.modifiers.length; idx++) {
        const mod = data.modifiers[idx];
        const { data: mRow } = await supabase
          .from('product_modifiers')
          .insert({
            product_id: updated.id,
            name: mod.name,
            selection_type: mod.selectionType,
            is_required: mod.isRequired,
            display_order: idx + 1,
          })
          .select('id')
          .single();
        if (mRow) {
          await supabase.from('modifier_options').insert(
            mod.options.map((opt, optIdx) => ({
              modifier_id: mRow.id,
              name: opt.name,
              price_delta: roundPhp(opt.priceDelta),
              is_default: opt.isDefault,
              is_available: opt.isAvailable,
              display_order: optIdx + 1,
            })),
          );
        }
      }
    }

    res.json({ product: updated });
  } catch (error) {
    console.error('Update product failed:', error);
    res.status(500).json({ error: 'Failed to update product.' });
  }
});

router.patch('/admin/products/:id/toggle', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (typeof req.body.isAvailable === 'boolean') patch.is_available = req.body.isAvailable;
    if (typeof req.body.isBestSeller === 'boolean') patch.is_best_seller = req.body.isBestSeller;
    if (typeof req.body.isVegetarian === 'boolean') patch.is_vegetarian = req.body.isVegetarian;

    const { data: updated, error } = await supabase
      .from('products')
      .update(patch)
      .eq('id', req.params.id)
      .select()
      .maybeSingle();

    if (error) throw error;
    if (!updated) return res.status(404).json({ error: 'Product not found.' });
    res.json({ product: updated });
  } catch (error) {
    console.error('Toggle product failed:', error);
    res.status(500).json({ error: 'Failed to update product.' });
  }
});

router.delete('/admin/products/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('products').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete product failed:', error);
    res.status(500).json({ error: 'Failed to delete product.' });
  }
});

router.post('/admin/categories', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const parsed = adminCategorySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category' });
    }
    const { data: created, error } = await supabase
      .from('categories')
      .insert({
        name: parsed.data.name,
        slug: slugify(parsed.data.name),
        description: parsed.data.description,
        section_type: parsed.data.sectionType,
        display_order: parsed.data.displayOrder,
        is_active: parsed.data.isActive,
      })
      .select()
      .single();
    if (error) throw error;
    res.status(201).json({ category: mapCategory(created) });
  } catch (error) {
    console.error('Create category failed:', error);
    res.status(500).json({ error: 'Failed to create category.' });
  }
});

router.delete('/admin/categories/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const { count } = await supabase
      .from('products')
      .select('*', { count: 'exact', head: true })
      .eq('category_id', req.params.id);
    if ((count ?? 0) > 0) {
      return res
        .status(409)
        .json({ error: 'Move or delete products in this category before deleting it.' });
    }
    await supabase.from('categories').delete().eq('id', req.params.id);
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete category failed:', error);
    res.status(500).json({ error: 'Failed to delete category.' });
  }
});

router.get('/admin/reservations', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('reservations')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json({ reservations: (data || []).map(mapReservation) });
  } catch (error) {
    console.error('Fetch reservations failed:', error);
    res.status(500).json({ error: 'Failed to load reservations.' });
  }
});

router.patch('/admin/reservations/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const allowed = ['pending', 'approved', 'rejected', 'completed', 'cancelled'];
    const status = String(req.body.status || '');
    if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid status.' });

    const { data: updated, error } = await supabase
      .from('reservations')
      .update({
        status,
        ...(typeof req.body.adminNotes === 'string'
          ? { admin_notes: req.body.adminNotes.slice(0, 400) }
          : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', req.params.id)
      .select()
      .maybeSingle();

    if (error) throw error;
    if (!updated) return res.status(404).json({ error: 'Reservation not found.' });
    broadcastOrderTrackUpdate(updated.reference_code, { status: updated.status });
    res.json({ reservation: mapReservation(updated) });
  } catch (error) {
    console.error('Update reservation failed:', error);
    res.status(500).json({ error: 'Failed to update reservation.' });
  }
});

router.get('/admin/platter-orders', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('party_platter_orders')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json({ platterOrders: (data || []).map(mapPlatterOrder) });
  } catch (error) {
    console.error('Fetch platter orders failed:', error);
    res.status(500).json({ error: 'Failed to load platter orders.' });
  }
});

router.patch('/admin/platter-orders/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const allowed = ['pending', 'approved', 'preparing', 'ready', 'completed', 'rejected', 'cancelled'];
    const status = String(req.body.status || '');
    if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid status.' });

    const { data: updated, error } = await supabase
      .from('party_platter_orders')
      .update({
        status,
        ...(typeof req.body.adminNotes === 'string'
          ? { admin_notes: req.body.adminNotes.slice(0, 400) }
          : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', req.params.id)
      .select()
      .maybeSingle();

    if (error) throw error;
    if (!updated) return res.status(404).json({ error: 'Platter order not found.' });
    broadcastOrderTrackUpdate(updated.reference_code, { status: updated.status });
    res.json({ platterOrder: mapPlatterOrder(updated) });
  } catch (error) {
    console.error('Update platter order failed:', error);
    res.status(500).json({ error: 'Failed to update platter order.' });
  }
});

router.get('/admin/event-inquiries', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('event_inquiries')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json({ inquiries: (data || []).map(mapEventInquiry) });
  } catch (error) {
    console.error('Fetch inquiries failed:', error);
    res.status(500).json({ error: 'Failed to load inquiries.' });
  }
});

router.patch('/admin/event-inquiries/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const allowed = ['new', 'contacted', 'quotation_sent', 'confirmed', 'completed', 'cancelled'];
    const status = String(req.body.status || '');
    if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid status.' });

    const { data: updated, error } = await supabase
      .from('event_inquiries')
      .update({
        status,
        ...(typeof req.body.adminNotes === 'string'
          ? { admin_notes: req.body.adminNotes.slice(0, 500) }
          : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', req.params.id)
      .select()
      .maybeSingle();

    if (error) throw error;
    if (!updated) return res.status(404).json({ error: 'Inquiry not found.' });
    broadcastOrderTrackUpdate(updated.reference_code, { status: updated.status });
    res.json({ inquiry: mapEventInquiry(updated) });
  } catch (error) {
    console.error('Update inquiry failed:', error);
    res.status(500).json({ error: 'Failed to update inquiry.' });
  }
});

router.get('/admin/customers', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('customers')
      .select('*')
      .order('last_order_at', { ascending: false });
    if (error) throw error;
    res.json({ customers: (data || []).map(mapCustomer) });
  } catch (error) {
    console.error('Fetch customers failed:', error);
    res.status(500).json({ error: 'Failed to load customers.' });
  }
});

router.get('/admin/payments', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const [paysRes, ordersRes, proofsRes] = await Promise.all([
      supabase.from('payments').select('*').order('created_at', { ascending: false }),
      supabase.from('orders').select('id, order_reference, customer_name, customer_phone'),
      supabase.from('payment_proofs').select('*'),
    ]);

    const orderMap = new Map((ordersRes.data || []).map((o: any) => [o.id, o]));
    const resolvedProofs = await resolveSignedProofUrls(proofsRes.data || []);

    res.json({
      payments: (paysRes.data || []).map((p: any) => {
        const ord: any = orderMap.get(p.order_id);
        return {
          id: p.id,
          orderId: p.order_id,
          method: p.method,
          amount: p.amount,
          status: p.status,
          referenceNumber: p.reference_number,
          orderReference: ord?.order_reference || '',
          customerName: ord?.customer_name || '',
          customerPhone: ord?.customer_phone || '',
          proofs: resolvedProofs.filter((pr) => pr.paymentId === p.id),
        };
      }),
    });
  } catch (error) {
    console.error('Fetch payments failed:', error);
    res.status(500).json({ error: 'Failed to load payments.' });
  }
});

router.get('/admin/settings', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const store = await getStoreBootstrapData();
    res.json(store);
  } catch (error) {
    console.error('Fetch settings failed:', error);
    res.status(500).json({ error: 'Failed to load settings.' });
  }
});

router.put('/admin/settings', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const parsed = adminStoreSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings' });
    }
    const d = parsed.data;
    const { data: updated, error } = await supabase
      .from('store_settings')
      .update({
        cafe_name: d.cafeName,
        tagline: d.tagline,
        phone_number: d.phoneNumber,
        address: d.address,
        city: d.city,
        facebook_url: d.facebookUrl,
        instagram_url: d.instagramUrl,
        is_temporarily_closed: d.isTemporarilyClosed,
        temporary_closure_message: d.temporaryClosureMessage,
        is_online_ordering_paused: d.isOnlineOrderingPaused,
        pause_message: d.pauseMessage,
        is_delivery_enabled: d.isDeliveryEnabled,
        default_delivery_fee: d.defaultDeliveryFee,
        estimated_prep_minutes: d.estimatedPrepMinutes,
        platter_lead_time_hours: d.platterLeadTimeHours,
        platter_downpayment_percent: d.platterDownpaymentPercent,
        payment_qr_url: d.paymentQrUrl,
        payment_account_name: d.paymentAccountName,
        payment_account_number: d.paymentAccountNumber,
        catering_starting_price: d.cateringStartingPrice,
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1)
      .select()
      .single();

    if (error) throw error;
    res.json({ settings: mapSettings(updated) });
  } catch (error) {
    console.error('Update settings failed:', error);
    res.status(500).json({ error: 'Failed to update settings.' });
  }
});

router.put('/admin/store-hours', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const parsed = adminStoreHoursSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Provide valid HH:mm hours for all 7 days.' });
    }

    for (const h of parsed.data.hours) {
      await supabase
        .from('store_hours')
        .update({
          is_open: h.isOpen,
          open_time: h.openTime,
          close_time: h.closeTime,
          dine_in_last_order: h.dineInLastOrder,
          pickup_last_order: h.pickupLastOrder,
          delivery_last_order: h.deliveryLastOrder,
          updated_at: new Date().toISOString(),
        })
        .eq('day_of_week', h.dayOfWeek);
    }

    const { data } = await supabase
      .from('store_hours')
      .select('*')
      .order('day_of_week', { ascending: true });
    res.json({ hours: (data || []).map(mapHour) });
  } catch (error) {
    console.error('Update store hours failed:', error);
    res.status(500).json({ error: 'Failed to update store hours.' });
  }
});

router.post('/admin/closures', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const closureDate = String(req.body.closureDate || '').trim();
    const reason = String(req.body.reason || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(closureDate) || reason.length < 2) {
      return res.status(400).json({ error: 'Provide a valid YYYY-MM-DD date and reason.' });
    }

    const { data: created, error } = await supabase
      .from('special_closures')
      .upsert(
        {
          closure_date: closureDate,
          reason,
          is_full_day: req.body.isFullDay !== false,
          open_time: req.body.openTime || null,
          close_time: req.body.closeTime || null,
        },
        { onConflict: 'closure_date' },
      )
      .select()
      .single();

    if (error) throw error;
    res.status(201).json({ closure: mapClosure(created) });
  } catch (error) {
    console.error('Add closure failed:', error);
    res.status(500).json({ error: 'Failed to save holiday closure.' });
  }
});

router.delete('/admin/closures/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    await supabase.from('special_closures').delete().eq('id', req.params.id);
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete closure failed:', error);
    res.status(500).json({ error: 'Failed to remove closure.' });
  }
});

router.post('/admin/delivery-zones', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const barangay = String(req.body.barangay || '').trim();
    const fee = Number(req.body.fee);
    const minOrderAmount = Number(req.body.minOrderAmount || 0);
    const estimatedMinutes = Number(req.body.estimatedMinutes || 35);
    const isActive = req.body.isActive !== false;

    if (!barangay || Number.isNaN(fee) || fee < 0) {
      return res.status(400).json({ error: 'Provide a valid barangay name and fee.' });
    }

    const { data: created, error } = await supabase
      .from('delivery_zones')
      .upsert(
        {
          barangay,
          fee: roundPhp(fee),
          min_order_amount: roundPhp(minOrderAmount),
          estimated_minutes: estimatedMinutes,
          is_active: isActive,
        },
        { onConflict: 'barangay' },
      )
      .select()
      .single();

    if (error) throw error;
    res.status(201).json({ zone: mapZone(created) });
  } catch (error) {
    console.error('Save zone failed:', error);
    res.status(500).json({ error: 'Failed to save delivery zone.' });
  }
});

router.delete('/admin/delivery-zones/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    await supabase.from('delivery_zones').delete().eq('id', req.params.id);
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete zone failed:', error);
    res.status(500).json({ error: 'Failed to delete delivery zone.' });
  }
});

// ============================================================================
// ADMIN TEAM, RIDER ACCOUNTS & RIDER DISPATCH ASSIGNMENT
// ============================================================================

router.get('/admin/users', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const [profilesRes, authUsersRes, deliveryOrdersRes] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.auth.admin.listUsers({ perPage: 200 }),
      supabase.from('orders').select('*').eq('fulfillment_type', 'delivery'),
    ]);

    if (profilesRes.error) throw profilesRes.error;

    const authMetaRoleMap = new Map<string, string>();
    for (const u of authUsersRes.data?.users || []) {
      const mRole =
        typeof u.user_metadata?.valco_role === 'string'
          ? u.user_metadata.valco_role.toLowerCase()
          : null;
      if (mRole) authMetaRoleMap.set(u.id, mRole);
    }

    const mappedDeliveries = (deliveryOrdersRes.data || []).map(mapOrder);
    const activeByRider = new Map<string, number>();
    const completedByRider = new Map<string, number>();
    for (const o of mappedDeliveries) {
      if (!o.riderId) continue;
      if (o.status === 'completed') {
        completedByRider.set(o.riderId, (completedByRider.get(o.riderId) || 0) + 1);
      } else if (o.status !== 'cancelled') {
        activeByRider.set(o.riderId, (activeByRider.get(o.riderId) || 0) + 1);
      }
    }

    const users = (profilesRes.data || []).map((p: any) => {
      const metaRole = authMetaRoleMap.get(p.id);
      const effectiveRole =
        p.role === 'admin' || p.role === 'staff' || p.role === 'rider'
          ? p.role
          : metaRole === 'rider'
            ? 'rider'
            : p.role;
      return {
        id: p.id,
        email: p.email,
        fullName: p.full_name,
        role: effectiveRole,
        createdAt: p.created_at,
        activeDeliveries: activeByRider.get(p.id) || 0,
        completedDeliveries: completedByRider.get(p.id) || 0,
      };
    });

    res.json({
      users,
      riders: users.filter((u) => u.role === 'rider'),
    });
  } catch (error) {
    console.error('Admin list users failed:', error);
    res.status(500).json({ error: 'Failed to load team and rider accounts.' });
  }
});

router.post('/admin/users', requireAdminOnly, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const email = String(req.body.email || '')
      .trim()
      .toLowerCase();
    const password = String(req.body.password || '');
    const fullName = String(req.body.fullName || '').trim();
    const role = String(req.body.role || 'staff').toLowerCase();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }
    if (!fullName || fullName.length < 2) {
      return res.status(400).json({ error: 'Please enter the team member’s full name.' });
    }
    if (!['rider', 'staff', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Role must be staff, rider, or admin.' });
    }

    const { data: createdAuth, error: createErr } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        valco_role: role,
      },
    });

    if (createErr || !createdAuth?.user) {
      return res
        .status(400)
        .json({ error: createErr?.message || 'Could not create user account.' });
    }

    const uid = createdAuth.user.id;
    let profileErr = (
      await supabase.from('profiles').upsert(
        {
          id: uid,
          email,
          full_name: fullName,
          role,
        },
        { onConflict: 'id' },
      )
    ).error;

    // Graceful fallback if DB migration 003 hasn't expanded profiles_role_check yet
    if (profileErr && profileErr.code === '23514' && role === 'rider') {
      profileErr = (
        await supabase.from('profiles').upsert(
          {
            id: uid,
            email,
            full_name: fullName,
            role: 'customer',
          },
          { onConflict: 'id' },
        )
      ).error;
    }

    if (profileErr) throw profileErr;

    res.status(201).json({
      user: {
        id: uid,
        email,
        fullName,
        role,
        createdAt: new Date().toISOString(),
        activeDeliveries: 0,
        completedDeliveries: 0,
      },
    });
  } catch (error: any) {
    console.error('Create team user failed:', error);
    res.status(500).json({ error: error?.message || 'Failed to create team account.' });
  }
});

router.patch('/admin/users/:id/role', requireAdminOnly, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const targetId = req.params.id;
    const role = String(req.body.role || '').toLowerCase();
    if (!['admin', 'staff', 'rider', 'customer'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role selected.' });
    }
    if (targetId === req.user?.id) {
      return res.status(400).json({ error: 'You cannot change your own role.' });
    }

    // Keep Supabase Auth metadata in sync for pre-migration rider support
    const { data: existingAuth } = await supabase.auth.admin.getUserById(targetId);
    if (existingAuth?.user) {
      await supabase.auth.admin.updateUserById(targetId, {
        user_metadata: {
          ...(existingAuth.user.user_metadata || {}),
          valco_role: role,
        },
      });
    }

    let { error } = await supabase
      .from('profiles')
      .update({ role, updated_at: new Date().toISOString() })
      .eq('id', targetId);

    if (error && error.code === '23514' && role === 'rider') {
      // Fallback until 003_rider_role_and_assignment.sql is applied
      const fallbackRes = await supabase
        .from('profiles')
        .update({ role: 'customer', updated_at: new Date().toISOString() })
        .eq('id', targetId);
      error = fallbackRes.error;
    }

    if (error) throw error;
    res.json({ updated: true, id: targetId, role });
  } catch (error) {
    console.error('Update user role failed:', error);
    res.status(500).json({ error: 'Failed to update user role.' });
  }
});

router.patch(
  '/admin/users/:id/password',
  requireAdminOnly,
  async (req: AuthRequest, res: Response) => {
    try {
      const supabase = getSupabaseAdmin();
      const targetId = req.params.id;
      const password = String(req.body.password || '');
      if (password.length < 6) {
        return res.status(400).json({ error: 'New password must be at least 6 characters.' });
      }
      const { error } = await supabase.auth.admin.updateUserById(targetId, { password });
      if (error) {
        return res.status(400).json({ error: error.message || 'Could not update password.' });
      }
      res.json({ updated: true });
    } catch (error) {
      console.error('Reset user password failed:', error);
      res.status(500).json({ error: 'Failed to update user password.' });
    }
  },
);

router.delete('/admin/users/:id', requireAdminOnly, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const targetId = req.params.id;
    if (targetId === req.user?.id) {
      return res.status(400).json({ error: 'You cannot delete your own admin account.' });
    }
    const { error } = await supabase.auth.admin.deleteUser(targetId);
    if (error) {
      return res.status(400).json({ error: error.message || 'Could not delete user account.' });
    }
    await supabase.from('profiles').delete().eq('id', targetId);
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete user failed:', error);
    res.status(500).json({ error: 'Failed to delete user account.' });
  }
});

router.patch(
  '/admin/orders/:id/assign-rider',
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const supabase = getSupabaseAdmin();
      const riderId =
        typeof req.body.riderId === 'string' && req.body.riderId.trim()
          ? req.body.riderId.trim()
          : null;

      const { data: ord, error: ordErr } = await supabase
        .from('orders')
        .select('*')
        .eq('id', req.params.id)
        .maybeSingle();

      if (ordErr) throw ordErr;
      if (!ord) return res.status(404).json({ error: 'Order not found.' });
      if (ord.fulfillment_type !== 'delivery') {
        return res.status(400).json({ error: 'Riders can only be assigned to delivery orders.' });
      }

      let riderName: string | null = null;
      if (riderId) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, full_name, email')
          .eq('id', riderId)
          .maybeSingle();
        if (!profile) {
          return res.status(404).json({ error: 'Selected rider account not found.' });
        }
        riderName = profile.full_name || profile.email.split('@')[0];
      }

      const { data: updated, error: updErr } = await persistOrderRiderAssignment(
        supabase,
        ord,
        riderId,
        riderName,
      );
      if (updErr) throw updErr;
      if (!updated) return res.status(404).json({ error: 'Order not found.' });

      broadcastAdminEvent({
        type: 'order_updated',
        reference: updated.order_reference,
        summary: riderName
          ? `Assigned rider ${riderName} to ${updated.order_reference}`
          : `Unassigned rider from ${updated.order_reference}`,
        timestamp: new Date().toISOString(),
      });
      broadcastOrderTrackUpdate(updated.order_reference, {
        status: updated.status,
        paymentStatus: updated.payment_status,
      });

      res.json({ order: mapOrder(updated) });
    } catch (error) {
      console.error('Assign rider failed:', error);
      res.status(500).json({ error: 'Failed to assign rider to order.' });
    }
  },
);

// ============================================================================
// LIVE RIDER GPS TRACKING
// ============================================================================

const RIDER_LOCATION_MIN_INTERVAL_MS = 2500;
const riderLocationLastWrite = new Map<string, number>();
const riderLocationReadHits = new Map<string, number[]>();

function checkRiderLocationThrottle(riderId: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();

  if (riderLocationLastWrite.size > 1000) {
    for (const [key, ts] of riderLocationLastWrite.entries()) {
      if (now - ts > 15 * 60 * 1000) riderLocationLastWrite.delete(key);
    }
  }

  const last = riderLocationLastWrite.get(riderId) ?? 0;
  const elapsed = now - last;
  if (elapsed < RIDER_LOCATION_MIN_INTERVAL_MS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((RIDER_LOCATION_MIN_INTERVAL_MS - elapsed) / 1000),
      ),
    };
  }

  riderLocationLastWrite.set(riderId, now);
  return { allowed: true, retryAfterSeconds: 0 };
}

function checkRiderLocationReadLimit(key: string, maxPerMinute = 120): boolean {
  const now = Date.now();
  const cutoff = now - 60_000;

  if (riderLocationReadHits.size > 2000) {
    for (const [entryKey, timestamps] of riderLocationReadHits.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) riderLocationReadHits.delete(entryKey);
      else riderLocationReadHits.set(entryKey, fresh);
    }
  }

  const recent = (riderLocationReadHits.get(key) || []).filter((ts) => ts > cutoff);
  if (recent.length >= maxPerMinute) {
    riderLocationReadHits.set(key, recent);
    return false;
  }
  recent.push(now);
  riderLocationReadHits.set(key, recent);
  return true;
}

function isMissingRiderLocationsTable(err: any): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    /rider_locations/i.test(String(err.message || ''))
  );
}

function resolveRequestIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  return (
    (typeof forwarded === 'string' ? forwarded.split(',')[0]?.trim() : req.ip) || 'unknown'
  );
}

function mapAdminRiderLocation(mappedOrder: any, location: any, riderName: string | null) {
  const lat = location ? Number(location.latitude) : NaN;
  const lng = location ? Number(location.longitude) : NaN;
  const acc = location?.accuracy != null ? Number(location.accuracy) : NaN;

  return {
    orderId: mappedOrder.id,
    orderReference: mappedOrder.orderReference,
    riderId: String(mappedOrder.riderId),
    riderName: riderName || mappedOrder.riderName || 'Rider',
    customerName: mappedOrder.customerName,
    deliveryAddress: mappedOrder.deliveryAddress,
    deliveryBarangay: mappedOrder.deliveryBarangay,
    status: mappedOrder.status,
    destinationLatitude: mappedOrder.deliveryLatitude,
    destinationLongitude: mappedOrder.deliveryLongitude,
    latitude: Number.isFinite(lat) ? lat : null,
    longitude: Number.isFinite(lng) ? lng : null,
    accuracy: Number.isFinite(acc) ? acc : null,
    recordedAt: location?.recorded_at || null,
    updatedAt: location?.updated_at || null,
  };
}

/**
 * Rider submits the latest GPS position for a delivery assigned to them.
 *
 * The authenticated account is always used as rider_id; any riderId supplied
 * in the request body is ignored. Coordinates are validated again on the
 * server even though the browser also validates them.
 */
router.post('/rider/location', requireRider, async (req: AuthRequest, res: Response) => {
  try {
    const riderId = req.dbUser!.id;
    const orderId = String(req.body?.orderId || '').trim();
    const latitude = Number(req.body?.latitude);
    const longitude = Number(req.body?.longitude);
    const rawAccuracy = req.body?.accuracy;
    const accuracy =
      rawAccuracy === null || rawAccuracy === undefined || rawAccuracy === ''
        ? null
        : Number(rawAccuracy);

    if (!orderId || orderId.length > 64) {
      return res.status(400).json({ error: 'A valid delivery order id is required.' });
    }
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    ) {
      return res.status(400).json({ error: 'Invalid GPS coordinates.' });
    }
    if (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0)) {
      return res.status(400).json({ error: 'Invalid GPS accuracy value.' });
    }

    const throttle = checkRiderLocationThrottle(riderId);
    if (!throttle.allowed) {
      res.setHeader('Retry-After', String(throttle.retryAfterSeconds));
      return res.status(429).json({
        error: 'Location updates are arriving too quickly. Please slow down.',
        code: 'RATE_LIMITED',
      });
    }

    const supabase = getSupabaseAdmin();
    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .maybeSingle();

    if (orderErr) throw orderErr;
    if (!order) return res.status(404).json({ error: 'Delivery order not found.' });

    const mapped = mapOrder(order);
    if (mapped.fulfillmentType !== 'delivery') {
      return res.status(400).json({ error: 'Location sharing is only available for deliveries.' });
    }
    if (mapped.status === 'completed' || mapped.status === 'cancelled') {
      return res
        .status(409)
        .json({ error: 'This delivery is already closed.', code: 'DELIVERY_CLOSED' });
    }
    if (mapped.status !== 'out_for_delivery') {
      return res.status(409).json({
        error: 'Mark the delivery Out for Delivery before sharing your location.',
        code: 'DELIVERY_NOT_STARTED',
      });
    }
    if (!mapped.riderId || mapped.riderId !== riderId) {
      return res.status(403).json({
        error: 'This delivery is not assigned to your rider account.',
        code: 'RIDER_NOT_ASSIGNED',
      });
    }

    const nowIso = new Date().toISOString();
    const { data: saved, error: saveErr } = await supabase
      .from('rider_locations')
      .upsert(
        {
          rider_id: riderId,
          order_id: mapped.id,
          latitude: Number(latitude.toFixed(6)),
          longitude: Number(longitude.toFixed(6)),
          accuracy: accuracy === null ? null : Number(accuracy.toFixed(1)),
          recorded_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: 'order_id' },
      )
      .select()
      .maybeSingle();

    if (saveErr) {
      if (isMissingRiderLocationsTable(saveErr)) {
        return res.status(503).json({
          error:
            'Live rider tracking is not enabled yet. Run migration 006_rider_locations.sql in Supabase.',
          code: 'RIDER_TRACKING_MIGRATION_REQUIRED',
        });
      }
      throw saveErr;
    }

    return res.json({
      location: {
        orderId: mapped.id,
        latitude: saved?.latitude ?? Number(latitude.toFixed(6)),
        longitude: saved?.longitude ?? Number(longitude.toFixed(6)),
        accuracy: saved?.accuracy ?? accuracy,
        recordedAt: saved?.recorded_at || nowIso,
        updatedAt: saved?.updated_at || nowIso,
      },
      savedAt: nowIso,
    });
  } catch (error) {
    console.error('Rider location update failed:', error);
    return res.status(500).json({ error: 'Could not save your location right now.' });
  }
});

/**
 * Admin/staff monitoring feed for active delivery riders.
 * `?scope=history` returns recent completed/cancelled deliveries instead.
 */
router.get('/admin/rider-locations', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const scope = req.query.scope === 'history' ? 'history' : 'active';

    let query = supabase.from('orders').select('*').eq('fulfillment_type', 'delivery');
    if (scope === 'history') {
      query = query
        .in('status', ['completed', 'cancelled'])
        .order('updated_at', { ascending: false })
        .limit(100);
    } else {
      query = query
        .neq('status', 'completed')
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(200);
    }

    const { data: orders, error: ordersErr } = await query;
    if (ordersErr) throw ordersErr;

    const mappedOrders = (orders || [])
      .map((row: any) => mapOrder(row))
      .filter((order: any) => Boolean(order.riderId));

    const scopedOrders = scope === 'history' ? mappedOrders.slice(0, 50) : mappedOrders;
    const riderIds = Array.from(
      new Set(scopedOrders.map((order: any) => String(order.riderId)).filter(Boolean)),
    );
    const orderIds = scopedOrders.map((order: any) => String(order.id));

    const nameById = new Map<string, string>();
    if (riderIds.length > 0) {
      const { data: profiles, error: profilesErr } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .in('id', riderIds);
      if (profilesErr) throw profilesErr;
      for (const profile of profiles || []) {
        const fallback = String(profile.email || '').split('@')[0] || 'Rider';
        nameById.set(profile.id, profile.full_name || fallback);
      }
    }

    let locations: any[] = [];
    let migrationRequired = false;
    if (orderIds.length > 0) {
      const { data: locs, error: locErr } = await supabase
        .from('rider_locations')
        .select('*')
        .in('order_id', orderIds);
      if (locErr) {
        if (isMissingRiderLocationsTable(locErr)) migrationRequired = true;
        else throw locErr;
      } else {
        locations = locs || [];
      }
    }

    const locationByOrder = new Map<string, any>(
      locations.map((loc: any) => [String(loc.order_id), loc]),
    );

    const riders = scopedOrders.map((order: any) => {
      const riderId = String(order.riderId);
      return mapAdminRiderLocation(
        order,
        locationByOrder.get(String(order.id)),
        nameById.get(riderId) || null,
      );
    });

    return res.json({
      scope,
      riders,
      serverTime: new Date().toISOString(),
      migrationRequired,
    });
  } catch (error) {
    console.error('Admin rider locations load failed:', error);
    return res.status(500).json({ error: 'Failed to load live rider locations.' });
  }
});

/**
 * Customer-safe endpoint. Requires the same reference + phone (or signed
 * tracking token) verification used by the existing tracking page, and only
 * returns the rider position for that single verified order.
 */
router.get('/tracking/:reference/rider-location', async (req: Request, res: Response) => {
  try {
    const ref = decodeURIComponent(req.params.reference || '')
      .trim()
      .replace(/^#/, '')
      .toUpperCase();

    if (!ref || ref.length < 4) {
      return res.status(400).json({ error: 'Invalid order reference.' });
    }

    const rateKey = `${resolveRequestIp(req)}:${ref}`;
    if (!checkRiderLocationReadLimit(rateKey)) {
      res.setHeader('Retry-After', '60');
      return res.status(429).json({
        error: 'Too many location checks. Please wait a moment.',
        code: 'RATE_LIMITED',
      });
    }

    const supabase = getSupabaseAdmin();
    const orderToken = getHeaderOrderToken(req);
    const viewer = await resolveTrackSessionViewer(supabase, req);

    if (!orderToken && !viewer) {
      return res.status(403).json({
        error: 'Please verify your order before viewing live rider location.',
        code: 'ORDER_VERIFICATION_REQUIRED',
      });
    }

    const record = await lookupTrackableRecord(supabase, ref);
    if (!record || !isViewerAuthorizedForRecord(record, orderToken, viewer)) {
      return res.status(403).json({
        error: 'You are not authorized to view live location for this order.',
        code: 'ORDER_VERIFICATION_REQUIRED',
      });
    }

    if (record.recordType !== 'order') {
      return res.status(404).json({ error: 'Live rider tracking is only available for deliveries.' });
    }

    const mapped = mapOrder(record.row);
    const riderFirstName = mapped.riderName
      ? String(mapped.riderName).trim().split(/\s+/)[0]
      : null;
    const base = {
      status: mapped.status,
      riderFirstName,
      destinationLatitude: mapped.deliveryLatitude,
      destinationLongitude: mapped.deliveryLongitude,
      serverTime: new Date().toISOString(),
    };

    if (mapped.fulfillmentType !== 'delivery') {
      return res.json({ ...base, available: false, reason: 'not_delivery' });
    }
    if (!mapped.riderId) {
      return res.json({ ...base, available: false, reason: 'no_rider' });
    }
    if (mapped.status === 'completed') {
      return res.json({ ...base, available: false, reason: 'completed' });
    }
    if (mapped.status === 'cancelled') {
      return res.json({ ...base, available: false, reason: 'cancelled' });
    }
    if (mapped.status !== 'out_for_delivery') {
      return res.json({ ...base, available: false, reason: 'not_started' });
    }

    const { data: location, error: locErr } = await supabase
      .from('rider_locations')
      .select('*')
      .eq('order_id', mapped.id)
      .maybeSingle();

    if (locErr) {
      if (isMissingRiderLocationsTable(locErr)) {
        return res.json({ ...base, available: false, reason: 'unavailable' });
      }
      throw locErr;
    }

    if (!location) {
      return res.json({ ...base, available: false, reason: 'no_location' });
    }

    return res.json({
      ...base,
      available: true,
      latitude: Number(location.latitude),
      longitude: Number(location.longitude),
      accuracy: location.accuracy == null ? null : Number(location.accuracy),
      recordedAt: location.recorded_at || null,
      updatedAt: location.updated_at || null,
    });
  } catch (error) {
    console.error('Customer rider location lookup failed:', error);
    return res.status(500).json({ error: 'Unable to load live rider location right now.' });
  }
});

// ============================================================================
// RIDER DELIVERY PORTAL ENDPOINTS (requireRider: rider | staff | admin)
// ============================================================================

router.get('/rider/orders', requireRider, async (_req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const [ordersRes, itemsRes, modsRes] = await Promise.all([
      supabase
        .from('orders')
        .select('*')
        .eq('fulfillment_type', 'delivery')
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(120),
      supabase.from('order_items').select('*'),
      supabase.from('order_item_modifiers').select('*'),
    ]);

    if (ordersRes.error) throw ordersRes.error;

    const hydrated = (ordersRes.data || []).map((o: any) => ({
      ...mapOrder(o),
      items: (itemsRes.data || [])
        .filter((it: any) => it.order_id === o.id)
        .map((it: any) => ({
          id: it.id,
          productName: it.product_name,
          unitPrice: it.unit_price,
          quantity: it.quantity,
          lineTotal: it.line_total,
          modifiers: (modsRes.data || [])
            .filter((m: any) => m.order_item_id === it.id)
            .map((m: any) => ({
              modifierName: m.modifier_name,
              optionName: m.option_name,
              priceDelta: m.price_delta,
            })),
        })),
    }));

    res.json({ orders: hydrated });
  } catch (error) {
    console.error('Rider orders load failed:', error);
    res.status(500).json({ error: 'Failed to load delivery queue.' });
  }
});

router.patch('/rider/orders/:id/claim', requireRider, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const riderId = req.dbUser!.id;
    const riderName = req.dbUser!.fullName || req.dbUser!.email.split('@')[0];

    const { data: ord, error: ordErr } = await supabase
      .from('orders')
      .select('*')
      .eq('id', req.params.id)
      .maybeSingle();

    if (ordErr) throw ordErr;
    if (!ord) return res.status(404).json({ error: 'Delivery order not found.' });
    if (ord.fulfillment_type !== 'delivery') {
      return res.status(400).json({ error: 'Only delivery orders can be claimed by riders.' });
    }
    if (ord.status === 'completed' || ord.status === 'cancelled') {
      return res.status(400).json({ error: 'This order is already closed.' });
    }

    const mapped = mapOrder(ord);
    const isStaffOrAdmin = req.dbUser?.role === 'admin' || req.dbUser?.role === 'staff';
    if (mapped.riderId && mapped.riderId !== riderId && !isStaffOrAdmin) {
      return res
        .status(409)
        .json({ error: `Already assigned to ${mapped.riderName || 'another rider'}.` });
    }

    const { data: updated, error: updErr } = await persistOrderRiderAssignment(
      supabase,
      ord,
      riderId,
      riderName,
    );
    if (updErr) throw updErr;
    if (!updated) return res.status(404).json({ error: 'Order not found.' });

    broadcastAdminEvent({
      type: 'order_updated',
      reference: updated.order_reference,
      summary: `Rider ${riderName} claimed delivery ${updated.order_reference}`,
      timestamp: new Date().toISOString(),
    });
    broadcastOrderTrackUpdate(updated.order_reference, {
      status: updated.status,
      paymentStatus: updated.payment_status,
    });

    res.json({ order: mapOrder(updated) });
  } catch (error) {
    console.error('Rider claim failed:', error);
    res.status(500).json({ error: 'Failed to claim delivery order.' });
  }
});

router.patch('/rider/orders/:id/status', requireRider, async (req: AuthRequest, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const riderId = req.dbUser!.id;
    const riderName = req.dbUser!.fullName || req.dbUser!.email.split('@')[0];
    const nextStatus = String(req.body.status || '');
    const markCashPaid = Boolean(req.body.markCashPaid);

    if (nextStatus !== 'out_for_delivery' && nextStatus !== 'completed') {
      return res
        .status(400)
        .json({ error: 'Riders can only mark orders Out for Delivery or Completed.' });
    }

    const { data: ord, error: ordErr } = await supabase
      .from('orders')
      .select('*')
      .eq('id', req.params.id)
      .maybeSingle();

    if (ordErr) throw ordErr;
    if (!ord) return res.status(404).json({ error: 'Delivery order not found.' });
    if (ord.fulfillment_type !== 'delivery') {
      return res.status(400).json({ error: 'Only delivery orders can be updated here.' });
    }
    if (ord.status === 'cancelled') {
      return res.status(400).json({ error: 'Cannot update a cancelled order.' });
    }

    const mapped = mapOrder(ord);
    const isStaffOrAdmin = req.dbUser?.role === 'admin' || req.dbUser?.role === 'staff';
    if (mapped.riderId && mapped.riderId !== riderId && !isStaffOrAdmin) {
      return res
        .status(403)
        .json({ error: 'This delivery is assigned to another rider.' });
    }

    const extraUpdates: Record<string, any> = { status: nextStatus };
    const shouldMarkPaid =
      markCashPaid && nextStatus === 'completed' && ord.payment_method === 'cash_delivery';
    if (shouldMarkPaid) {
      extraUpdates.payment_status = 'paid';
    }

    const effectiveRiderId = mapped.riderId || riderId;
    const effectiveRiderName = mapped.riderName || riderName;

    const { data: updated, error: updErr } = await persistOrderRiderAssignment(
      supabase,
      ord,
      effectiveRiderId,
      effectiveRiderName,
      extraUpdates,
    );
    if (updErr) throw updErr;
    if (!updated) return res.status(404).json({ error: 'Order not found.' });

    if (shouldMarkPaid) {
      await supabase
        .from('payments')
        .update({
          status: 'paid',
          verified_by_uid: riderId,
          verified_at: new Date().toISOString(),
          notes: `Cash collected on delivery by ${effectiveRiderName}`,
          updated_at: new Date().toISOString(),
        })
        .eq('order_id', updated.id);
    }

    broadcastAdminEvent({
      type: 'order_updated',
      reference: updated.order_reference,
      summary:
        nextStatus === 'completed'
          ? `Order ${updated.order_reference} delivered by ${effectiveRiderName}`
          : `Order ${updated.order_reference} is out for delivery (${effectiveRiderName})`,
      timestamp: new Date().toISOString(),
    });
    broadcastOrderTrackUpdate(updated.order_reference, {
      status: updated.status,
      paymentStatus: updated.payment_status,
    });

    res.json({ order: mapOrder(updated) });
  } catch (error) {
    console.error('Rider status update failed:', error);
    res.status(500).json({ error: 'Failed to update delivery status.' });
  }
});

export default router;
