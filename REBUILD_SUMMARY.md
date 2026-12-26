# SPER ERP rebuild — handoff notes

## What changed

- Replaced the old test-only backend script with a modular Node.js 20+ / Express 5 REST API.
- Kept Supabase as the PostgreSQL host; the API connects server-side with `DATABASE_URL`.
- Added JWT login, bcrypt password verification/change, active-account checks, role middleware, request validation, rate limiting, and API audit logging.
- Added API modules for dashboard, users, attendance self check-in/out, leave requests, inventory, and finance.
- Made stock movements transactional and protected against issuing more stock than is available.
- Scoped employee, attendance, and leave visibility for department managers; sensitive operations remain role-protected on the server.
- Switched Angular login, dashboard, employee, inventory, and finance services to the Express API.
- Added Angular auth interception/guards, role-based navigation, an employee create/edit form, real account details in the navbar, and sign-out.
- Moved duplicate UI folders outside `src/app` into `frontend-angular/legacy-ui` for reference.
- Kept the old SQL/scripts under `backend/legacy`; they are reference material and are not auto-run.

## Verification completed

- Angular TypeScript check passed.
- Angular compiler/template check passed.
- Every JavaScript file under `backend/src` passed `node --check`.
- Backend unit tests passed: 8/8.

## Not yet completed / requires your environment

- The attendance Angular service still uses legacy Supabase REST calls and demo data. The new API has self check-in/out endpoints, but the existing HR QR-station flow is not migrated; QR validation and geofence enforcement must be implemented server-side before relying on them.
- AI and IoT are not integrated yet. The existing AI/IoT SQL was retained as reference; no live model, MQTT broker, or device integration is claimed.
- Sales, CRM, purchasing, manufacturing, maintenance, and further ERP workflows still need agreed schemas and API modules.
- The live Supabase database was not available in this review. Back up the database, inspect existing values, and apply the two migrations in order before starting the API.
- Backend npm dependencies must be installed locally (`npm install`). Backend startup and database integration were not verified here because no `DATABASE_URL` was supplied and backend dependencies were unavailable in the review environment.
- The Angular production bundle was not validated in this Linux review environment because the uploaded `node_modules` contains a Windows-specific esbuild binary. The TypeScript and Angular compiler checks did pass.

## Run locally

1. In `backend`, run `npm install`.
2. Copy `.env.example` to `.env`; set a real Supabase PostgreSQL `DATABASE_URL` and a random `JWT_SECRET` of at least 32 characters.
3. Back up Supabase. Review and apply `20261119_secure_api_auth_and_audit.sql`, then review and apply `20261119_align_legacy_constraints.sql`.
4. Run `npm run dev` from `backend`.
5. In another terminal, run `npm install` and `npm start` from `frontend-angular`.

Do not commit `.env`, database passwords, service-role keys, or production credentials.
