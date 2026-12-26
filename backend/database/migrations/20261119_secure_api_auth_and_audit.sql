-- SPER ERP API migration
-- IMPORTANT: Take a database backup and inspect existing password triggers/data before applying.
-- This migration is designed for the users table in backend/legacy/sql/.../supabase_schema.sql.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS hashed_password TEXT,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

-- Columns used by the first API modules; IF NOT EXISTS keeps this safe where legacy setup scripts already added them.
ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS check_in_location TEXT,
  ADD COLUMN IF NOT EXISTS check_out_location TEXT;

ALTER TABLE public.inventory_items
  ADD COLUMN IF NOT EXISTS name_ar TEXT,
  ADD COLUMN IF NOT EXISTS category_ar TEXT,
  ADD COLUMN IF NOT EXISTS warehouse_type TEXT DEFAULT 'raw';

-- Stop the old legacy trigger from re-hashing/overwriting values as the password columns are migrated.
DROP TRIGGER IF EXISTS trg_hash_password ON public.users;
-- This SECURITY DEFINER helper belongs to the old browser-side login flow.
-- The Express API now performs password verification on the server.
DROP FUNCTION IF EXISTS public.verify_login(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.hash_user_password();

-- Preserve existing bcrypt hashes. Hash any remaining legacy plain-text password_hash values.
UPDATE public.users
SET hashed_password = crypt(password_hash, gen_salt('bf', 12))
WHERE (hashed_password IS NULL OR hashed_password = '')
  AND password_hash IS NOT NULL
  AND password_hash <> '';

-- The new API uses hashed_password only. The old column must no longer store plain-text passwords.
ALTER TABLE public.users ALTER COLUMN password_hash DROP NOT NULL;
UPDATE public.users SET password_hash = NULL WHERE password_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.api_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  module TEXT NOT NULL,
  entity_id UUID,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.api_audit_logs ENABLE ROW LEVEL SECURITY;
-- No browser-facing policies are created for this server-only audit table.

CREATE INDEX IF NOT EXISTS idx_api_audit_logs_actor_created
  ON public.api_audit_logs(actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_audit_logs_module_created
  ON public.api_audit_logs(module, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_employee_date
  ON public.attendance(employee_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_leave_requests_status_created
  ON public.leave_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_transactions_date
  ON public.inventory_transactions(date DESC);
CREATE INDEX IF NOT EXISTS idx_payroll_month
  ON public.payroll(month);

-- The Express API connects through a trusted server-side database connection.
-- Do not expose DATABASE_URL or any database password in Angular.
