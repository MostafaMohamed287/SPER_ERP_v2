-- ============================================================================
-- SPER ERP — DESTRUCTIVE / IRREVERSIBLE Migration: Retire Legacy Password Auth
--
-- WARNING:
--   - Permanently clears public.users.password_hash values (sets them to NULL).
--   - Drops legacy trigger trg_hash_password and functions verify_login / hash_user_password.
--   - Removes NOT NULL constraint from public.users.password_hash (column itself
--     is kept as nullable NULL so existing INSERT statements remain compatible).
--
-- PREREQUISITES (do NOT apply until ALL are true):
--   1. Full database backup taken and verified restorable.
--   2. 20261119_secure_api_auth_and_audit.sql applied successfully.
--   3. Express login tested successfully with real accounts (using hashed_password).
--   4. No browser/client code still calls RPC verify_login().
--
-- DO NOT run automatically; review carefully in Supabase SQL Editor.
-- ============================================================================

-- Pre-check (run separately before applying):
--   SELECT id, username, email, status,
--          (hashed_password ~ '^\$2[aby]\$[0-9]{2}\$.{53}$') AS valid_bcrypt
--   FROM public.users
--   WHERE hashed_password IS NULL
--      OR hashed_password !~ '^\$2[aby]\$[0-9]{2}\$.{53}$';

BEGIN;

-- Safety guard: refuse to proceed if ANY user lacks a valid bcrypt hashed_password.
DO $$
DECLARE
  v_missing INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_missing
  FROM public.users
  WHERE hashed_password IS NULL
     OR hashed_password !~ '^\$2[aby]\$[0-9]{2}\$.{53}$';

  IF v_missing > 0 THEN
    RAISE EXCEPTION 'Aborting destructive cleanup: % user(s) do not have a valid bcrypt hashed_password.', v_missing;
  END IF;
END;
$$;

-- Stop the legacy auto-hash trigger before clearing password_hash.
DROP TRIGGER IF EXISTS trg_hash_password ON public.users;

-- Remove the legacy browser-side SECURITY DEFINER login helper and trigger function.
DROP FUNCTION IF EXISTS public.verify_login(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.hash_user_password();

-- Allow API inserts to omit legacy plain-text passwords and erase old values.
ALTER TABLE public.users ALTER COLUMN password_hash DROP NOT NULL;
UPDATE public.users SET password_hash = NULL WHERE password_hash IS NOT NULL;

COMMIT;

-- Rollback:
--   IRREVERSIBLE for erased password_hash values and dropped functions/triggers.
--   Restoring them requires your pre-migration database backup (and re-running
--   backend/legacy/sql/models/migrations/009_password_encryption.sql only if
--   you intentionally revert to the legacy login flow).
