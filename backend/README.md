# SPER ERP Backend (Express + Node.js)

This folder is the replacement API for the previous script-only backend.

## Architecture

- Angular calls the Express REST API under `/api/v1`.
- Express owns authentication, authorization, validation, business rules and audit events.
- PostgreSQL remains hosted by Supabase. The API connects to its PostgreSQL database using `DATABASE_URL`.
- Never put a database password or Supabase service-role secret in Angular.

## Current API modules

| Module | Base path | Main operations |
|---|---|---|
| Health | `/api/v1/health` | API liveness |
| Auth | `/api/v1/auth` | Login, current user, change password |
| Dashboard | `/api/v1/dashboard` | ERP overview metrics |
| Employees | `/api/v1/users` | List, details, create, update, deactivate |
| Attendance | `/api/v1/attendance` | List, check-in, check-out, daily summary |
| Leave requests | `/api/v1/leaves` | List, submit, approve/reject |
| Inventory | `/api/v1/inventory` | Items, stock movements |
| Finance | `/api/v1/finance` | Payroll, expenses, financial summary |

The API deliberately does not yet expose every table from the legacy SQL collection. Sales, CRM, purchasing, manufacturing, maintenance, fleet/logistics, AI and IoT should be added as separate modules after their data models and workflows are agreed by the team.

## Requirements

- Node.js 20 or newer
- A PostgreSQL connection string for the Supabase database
- A long random JWT secret

## Setup

1. Open a terminal in `backend`.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env` and fill in `DATABASE_URL` and `JWT_SECRET`.
4. Back up the Supabase database.
5. Review and apply `database/migrations/20261119_secure_api_auth_and_audit.sql` in Supabase SQL Editor.
6. Review existing role, department and inventory category values, then apply `database/migrations/20261119_align_legacy_constraints.sql`. This second migration stops with an error rather than silently removing any unrecognized values.
7. Start the API:
   ```bash
   npm run dev
   ```

8. Check `http://localhost:3000/api/v1/health`.

Do not run old files in `legacy/scripts`. They are preserved only for reference and must not be executed automatically.

## Supabase connection string

In Supabase Dashboard, use **Connect → Session pooler** for a persistent Node.js API connection. Copy the PostgreSQL connection string into `DATABASE_URL`. Ensure the password is URL-encoded if it contains reserved characters. Keep `.env` out of Git.

## Authentication

- Login accepts username or email and checks `users.hashed_password` with bcrypt.
- The API returns a short-lived JWT. The client must send it as `Authorization: Bearer <token>`.
- Every protected request re-checks the account's active status and current role from PostgreSQL.
- Passwords and password hashes are never returned by user endpoints.
- Employee deletion is a soft deactivation (`status = 'inactive'`) to preserve linked attendance, payroll and leave history.

## API response convention

Success:

```json
{ "success": true, "data": {} }
```

Error:

```json
{ "success": false, "error": { "code": "ERROR_CODE", "message": "Readable message" } }
```

List endpoints return `data` and a `pagination` object.

## Important database notes

- This implementation is based on the SQL files supplied in the project ZIP. The live Supabase schema was not available to inspect, so the team must apply/verify migrations against a backup before using the API with real data.
- The legacy SQL files were moved to `legacy/sql` for traceability; duplicate and scratch files were not combined or auto-executed.
- Existing RLS policies may remain permissive. The attendance feature still has a legacy browser-to-Supabase path. Do not disable or replace those policies until that feature is migrated and tested; then remove broad client policies and block browser access to sensitive tables.
- `009_password_encryption.sql` and earlier scripts contain a legacy password approach. The new API requires `hashed_password`; run the new migration only after checking current users and backup status. The migration also removes the old `verify_login` SECURITY DEFINER function so the browser-side login RPC is no longer exposed.
- Attendance check-in/out currently uses database server time. Shift-aware late calculations, QR validation and geofence enforcement need a separate agreed workflow; client-side location is not treated as trusted proof.
