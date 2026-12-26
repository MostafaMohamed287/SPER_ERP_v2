# SPER ERP — development workspace

This workspace contains the Angular frontend and the rebuilt Express API.

## Project structure

```text
SPER_ERP/
├── backend/
│   ├── src/
│   │   ├── config/          # Environment and PostgreSQL pool
│   │   ├── database/       # Transaction helper
│   │   ├── middleware/     # Authentication, authorization, validation, errors
│   │   ├── modules/        # Auth, users, dashboard, attendance, leaves, inventory, finance
│   │   └── utils/          # Shared utilities and audit logging
│   ├── database/migrations/
│   ├── docs/
│   └── legacy/             # Old SQL/scripts kept as reference only
└── frontend-angular/
    ├── src/app/            # Canonical Angular application
    └── legacy-ui/          # Old duplicate folders, not part of the Angular build
```

## Start locally

### 1. Backend

```bash
cd backend
npm install
```

Copy `backend/.env.example` to `backend/.env`, then set `DATABASE_URL` and `JWT_SECRET`. Review and apply the two SQL migrations described in `backend/README.md` only after backing up the database.

```bash
npm run dev
```

API health check: `http://localhost:3000/api/v1/health`.

### 2. Angular

In a second terminal:

```bash
cd frontend-angular
npm install
npm start
```

Angular's development proxy sends `/api/*` requests to `http://localhost:3000`.

## Migration status

Login, the dashboard overview, inventory, finance and employee services have been switched to the Express API. The attendance service still contains legacy Supabase REST calls and demo data; its QR-station workflow has not been migrated. The Angular application is therefore in a transition state, not yet fully API-only. Do not disable the legacy database access until attendance has been migrated and end-to-end tested.

The existing Supabase PostgreSQL database is retained. The new API uses a private server-side PostgreSQL connection; no database password should be added to Angular.

## Important

- Do not copy `node_modules` between Windows and Linux. Run `npm install` on the machine where you are developing.
- Do not run scripts in `backend/legacy/scripts` or old SQL in `backend/legacy/sql` automatically.
- The code was checked for JavaScript syntax and Angular TypeScript type errors in the review environment. A live API/database integration test was not possible because no database connection string was supplied.
