-- ============================================================================
-- VALCO CAFE — MIGRATION 003: RIDER ROLE & DELIVERY ASSIGNMENT
-- Run this in your Supabase Dashboard -> SQL Editor to enable native
-- rider role constraints and order rider assignment columns.
-- ============================================================================

-- 1. Expand public.profiles role constraint to include 'rider'
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('admin', 'staff', 'rider', 'customer'));

-- 2. Add rider assignment columns to public.orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS rider_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS rider_name TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_rider_id ON public.orders(rider_id);

-- 3. Helper function & RLS policies for riders
CREATE OR REPLACE FUNCTION public.is_rider()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role IN ('rider', 'staff', 'admin')
  );
$$;

DROP POLICY IF EXISTS "riders_read_delivery_orders" ON public.orders;
CREATE POLICY "riders_read_delivery_orders"
  ON public.orders FOR SELECT
  USING (
    public.is_rider()
    AND fulfillment_type = 'delivery'
  );

DROP POLICY IF EXISTS "riders_read_delivery_order_items" ON public.order_items;
CREATE POLICY "riders_read_delivery_order_items"
  ON public.order_items FOR SELECT
  USING (
    public.is_rider()
    AND EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id AND o.fulfillment_type = 'delivery'
    )
  );
