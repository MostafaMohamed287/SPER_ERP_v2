-- ============================================================================
-- SPER ERP — Safe Non-Destructive Auth & Column Preparation Migration
-- Revised from original 20261119 migration:
--   1. Fixes bcrypt double-hash bug (preserves existing $2a$/$2b$/$2y$ hashes).
--   2. Additive only: does NOT erase password_hash, does NOT drop NOT NULL,
--      and does NOT drop triggers or functions.
--   3. api_audit_logs moved to 20261227_01_create_api_audit_logs.sql.
--   4. Destructive legacy cleanup moved to
--      20261227_99_DESTRUCTIVE_retire_legacy_password_auth.sql.
--
-- IMPORTANT: Take a database backup before applying.
-- DO NOT run automatically; review first in Supabase SQL Editor.
-- ============================================================================

-- Pre-check (run separately before applying):
--   SELECT
--     COUNT(*) AS total_users,
--     COUNT(*) FILTER (WHERE hashed_password IS NOT NULL AND hashed_password <> '') AS has_hashed_password,
--     COUNT(*) FILTER (WHERE hashed_password ~ '^\$2[aby]\$[0-9]{2}\$.{53}$') AS valid_hashed_bcrypt,
--     COUNT(*) FILTER (WHERE password_hash ~ '^\$2[aby]\$[0-9]{2}\$.{53}$') AS legacy_col_is_bcrypt,
--     COUNT(*) FILTER (WHERE password_hash ~ '^\$2[aby]\$' AND password_hash !~ '^\$2[aby]\$[0-9]{2}\$.{53}$') AS legacy_col_malformed_bcrypt,
--     COUNT(*) FILTER (WHERE password_hash IS NOT NULL AND password_hash <> '' AND password_hash !~ '^\$2[aby]\$') AS legacy_col_plaintext
--   FROM public.users;

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS hashed_password TEXT,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

-- Additive columns used by attendance and inventory API modules.
ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS check_in_location TEXT,
  ADD COLUMN IF NOT EXISTS check_out_location TEXT;

ALTER TABLE public.inventory_items
  ADD COLUMN IF NOT EXISTS name_ar TEXT,
  ADD COLUMN IF NOT EXISTS category_ar TEXT,
  ADD COLUMN IF NOT EXISTS warehouse_type TEXT DEFAULT 'raw';

-- Step 1: Copy valid existing bcrypt hashes directly into hashed_password
-- WITHOUT re-hashing them (fixes the original double-hash bug).
UPDATE public.users
SET hashed_password = password_hash
WHERE (hashed_password IS NULL OR hashed_password = '')
  AND password_hash ~ '^\$2[aby]\$[0-9]{2}\$.{53}$';

-- Step 2: Hash ONLY remaining non-bcrypt legacy plain-text password_hash values.
-- Any malformed string starting with $2a$/$2b$/$2y$ is skipped for manual review.
UPDATE public.users
SET hashed_password = crypt(password_hash, gen_salt('bf', 12))
WHERE (hashed_password IS NULL OR hashed_password = '')
  AND password_hash IS NOT NULL
  AND password_hash <> ''
  AND password_hash !~ '^\$2[aby]\$';

-- Safe performance indexes.
CREATE INDEX IF NOT EXISTS idx_attendance_employee_date
  ON public.attendance(employee_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_leave_requests_status_created
  ON public.leave_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_transactions_date
  ON public.inventory_transactions(date DESC);
CREATE INDEX IF NOT EXISTS idx_payroll_month
  ON public.payroll(month);

COMMIT;

-- Rollback (leaves legacy password_hash untouched; safe to drop only new indexes/columns if unused):
--   DROP INDEX IF EXISTS idx_attendance_employee_date;
--   DROP INDEX IF EXISTS idx_leave_requests_status_created;
--   DROP INDEX IF EXISTS idx_inventory_transactions_date;
--   DROP INDEX IF EXISTS idx_payroll_month;
--   (Keep hashed_password/last_login_at if any account updated its password via Express.)
