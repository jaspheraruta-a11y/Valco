-- ============================================================================
-- VALCO CAFE — COMPLETE SUPABASE POSTGRESQL SCHEMA, RLS, STORAGE & SEED
-- Run this script once in your Supabase Dashboard -> SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- 1. TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('admin', 'staff', 'rider', 'customer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT DEFAULT '',
  section_type TEXT NOT NULL DEFAULT 'menu' CHECK (section_type IN ('menu', 'party_platter')),
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  price DOUBLE PRECISION NOT NULL CHECK (price >= 0),
  image_url TEXT,
  product_type TEXT NOT NULL DEFAULT 'menu' CHECK (product_type IN ('menu', 'group_meal', 'party_platter')),
  serving_size TEXT,
  included_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_best_seller BOOLEAN NOT NULL DEFAULT FALSE,
  is_vegetarian BOOLEAN NOT NULL DEFAULT FALSE,
  is_combo_upsell BOOLEAN NOT NULL DEFAULT FALSE,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.product_modifiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  selection_type TEXT NOT NULL DEFAULT 'single' CHECK (selection_type IN ('single', 'multiple')),
  is_required BOOLEAN NOT NULL DEFAULT FALSE,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.modifier_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  modifier_id UUID NOT NULL REFERENCES public.product_modifiers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price_delta DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (price_delta >= 0),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  email TEXT,
  default_address TEXT,
  default_barangay TEXT,
  total_orders INTEGER NOT NULL DEFAULT 0,
  total_spent DOUBLE PRECISION NOT NULL DEFAULT 0,
  last_order_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_reference TEXT NOT NULL UNIQUE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_email TEXT,
  fulfillment_type TEXT NOT NULL CHECK (fulfillment_type IN ('pickup', 'delivery', 'dine_in')),
  order_timing TEXT NOT NULL DEFAULT 'asap' CHECK (order_timing IN ('asap', 'scheduled')),
  scheduled_date TEXT,
  scheduled_time TEXT,
  delivery_address TEXT,
  delivery_barangay TEXT,
  delivery_latitude DOUBLE PRECISION,
  delivery_longitude DOUBLE PRECISION,
  guest_count INTEGER,
  special_instructions TEXT,
  subtotal DOUBLE PRECISION NOT NULL CHECK (subtotal >= 0),
  delivery_fee DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  total_amount DOUBLE PRECISION NOT NULL CHECK (total_amount >= 0),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'completed', 'cancelled')),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash_pickup', 'cash_delivery', 'cash_dine_in', 'qr_gcash_maya', 'card_at_store')),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'pending_verification', 'paid', 'rejected')),
  estimated_prep_minutes INTEGER DEFAULT 20,
  rider_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  rider_name TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  unit_price DOUBLE PRECISION NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  line_total DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS public.order_item_modifiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_item_id UUID NOT NULL REFERENCES public.order_items(id) ON DELETE CASCADE,
  modifier_name TEXT NOT NULL,
  option_name TEXT NOT NULL,
  price_delta DOUBLE PRECISION NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'manual' CHECK (provider IN ('manual', 'paymongo')),
  method TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'pending_verification', 'paid', 'rejected')),
  reference_number TEXT,
  verified_by_uid UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payment_proofs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  file_url TEXT NOT NULL,
  storage_path TEXT,
  original_filename TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  reservation_date TEXT NOT NULL,
  arrival_time TEXT NOT NULL,
  guest_count INTEGER NOT NULL CHECK (guest_count > 0),
  needs_long_table BOOLEAN NOT NULL DEFAULT FALSE,
  preferred_group_meal_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  preferred_group_meal_name TEXT,
  special_requests TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'completed', 'cancelled')),
  admin_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.party_platter_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  fulfillment_type TEXT NOT NULL CHECK (fulfillment_type IN ('pickup', 'delivery')),
  delivery_address TEXT,
  delivery_barangay TEXT,
  preferred_date TEXT NOT NULL,
  preferred_time TEXT NOT NULL,
  items_json JSONB NOT NULL,
  subtotal DOUBLE PRECISION NOT NULL,
  delivery_fee DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_amount DOUBLE PRECISION NOT NULL,
  downpayment_required DOUBLE PRECISION NOT NULL DEFAULT 0,
  special_instructions TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'preparing', 'ready', 'completed', 'rejected', 'cancelled')),
  admin_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.event_inquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  email TEXT,
  event_type TEXT NOT NULL,
  event_date TEXT NOT NULL,
  event_venue TEXT NOT NULL,
  estimated_guests INTEGER NOT NULL CHECK (estimated_guests >= 15),
  preferred_package TEXT NOT NULL,
  additional_requests TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'quotation_sent', 'confirmed', 'completed', 'cancelled')),
  admin_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.store_hours (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  day_of_week INTEGER NOT NULL UNIQUE CHECK (day_of_week BETWEEN 0 AND 6),
  day_name TEXT NOT NULL,
  is_open BOOLEAN NOT NULL DEFAULT TRUE,
  open_time TEXT NOT NULL,
  close_time TEXT NOT NULL,
  dine_in_last_order TEXT NOT NULL,
  pickup_last_order TEXT NOT NULL,
  delivery_last_order TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.special_closures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  closure_date TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  is_full_day BOOLEAN NOT NULL DEFAULT TRUE,
  open_time TEXT,
  close_time TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.delivery_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barangay TEXT NOT NULL UNIQUE,
  fee DOUBLE PRECISION NOT NULL CHECK (fee >= 0),
  min_order_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  estimated_minutes INTEGER NOT NULL DEFAULT 35,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.store_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  cafe_name TEXT NOT NULL DEFAULT 'VALCO Cafe',
  tagline TEXT NOT NULL DEFAULT 'Good Food. Great Coffee. Better Moments.',
  phone_number TEXT NOT NULL DEFAULT '+63 917 000 0000 (Placeholder — Update in Admin)',
  address TEXT NOT NULL DEFAULT 'Poblacion, Valencia City, Bukidnon (Placeholder Address)',
  city TEXT NOT NULL DEFAULT 'Valencia City, Bukidnon',
  facebook_url TEXT NOT NULL DEFAULT 'https://facebook.com/valcocafe',
  instagram_url TEXT NOT NULL DEFAULT 'https://instagram.com/valcocafe',
  timezone TEXT NOT NULL DEFAULT 'Asia/Manila',
  is_temporarily_closed BOOLEAN NOT NULL DEFAULT FALSE,
  temporary_closure_message TEXT DEFAULT '',
  is_online_ordering_paused BOOLEAN NOT NULL DEFAULT FALSE,
  pause_message TEXT DEFAULT 'Online ordering is temporarily paused due to high in-store volume.',
  is_delivery_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  default_delivery_fee DOUBLE PRECISION NOT NULL DEFAULT 50,
  estimated_prep_minutes INTEGER NOT NULL DEFAULT 20,
  platter_lead_time_hours INTEGER NOT NULL DEFAULT 24,
  platter_downpayment_percent INTEGER NOT NULL DEFAULT 50,
  payment_qr_url TEXT DEFAULT '',
  payment_account_name TEXT DEFAULT 'VALCO Cafe Official (Placeholder)',
  payment_account_number TEXT DEFAULT '0917-000-0000 (GCash / Maya / QRPh)',
  catering_starting_price DOUBLE PRECISION NOT NULL DEFAULT 5000,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_categories_section_order ON public.categories(section_type, display_order);
CREATE INDEX IF NOT EXISTS idx_products_category ON public.products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_type_avail ON public.products(product_type, is_available);
CREATE INDEX IF NOT EXISTS idx_modifiers_product ON public.product_modifiers(product_id);
CREATE INDEX IF NOT EXISTS idx_modifier_options_modifier ON public.modifier_options(modifier_id);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON public.orders(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_phone ON public.orders(customer_phone);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON public.order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_order ON public.payments(order_id);
CREATE INDEX IF NOT EXISTS idx_reservations_date_status ON public.reservations(reservation_date, status);
CREATE INDEX IF NOT EXISTS idx_platter_orders_date_status ON public.party_platter_orders(preferred_date, status);
CREATE INDEX IF NOT EXISTS idx_event_inquiries_status ON public.event_inquiries(status, event_date);

-- ============================================================================
-- 3. AUTO-PROFILE TRIGGER ON SUPABASE AUTH SIGNUP
-- Promotes the very first registered user to 'admin'; subsequent users default to 'customer'.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  has_admin BOOLEAN;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'admin') INTO has_admin;
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, ''), '@', 1)),
    CASE WHEN NOT has_admin THEN 'admin' ELSE 'customer' END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ============================================================================
