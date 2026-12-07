import type { StoreLiveStatus } from '../lib/schedule';

export interface StoreSettings {
  id: number;
  cafeName: string;
  tagline: string;
  phoneNumber: string;
  address: string;
  city: string;
  facebookUrl: string;
  instagramUrl: string;
  timezone: string;
  isTemporarilyClosed: boolean;
  temporaryClosureMessage: string | null;
  isOnlineOrderingPaused: boolean;
  pauseMessage: string | null;
  isDeliveryEnabled: boolean;
  defaultDeliveryFee: number;
  estimatedPrepMinutes: number;
  platterLeadTimeHours: number;
  platterDownpaymentPercent: number;
  paymentQrUrl: string | null;
  paymentAccountName: string | null;
  paymentAccountNumber: string | null;
  cateringStartingPrice: number;
}

export interface StoreHour {
  id: string;
  dayOfWeek: number;
  dayName: string;
  isOpen: boolean;
  openTime: string;
  closeTime: string;
  dineInLastOrder: string;
  pickupLastOrder: string;
  deliveryLastOrder: string;
}

export interface SpecialClosure {
  id: string;
  closureDate: string;
  reason: string;
  isFullDay: boolean;
  openTime: string | null;
  closeTime: string | null;
}

export interface DeliveryZone {
  id: string;
  barangay: string;
  fee: number;
  minOrderAmount: number;
  estimatedMinutes: number;
  isActive: boolean;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sectionType: 'menu' | 'party_platter';
  displayOrder: number;
  isActive: boolean;
}

export interface ModifierOption {
  id: string;
  modifierId: string;
  name: string;
  priceDelta: number;
  isDefault: boolean;
  isAvailable: boolean;
  displayOrder: number;
}

export interface ProductModifier {
  id: string;
  productId: string;
  name: string;
  selectionType: 'single' | 'multiple';
  isRequired: boolean;
  displayOrder: number;
  options: ModifierOption[];
}

export interface Product {
  id: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  name: string;
  slug: string;
  description: string;
  price: number;
  imageUrl: string | null;
  productType: 'menu' | 'group_meal' | 'party_platter';
  servingSize: string | null;
  includedItems: string[] | null;
  isAvailable: boolean;
  isBestSeller: boolean;
  isVegetarian: boolean;
  isComboUpsell: boolean;
  displayOrder: number;
  modifiers: ProductModifier[];
}

export interface SelectedCartModifier {
  modifierId: string;
  modifierName: string;
  optionId: string;
  optionName: string;
  priceDelta: number;
}

export interface CartItem {
  cartKey: string;
  productId: string;
  productName: string;
  imageUrl: string | null;
  basePrice: number;
  unitPrice: number;
  quantity: number;
  categorySlug: string;
  selectedModifiers: SelectedCartModifier[];
}

export interface BootstrapPayload {
  settings: StoreSettings;
  hours: StoreHour[];
  closures: SpecialClosure[];
  deliveryZones: DeliveryZone[];
  liveStatus: StoreLiveStatus;
  categories: Category[];
  products: Product[];
}

export interface OrderReview {
  rating: number;
  comment: string | null;
  createdAt: string;
}

export interface PublicOrderReview {
  id: string;
  reviewerName: string;
  rating: number;
  comment: string | null;
  recordType: 'order' | 'party_platter' | 'reservation' | 'event_inquiry';
  fulfillmentType?: string | null;
  createdAt: string;
}

export interface PublicReviewsPayload {
  averageRating: number;
  totalReviews: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
  reviews: PublicOrderReview[];
}

