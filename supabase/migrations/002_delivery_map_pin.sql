-- ============================================================================
-- VALCO CAFE — Migration 002: Pin-Point Map Delivery Coordinates
-- Run this in Supabase SQL Editor if you already ran 001_valco_schema.sql.
-- ============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivery_latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS delivery_longitude DOUBLE PRECISION;