-- 4. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_staff_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('admin', 'staff')
  );
$$;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_modifiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modifier_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_item_modifiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.party_platter_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.special_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;

-- Profiles: users read own profile; admins manage all
DROP POLICY IF EXISTS "profiles_select_self_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_self_or_admin" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_staff_or_admin());

DROP POLICY IF EXISTS "profiles_admin_all" ON public.profiles;
CREATE POLICY "profiles_admin_all" ON public.profiles
  FOR ALL USING (public.is_staff_or_admin());

-- Public catalog & store configuration: readable by everyone, writable by staff/admin only
DROP POLICY IF EXISTS "public_read_categories" ON public.categories;
CREATE POLICY "public_read_categories" ON public.categories FOR SELECT USING (is_active = TRUE OR public.is_staff_or_admin());
DROP POLICY IF EXISTS "admin_manage_categories" ON public.categories;
CREATE POLICY "admin_manage_categories" ON public.categories FOR ALL USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "public_read_products" ON public.products;
CREATE POLICY "public_read_products" ON public.products FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "admin_manage_products" ON public.products;
CREATE POLICY "admin_manage_products" ON public.products FOR ALL USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "public_read_modifiers" ON public.product_modifiers;
CREATE POLICY "public_read_modifiers" ON public.product_modifiers FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "admin_manage_modifiers" ON public.product_modifiers;
CREATE POLICY "admin_manage_modifiers" ON public.product_modifiers FOR ALL USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "public_read_modifier_options" ON public.modifier_options;
CREATE POLICY "public_read_modifier_options" ON public.modifier_options FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "admin_manage_modifier_options" ON public.modifier_options;
CREATE POLICY "admin_manage_modifier_options" ON public.modifier_options FOR ALL USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "public_read_store_hours" ON public.store_hours;
CREATE POLICY "public_read_store_hours" ON public.store_hours FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "admin_manage_store_hours" ON public.store_hours;
CREATE POLICY "admin_manage_store_hours" ON public.store_hours FOR ALL USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "public_read_special_closures" ON public.special_closures;
CREATE POLICY "public_read_special_closures" ON public.special_closures FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "admin_manage_special_closures" ON public.special_closures;
CREATE POLICY "admin_manage_special_closures" ON public.special_closures FOR ALL USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "public_read_delivery_zones" ON public.delivery_zones;
CREATE POLICY "public_read_delivery_zones" ON public.delivery_zones FOR SELECT USING (is_active = TRUE OR public.is_staff_or_admin());
DROP POLICY IF EXISTS "admin_manage_delivery_zones" ON public.delivery_zones;
CREATE POLICY "admin_manage_delivery_zones" ON public.delivery_zones FOR ALL USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "public_read_store_settings" ON public.store_settings;
CREATE POLICY "public_read_store_settings" ON public.store_settings FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "admin_manage_store_settings" ON public.store_settings;
CREATE POLICY "admin_manage_store_settings" ON public.store_settings FOR ALL USING (public.is_staff_or_admin());

