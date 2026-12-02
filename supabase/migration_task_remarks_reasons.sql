-- Migration: Add separate remark, reason, completed_at, start_date, and depends_on columns to tasks
-- Run this SQL in your Supabase SQL Editor when convenient.
-- Note: The application also safely supports reading/writing remark, reason, and completed_at via fallback metadata if these columns are not yet applied.

ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS remark TEXT;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS reason TEXT;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS depends_on TEXT[] DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_tasks_completed_at ON public.tasks(completed_at);