export interface OrderRecord {
  id: string;
  orderReference: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  fulfillmentType: 'pickup' | 'delivery' | 'dine_in';
  orderTiming: 'asap' | 'scheduled';
  scheduledDate: string | null;
  scheduledTime: string | null;
  deliveryAddress: string | null;
  deliveryBarangay: string | null;
  deliveryLatitude: number | null;
  deliveryLongitude: number | null;
  guestCount: number | null;
  specialInstructions: string | null;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  status:
    | 'new'
    | 'confirmed'
    | 'preparing'
    | 'ready_for_pickup'
    | 'out_for_delivery'
    | 'completed'
    | 'cancelled';
  paymentMethod: string;
  paymentStatus: 'unpaid' | 'pending_verification' | 'paid' | 'rejected';
  estimatedPrepMinutes: number | null;
  riderId?: string | null;
  riderName?: string | null;
  review?: OrderReview | null;
  createdAt: string;
  updatedAt: string;
  items: Array<{
    id: string;
    productName: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
    modifiers: Array<{
      modifierName: string;
      optionName: string;
      priceDelta: number;
    }>;
  }>;
  payment?: {
    id: string;
    referenceNumber: string | null;
    status: string;
    notes: string | null;
  } | null;
  proofs?: Array<{
    id: string;
    fileUrl: string;
    originalFilename: string | null;
    uploadedAt: string;
  }>;
}

export interface AdminRiderLocationRecord {
  orderId: string;
  orderReference: string;
  riderId: string;
  riderName: string;
  customerName: string;
  deliveryAddress: string | null;
  deliveryBarangay: string | null;
  status: OrderRecord['status'];
  destinationLatitude: number | null;
  destinationLongitude: number | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  recordedAt: string | null;
  updatedAt: string | null;
}

export interface PublicRiderLocationSnapshot {
  available: boolean;
  reason?:
    | 'not_delivery'
    | 'no_rider'
    | 'not_started'
    | 'completed'
    | 'cancelled'
    | 'no_location'
    | 'unavailable';
  status: OrderRecord['status'];
  riderFirstName: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  recordedAt: string | null;
  updatedAt: string | null;
  destinationLatitude: number | null;
  destinationLongitude: number | null;
  serverTime: string;
}

export interface ReservationRecord {
  id: string;
  referenceCode: string;
  customerName: string;
  contactNumber: string;
  reservationDate: string;
  arrivalTime: string;
  guestCount: number;
  needsLongTable: boolean;
  preferredGroupMealId: string | null;
  preferredGroupMealName: string | null;
  specialRequests: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'completed' | 'cancelled';
  adminNotes: string | null;
  createdAt: string;
}

export interface PlatterOrderRecord {
  id: string;
  referenceCode: string;
  customerName: string;
  contactNumber: string;
  fulfillmentType: 'pickup' | 'delivery';
  deliveryAddress: string | null;
  deliveryBarangay: string | null;
  preferredDate: string;
  preferredTime: string;
  itemsJson: Array<{
    productId: string;
    productName: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  downpaymentRequired: number;
  specialInstructions: string | null;
  status: 'pending' | 'approved' | 'preparing' | 'ready' | 'completed' | 'rejected' | 'cancelled';
  adminNotes: string | null;
  createdAt: string;
}

export interface EventInquiryRecord {
  id: string;
  referenceCode: string;
  fullName: string;
  contactNumber: string;
  email: string | null;
  eventType: string;
  eventDate: string;
  eventVenue: string;
  venueLatitude?: number | null;
  venueLongitude?: number | null;
  estimatedGuests: number;
  preferredPackage: string;
  additionalRequests: string | null;
  status: 'new' | 'contacted' | 'quotation_sent' | 'confirmed' | 'completed' | 'cancelled';
  adminNotes: string | null;
  createdAt: string;
}

export interface CustomerRecord {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  defaultAddress: string | null;
  defaultBarangay: string | null;
  totalOrders: number;
  totalSpent: number;
  lastOrderAt: string | null;
}

export interface AuthUserProfile {
  id: string;
  uid: string;
  email: string;
  fullName: string | null;
  role: 'admin' | 'staff' | 'rider' | 'customer';
}

export interface TeamMemberRecord {
  id: string;
  email: string;
  fullName: string | null;
  role: 'admin' | 'staff' | 'rider' | 'customer';
  createdAt: string;
  activeDeliveries?: number;
  completedDeliveries?: number;
}