-- Sensitive operational tables: restricted to staff/admin via RLS (customer writes go through validated backend API)
DROP POLICY IF EXISTS "admin_all_customers" ON public.customers;
CREATE POLICY "admin_all_customers" ON public.customers FOR ALL USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "admin_all_orders" ON public.orders;
CREATE POLICY "admin_all_orders" ON public.orders FOR ALL USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "admin_all_order_items" ON public.order_items;
CREATE POLICY "admin_all_order_items" ON public.order_items FOR ALL USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "admin_all_order_item_modifiers" ON public.order_item_modifiers;
CREATE POLICY "admin_all_order_item_modifiers" ON public.order_item_modifiers FOR ALL USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "admin_all_payments" ON public.payments;
CREATE POLICY "admin_all_payments" ON public.payments FOR ALL USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "admin_all_payment_proofs" ON public.payment_proofs;
CREATE POLICY "admin_all_payment_proofs" ON public.payment_proofs FOR ALL USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "admin_all_reservations" ON public.reservations;
CREATE POLICY "admin_all_reservations" ON public.reservations FOR ALL USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "admin_all_platter_orders" ON public.party_platter_orders;
CREATE POLICY "admin_all_platter_orders" ON public.party_platter_orders FOR ALL USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "admin_all_event_inquiries" ON public.event_inquiries;
CREATE POLICY "admin_all_event_inquiries" ON public.event_inquiries FOR ALL USING (public.is_staff_or_admin());

-- ============================================================================
-- 5. SUPABASE STORAGE BUCKETS & POLICIES
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('valco-media', 'valco-media', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('payment-proofs', 'payment-proofs', FALSE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "valco_media_public_read" ON storage.objects;
CREATE POLICY "valco_media_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'valco-media');

DROP POLICY IF EXISTS "valco_media_admin_write" ON storage.objects;
CREATE POLICY "valco_media_admin_write" ON storage.objects
  FOR ALL USING (bucket_id = 'valco-media' AND public.is_staff_or_admin());

DROP POLICY IF EXISTS "payment_proofs_admin_read" ON storage.objects;
CREATE POLICY "payment_proofs_admin_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'payment-proofs' AND public.is_staff_or_admin());

-- ============================================================================
-- 6. ENABLE SUPABASE REALTIME ON LIVE ADMIN TABLES
-- ============================================================================

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.reservations;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.party_platter_orders;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.event_inquiries;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.payment_proofs;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
