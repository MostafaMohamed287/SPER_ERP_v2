-- ============================================================================
-- SPER ERP — Safe Standalone Migration: api_audit_logs table
-- Can be applied independently at any time. Does NOT modify existing tables,
-- drop any objects, or erase any data.
-- DO NOT run automatically; review first in Supabase SQL Editor.
-- ============================================================================

-- Pre-check (run separately before applying if you want to inspect first):
--   SELECT to_regclass('public.api_audit_logs');
--   SELECT to_regclass('public.users');

BEGIN;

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

-- Server-only audit table: enable RLS with no browser-facing policies.
ALTER TABLE public.api_audit_logs ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_api_audit_logs_actor_created
  ON public.api_audit_logs(actor_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_api_audit_logs_module_created
  ON public.api_audit_logs(module, created_at DESC);

COMMIT;

-- Rollback (only if you intentionally want to remove the audit table and its logs):
--   DROP TABLE IF EXISTS public.api_audit_logs;
