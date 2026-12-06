-- VALCO Cafe — Order Reviews (1–5 Star Ratings & Comments)
-- Optional dedicated table for structured customer order reviews.
-- The server automatically uses this table once applied and falls back gracefully beforehand.

CREATE TABLE IF NOT EXISTS public.order_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  order_reference text NOT NULL UNIQUE,
  record_type text NOT NULL DEFAULT 'order'
    CHECK (record_type IN ('order', 'party_platter', 'reservation', 'event_inquiry')),
  customer_name text NOT NULL DEFAULT 'Guest',
  rating integer NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_reviews_reference ON public.order_reviews (order_reference);
CREATE INDEX IF NOT EXISTS idx_order_reviews_created_at ON public.order_reviews (created_at DESC);

ALTER TABLE public.order_reviews ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'order_reviews' AND policyname = 'Admin and staff can read all order reviews'
  ) THEN
    CREATE POLICY "Admin and staff can read all order reviews"
      ON public.order_reviews
      FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid() AND p.role IN ('admin', 'staff')
        )
      );
  END IF;
END $$;
