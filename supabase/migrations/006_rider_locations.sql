-- ============================================================================
-- VALCO CAFE — MIGRATION 006: LIVE RIDER GPS LOCATIONS
-- Run this in your Supabase Dashboard -> SQL Editor after 005.
--
-- Stores the latest known GPS position for an active delivery.
-- One row per order (UNIQUE order_id); the API UPSERTs this row so the table
-- never grows into an unbounded location history.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.rider_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  rider_id UUID NOT NULL
    REFERENCES public.profiles(id)
    ON DELETE CASCADE,

  order_id UUID NOT NULL
    REFERENCES public.orders(id)
    ON DELETE CASCADE,

  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,

  accuracy DOUBLE PRECISION,

  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT rider_locations_order_unique UNIQUE (order_id),
  CONSTRAINT valid_latitude CHECK (latitude BETWEEN -90 AND 90),
  CONSTRAINT valid_longitude CHECK (longitude BETWEEN -180 AND 180),
  CONSTRAINT valid_accuracy CHECK (accuracy IS NULL OR accuracy >= 0)
);

CREATE INDEX IF NOT EXISTS idx_rider_locations_rider_id
  ON public.rider_locations(rider_id);

CREATE INDEX IF NOT EXISTS idx_rider_locations_order_id
  ON public.rider_locations(order_id);

-- Keep updated_at accurate for every UPSERT/UPDATE.
DROP TRIGGER IF EXISTS set_rider_locations_updated_at ON public.rider_locations;
CREATE TRIGGER set_rider_locations_updated_at
  BEFORE UPDATE ON public.rider_locations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- ROW LEVEL SECURITY
-- ============================================================================

ALTER TABLE public.rider_locations ENABLE ROW LEVEL SECURITY;

-- Staff/admin may inspect every active rider position.
DROP POLICY IF EXISTS "rider_locations_staff_read" ON public.rider_locations;
CREATE POLICY "rider_locations_staff_read"
  ON public.rider_locations FOR SELECT
  USING (public.is_staff_or_admin());

DROP POLICY IF EXISTS "rider_locations_staff_manage" ON public.rider_locations;
CREATE POLICY "rider_locations_staff_manage"
  ON public.rider_locations FOR ALL
  USING (public.is_staff_or_admin())
  WITH CHECK (public.is_staff_or_admin());

-- A rider may read only their own latest position.
DROP POLICY IF EXISTS "rider_locations_rider_read_own" ON public.rider_locations;
CREATE POLICY "rider_locations_rider_read_own"
  ON public.rider_locations FOR SELECT
  USING (rider_id = auth.uid());

-- A rider may insert only their own position, only for a delivery order that
-- is assigned to them and currently out_for_delivery.
DROP POLICY IF EXISTS "rider_locations_rider_insert_own" ON public.rider_locations;
CREATE POLICY "rider_locations_rider_insert_own"
  ON public.rider_locations FOR INSERT
  WITH CHECK (
    rider_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = rider_locations.order_id
        AND o.rider_id = auth.uid()
        AND o.fulfillment_type = 'delivery'
        AND o.status = 'out_for_delivery'
    )
  );

DROP POLICY IF EXISTS "rider_locations_rider_update_own" ON public.rider_locations;
CREATE POLICY "rider_locations_rider_update_own"
  ON public.rider_locations FOR UPDATE
  USING (
    rider_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = rider_locations.order_id
        AND o.rider_id = auth.uid()
        AND o.fulfillment_type = 'delivery'
        AND o.status = 'out_for_delivery'
    )
  )
  WITH CHECK (
    rider_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = rider_locations.order_id
        AND o.rider_id = auth.uid()
        AND o.fulfillment_type = 'delivery'
        AND o.status = 'out_for_delivery'
    )
  );

-- Riders may clean up their own row (e.g. when a delivery is closed).
DROP POLICY IF EXISTS "rider_locations_rider_delete_own" ON public.rider_locations;
CREATE POLICY "rider_locations_rider_delete_own"
  ON public.rider_locations FOR DELETE
  USING (rider_id = auth.uid());

-- NOTE: There is intentionally no customer SELECT policy. Customers receive
-- only their own verified order position through the secure Express endpoint
-- GET /api/tracking/:reference/rider-location.

-- ============================================================================
-- REALTIME
-- ============================================================================

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.rider_locations;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
