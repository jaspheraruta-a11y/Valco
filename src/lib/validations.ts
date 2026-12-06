import { z } from 'zod';

export const createOrderSchema = z.object({
  idempotencyKey: z.string().min(8).max(120).optional(),
  customerName: z.string().trim().min(2, 'Please enter your full name').max(120),
  customerPhone: z.string().trim().min(7, 'Please enter a valid contact number').max(30),
  customerEmail: z.string().trim().email('Invalid email').optional().or(z.literal('')),
  fulfillmentType: z.enum(['pickup', 'delivery', 'dine_in']),
  orderTiming: z.enum(['asap', 'scheduled']),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  scheduledTime: z.string().regex(/^\d{2}:\d{2}$/).optional().or(z.literal('')),
  deliveryAddress: z.string().trim().max(300).optional().or(z.literal('')),
  deliveryBarangay: z.string().trim().max(120).optional().or(z.literal('')),
  deliveryLatitude: z.number().min(-90).max(90).optional().nullable(),
  deliveryLongitude: z.number().min(-180).max(180).optional().nullable(),
  guestCount: z.number().int().min(1).max(60).optional(),
  specialInstructions: z.string().trim().max(500).optional().or(z.literal('')),
  paymentMethod: z.enum([
    'cash_pickup',
    'cash_delivery',
    'cash_dine_in',
    'qr_gcash_maya',
    'card_at_store',
  ]),
  paymentReferenceNumber: z.string().trim().max(100).optional().or(z.literal('')),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().min(1).max(50),
        selectedOptionIds: z.array(z.string().uuid()).default([]),
      }),
    )
    .min(1, 'Your cart is empty'),
});

export const createReservationSchema = z.object({
  customerName: z.string().trim().min(2, 'Name is required').max(120),
  contactNumber: z.string().trim().min(7, 'Contact number is required').max(30),
  reservationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid date'),
  arrivalTime: z.string().regex(/^\d{2}:\d{2}$/, 'Select a valid arrival time'),
  guestCount: z.number().int().min(1).max(60),
  needsLongTable: z.boolean().default(false),
  preferredGroupMealId: z.string().uuid().optional().or(z.literal('')),
  specialRequests: z.string().trim().max(600).optional().or(z.literal('')),
});

export const createPlatterOrderSchema = z.object({
  customerName: z.string().trim().min(2, 'Name is required').max(120),
  contactNumber: z.string().trim().min(7, 'Contact number is required').max(30),
  fulfillmentType: z.enum(['pickup', 'delivery']),
  deliveryAddress: z.string().trim().max(300).optional().or(z.literal('')),
  deliveryBarangay: z.string().trim().max(120).optional().or(z.literal('')),
  preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid date'),
  preferredTime: z.string().regex(/^\d{2}:\d{2}$/, 'Select a valid time'),
  specialInstructions: z.string().trim().max(600).optional().or(z.literal('')),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().min(1).max(30),
      }),
    )
    .min(1, 'Select at least one party platter'),
});

export const createEventInquirySchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  contactNumber: z.string().trim().min(7, 'Contact number is required').max(30),
  email: z.string().trim().email('Invalid email').optional().or(z.literal('')),
  eventType: z.enum([
    'Wedding',
    'Birthday',
    'Corporate Event',
    'Private Party',
    'Special Celebration',
  ]),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid event date'),
  eventVenue: z.string().trim().min(3, 'Please specify the event venue').max(250),
  venueLatitude: z.number().min(-90).max(90).optional().nullable(),
  venueLongitude: z.number().min(-180).max(180).optional().nullable(),
  estimatedGuests: z.number().int().min(15, 'Minimum 15 guests').max(2000),
  preferredPackage: z.string().trim().min(2).max(150),
  additionalRequests: z.string().trim().max(800).optional().or(z.literal('')),
});

export const adminProductSchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().min(4).max(600),
  price: z.number().min(1).max(100000),
  imageUrl: z.string().trim().max(500).optional().nullable(),
  productType: z.enum(['menu', 'group_meal', 'party_platter']).default('menu'),
  servingSize: z.string().trim().max(100).optional().nullable(),
  includedItems: z.array(z.string().trim().min(1).max(200)).optional().default([]),
  isAvailable: z.boolean().default(true),
  isBestSeller: z.boolean().default(false),
  isVegetarian: z.boolean().default(false),
  isComboUpsell: z.boolean().default(false),
  displayOrder: z.number().int().min(0).max(9999).default(0),
  modifiers: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(100),
        selectionType: z.enum(['single', 'multiple']),
        isRequired: z.boolean(),
        options: z
          .array(
            z.object({
              name: z.string().trim().min(1).max(100),
              priceDelta: z.number().min(0).max(10000),
              isDefault: z.boolean().default(false),
              isAvailable: z.boolean().default(true),
            }),
          )
          .min(1),
      }),
    )
    .optional(),
});

export const adminCategorySchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional().default(''),
  sectionType: z.enum(['menu', 'party_platter']).default('menu'),
  displayOrder: z.number().int().min(0).max(999).default(0),
  isActive: z.boolean().default(true),
});

export const adminStoreSettingsSchema = z.object({
  cafeName: z.string().trim().min(2).max(120),
  tagline: z.string().trim().min(2).max(200),
  phoneNumber: z.string().trim().min(4).max(80),
  address: z.string().trim().min(4).max(250),
  city: z.string().trim().min(2).max(120),
  facebookUrl: z.string().trim().max(300),
  instagramUrl: z.string().trim().max(300),
  isTemporarilyClosed: z.boolean(),
  temporaryClosureMessage: z.string().trim().max(300).optional().default(''),
  isOnlineOrderingPaused: z.boolean(),
  pauseMessage: z.string().trim().max(300).optional().default(''),
  isDeliveryEnabled: z.boolean(),
  defaultDeliveryFee: z.number().min(0).max(5000),
  estimatedPrepMinutes: z.number().int().min(5).max(240),
  platterLeadTimeHours: z.number().int().min(1).max(168),
  platterDownpaymentPercent: z.number().int().min(0).max(100),
  paymentQrUrl: z.string().trim().max(500).optional().default(''),
  paymentAccountName: z.string().trim().max(150).optional().default(''),
  paymentAccountNumber: z.string().trim().max(150).optional().default(''),
  cateringStartingPrice: z.number().min(0).max(500000),
});

export const adminStoreHoursSchema = z.object({
  hours: z
    .array(
      z.object({
        dayOfWeek: z.number().int().min(0).max(6),
        dayName: z.string(),
        isOpen: z.boolean(),
        openTime: z.string().regex(/^\d{2}:\d{2}$/),
        closeTime: z.string().regex(/^\d{2}:\d{2}$/),
        dineInLastOrder: z.string().regex(/^\d{2}:\d{2}$/),
        pickupLastOrder: z.string().regex(/^\d{2}:\d{2}$/),
        deliveryLastOrder: z.string().regex(/^\d{2}:\d{2}$/),
      }),
    )
    .length(7),
});
