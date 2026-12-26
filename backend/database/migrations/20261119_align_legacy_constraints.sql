-- SPER ERP legacy constraint alignment.
-- Apply only after 20261119_secure_api_auth_and_audit.sql and after taking a backup.
-- This incorporates the allowed values already documented in the supplied update_v4.sql
-- and scratch/fix_db_constraints.sql files.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.users
    WHERE role NOT IN (
      'hr', 'employee', 'owner', 'hr manager', 'manager',
      'hall manager', 'qc inspector', 'quality manager',
      'warehouse manager', 'maintenance manager', 'technician',
      'procurement manager', 'procurement specialist', 'purchasing manager',
      'engineering manager', 'engineer', 'technical office',
      'sales manager', 'planning manager', 'accountant', 'chief accountant', 'cfo',
      'it support', 'it manager', 'spare parts inspector', 'supplier_external'
    )
  ) THEN
    RAISE EXCEPTION 'users.role contains values not covered by the reviewed role list; inspect existing data before changing the constraint.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.users
    WHERE department NOT IN (
      'Production', 'Warehouse', 'Administration', 'Packaging', 'Maintenance',
      'Procurement', 'Finance', 'IT', 'Quality', 'Engineering', 'Planning',
      'Health & Safety', 'Secretariat', 'Sales', 'Logistics', 'HR'
    )
  ) THEN
    RAISE EXCEPTION 'users.department contains values not covered by the reviewed department list; inspect existing data before changing the constraint.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.inventory_items
    WHERE category NOT IN (
      'Maintenance', 'Workshop', 'Supplies', 'Chemicals', 'Fixed Assets',
      'Raw Material', 'Finished Good', 'Spare Part', 'Packaging', 'Tools', 'Other'
    )
  ) THEN
    RAISE EXCEPTION 'inventory_items.category contains unreviewed values; inspect existing data before changing the constraint.';
  END IF;

  ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;
  ALTER TABLE public.users ADD CONSTRAINT users_role_check CHECK (role IN (
    'hr', 'employee', 'owner', 'hr manager', 'manager',
    'hall manager', 'qc inspector', 'quality manager',
    'warehouse manager', 'maintenance manager', 'technician',
    'procurement manager', 'procurement specialist', 'purchasing manager',
    'engineering manager', 'engineer', 'technical office',
    'sales manager', 'planning manager', 'accountant', 'chief accountant', 'cfo',
    'it support', 'it manager', 'spare parts inspector', 'supplier_external'
  ));

  ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_department_check;
  ALTER TABLE public.users ADD CONSTRAINT users_department_check CHECK (department IN (
    'Production', 'Warehouse', 'Administration', 'Packaging', 'Maintenance',
    'Procurement', 'Finance', 'IT', 'Quality', 'Engineering', 'Planning',
    'Health & Safety', 'Secretariat', 'Sales', 'Logistics', 'HR'
  ));

  ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_shift_check;
  ALTER TABLE public.users ADD CONSTRAINT users_shift_check CHECK (shift IN (
    'morning', 'evening', 'night', 'day', 'admin'
  ));

  ALTER TABLE public.inventory_items DROP CONSTRAINT IF EXISTS inventory_items_category_check;
  ALTER TABLE public.inventory_items ADD CONSTRAINT inventory_items_category_check CHECK (category IN (
    'Maintenance', 'Workshop', 'Supplies', 'Chemicals', 'Fixed Assets',
    'Raw Material', 'Finished Good', 'Spare Part', 'Packaging', 'Tools', 'Other'
  ));
END;
$$;
