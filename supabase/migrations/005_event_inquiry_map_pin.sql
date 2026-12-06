-- Optional migration: adds native venue_latitude / venue_longitude columns to event_inquiries
ALTER TABLE public.event_inquiries
  ADD COLUMN IF NOT EXISTS venue_latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS venue_longitude DOUBLE PRECISION;
