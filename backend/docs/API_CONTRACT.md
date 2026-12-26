# API contract (v1)

Base URL: `http://localhost:3000/api/v1`

All routes except `/health` and `/auth/login` require a JWT unless stated otherwise.

## Auth

- `POST /auth/login` `{ "username": "...", "password": "..." }`
- `GET /auth/me`
- `POST /auth/change-password` `{ "currentPassword": "...", "newPassword": "..." }`

Login response: `data.accessToken`, `data.tokenType`, `data.expiresIn`, `data.user`.

## Dashboard

- `GET /dashboard/overview`

## Employees

- `GET /users?page=1&limit=25&search=&department=&status=`
- `GET /users/:id`
- `POST /users`
- `PATCH /users/:id`
- `DELETE /users/:id` (soft deactivation, HR only)

## Attendance

- `GET /attendance?page=1&limit=50&date=YYYY-MM-DD&employeeId=&from=&to=`
- `POST /attendance/check-in` optional body `{ "latitude": 30.0, "longitude": 31.0, "note": "Gate A" }`
- `POST /attendance/check-out` optional body with the same shape
- `GET /attendance/summary` (HR/manager)

## Leave requests

- `GET /leaves?page=1&limit=25&status=&employeeId=`
- `POST /leaves` `{ "type": "Annual", "start_date": "YYYY-MM-DD", "end_date": "YYYY-MM-DD", "reason": "..." }`
- `PATCH /leaves/:id/review` `{ "status": "approved" | "rejected", "rejection_reason": "..." }`

## Inventory

- `GET /inventory/items?page=1&limit=50&search=&warehouseType=&lowStock=true`
- `POST /inventory/items`
- `PATCH /inventory/items/:id`
- `GET /inventory/transactions?page=1&limit=50`
- `POST /inventory/transactions` `{ "item_id": "UUID", "type": "in" | "out", "quantity": 1 }`

Stock issue/receipt is atomic: stock is locked, validated, updated and logged in one database transaction.

## Finance

- `GET /finance/payroll?month=YYYY-MM&page=1&limit=25` (Finance/HR)
- `POST /finance/payroll/release-month` `{ "month": "YYYY-MM" }` (Finance/HR)
- `PATCH /finance/payroll/:id/status` `{ "status": "funds_released" | "paid" }`
- `GET /finance/expenses?status=pending&page=1&limit=25` (Finance/HR)
- `POST /finance/expenses` `{ "type": "...", "amount": 100, "date": "YYYY-MM-DD", "description": "..." }`
- `PATCH /finance/expenses/:id/status` `{ "status": "approved" | "rejected" }` (Finance/HR)
- `GET /finance/summary` (Finance/HR)
- `GET /finance/reports/summary` (Finance/HR)
- `GET /finance/reports/expense-breakdown` (Finance/HR)
