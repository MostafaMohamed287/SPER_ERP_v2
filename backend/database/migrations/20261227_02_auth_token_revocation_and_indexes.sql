-- ============================================================================
-- SPER ERP — Safe Additive Auth Hardening: Token Revocation & Unique Indexes
-- Adds token_version and password_changed_at for JWT revocation on password
-- change, plus guarded unique indexes for LOWER(email) and attendance(employee_id, date).
-- Aborts safely with an explicit message if duplicate data already exists.
--
-- Express backend works cleanly BOTH before and after this migration is applied.
-- DO NOT run automatically; review first in Supabase SQL Editor.
-- ============================================================================

-- Pre-checks (run separately before applying):
--   -- 1. Check for case-insensitive duplicate emails:
--   SELECT LOWER(email) AS email_lower, COUNT(*)
--   FROM public.users
--   GROUP BY LOWER(email)
--   HAVING COUNT(*) > 1;
--
--   -- 2. Check for duplicate attendance rows per employee and date:
--   SELECT employee_id, date, COUNT(*)
--   FROM public.attendance
--   WHERE employee_id IS NOT NULL
--   GROUP BY employee_id, date
--   HAVING COUNT(*) > 1;

BEGIN;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.users
    GROUP BY LOWER(email)
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate emails differing only by case exist in public.users; resolve them before creating idx_users_email_lower_unique.';
  END IF;

  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower_unique
    ON public.users (LOWER(email));
END;
$$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.attendance
    WHERE employee_id IS NOT NULL
    GROUP BY employee_id, date
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate (employee_id, date) rows exist in public.attendance; resolve them before creating idx_attendance_employee_date_unique.';
  END IF;

  CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_employee_date_unique
    ON public.attendance (employee_id, date);
END;
$$;

COMMIT;

-- Rollback (non-destructive to existing accounts; disables revocation until re-added):
--   DROP INDEX IF EXISTS idx_attendance_employee_date_unique;
--   DROP INDEX IF EXISTS idx_users_email_lower_unique;
--   ALTER TABLE public.users
--     DROP COLUMN IF EXISTS password_changed_at,
--     DROP COLUMN IF EXISTS token_version;
