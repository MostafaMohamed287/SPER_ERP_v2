const express = require('express');
const { z } = require('zod');
const pool = require('../../config/database');
const { withTransaction } = require('../../database/transaction');
const authenticate = require('../../middleware/authenticate');
const authorize = require('../../middleware/authorize');
const asyncHandler = require('../../utils/asyncHandler');
const AppError = require('../../utils/AppError');
const { getPagination } = require('../../utils/pagination');
const { optionalQueryParam, validateBody, validateQuery } = require('../../middleware/validate');
const { writeAudit } = require('../../utils/audit');

const router = express.Router();
router.use(authenticate);

const locationSchema = z.object({
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  note: z.string().max(250).optional()
});

const listAttendanceQuerySchema = z.object({
  page: optionalQueryParam(z.string()),
  limit: optionalQueryParam(z.string()),
  employeeId: optionalQueryParam(z.string().uuid('Invalid employeeId format.')),
  date: optionalQueryParam(z.string().date()),
  from: optionalQueryParam(z.string().date()),
  to: optionalQueryParam(z.string().date())
}).refine(
  (value) => !value.from || !value.to || value.to >= value.from,
  { message: '"to" date must be on or after "from" date.', path: ['to'] }
);

function getLocationLabel(body) {
  if (Number.isFinite(body.latitude) && Number.isFinite(body.longitude)) {
    return `${body.latitude}, ${body.longitude}${body.note ? ` (${body.note})` : ''}`;
  }
  return body.note || null;
}

router.get('/', validateQuery(listAttendanceQuerySchema), asyncHandler(async (req, res) => {
  const query = req.validatedQuery;
  const { page, limit, offset } = getPagination(query, { defaultLimit: 50, maxLimit: 200 });
  const values = [];
  const conditions = [];
  const role = String(req.user.role).toLowerCase();
  const isGlobalHr = ['hr', 'hr manager', 'admin', 'owner'].includes(role);
  const isDepartmentManager = ['manager', 'hall manager', 'quality manager', 'warehouse manager', 'maintenance manager', 'procurement manager', 'purchasing manager', 'engineering manager', 'sales manager', 'planning manager'].includes(role);
  const isPrivileged = isGlobalHr || isDepartmentManager;

  if (!isPrivileged) {
    values.push(req.user.id);
    conditions.push(`employee_id = $${values.length}`);
  } else {
    if (isDepartmentManager && !isGlobalHr) {
      values.push(req.user.department);
      conditions.push(`department = $${values.length}`);
    }
    if (query.employeeId) {
      values.push(query.employeeId);
      conditions.push(`employee_id = $${values.length}`);
    }
  }
  if (query.date) {
    values.push(query.date);
    conditions.push(`date = $${values.length}::date`);
  }
  if (query.from) {
    values.push(query.from);
    conditions.push(`date >= $${values.length}::date`);
  }
  if (query.to) {
    values.push(query.to);
    conditions.push(`date <= $${values.length}::date`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const count = await pool.query(`SELECT COUNT(*)::int AS total FROM attendance ${where}`, values);
  values.push(limit, offset);
  const result = await pool.query(
    `SELECT id, employee_id, employee_name, department, date, check_in, check_out,
            shift, delay_minutes, working_hours, status, check_in_location,
            check_out_location, created_at
     FROM attendance ${where}
     ORDER BY date DESC, check_in DESC NULLS LAST
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );
  res.json({ success: true, data: result.rows, pagination: { page, limit, total: count.rows[0].total } });
}));

router.post('/check-in', validateBody(locationSchema), asyncHandler(async (req, res) => {
  const created = await withTransaction(async (client) => {
    await client.query(
      `SELECT pg_advisory_xact_lock(hashtextextended($1 || ':' || CURRENT_DATE::text, 0))`,
      [req.user.id]
    );
    const existing = await client.query(
      `SELECT id, check_in, check_out FROM attendance
       WHERE employee_id = $1 AND date = CURRENT_DATE
       FOR UPDATE`,
      [req.user.id]
    );
    if (existing.rows[0]?.check_in) {
      throw new AppError(409, 'You have already checked in today.', 'ALREADY_CHECKED_IN');
    }

    let row;
    if (existing.rows[0]) {
      const result = await client.query(
        `UPDATE attendance SET check_in = NOW(), status = 'checked_in',
             check_in_location = $1
         WHERE id = $2
         RETURNING *`,
        [getLocationLabel(req.body), existing.rows[0].id]
      );
      row = result.rows[0];
    } else {
      const result = await client.query(
        `INSERT INTO attendance
           (employee_id, employee_name, department, date, check_in, shift, status, check_in_location)
         VALUES ($1,$2,$3,CURRENT_DATE,NOW(),$4,'checked_in',$5)
         RETURNING *`,
        [req.user.id, req.user.full_name, req.user.department, req.user.shift || null, getLocationLabel(req.body)]
      );
      row = result.rows[0];
    }
    return row;
  });

  await writeAudit({ userId: req.user.id, action: 'attendance.checked_in', module: 'attendance', entityId: created.id, req });
  res.status(201).json({ success: true, data: created });
}));

router.post('/check-out', validateBody(locationSchema), asyncHandler(async (req, res) => {
  const result = await pool.query(
    `WITH target AS (
       SELECT id FROM attendance
       WHERE employee_id = $2 AND date = CURRENT_DATE
         AND check_in IS NOT NULL AND check_out IS NULL
       ORDER BY check_in DESC
       LIMIT 1
       FOR UPDATE
     )
     UPDATE attendance AS a
     SET check_out = NOW(), status = 'present',
         working_hours = ROUND((EXTRACT(EPOCH FROM (NOW() - a.check_in)) / 3600.0)::numeric, 2),
         check_out_location = $1
     FROM target
     WHERE a.id = target.id
     RETURNING a.*`,
    [getLocationLabel(req.body), req.user.id]
  );
  if (!result.rowCount) throw new AppError(409, 'No open attendance session was found for today.', 'NO_OPEN_ATTENDANCE');
  await writeAudit({ userId: req.user.id, action: 'attendance.checked_out', module: 'attendance', entityId: result.rows[0].id, req });
  res.json({ success: true, data: result.rows[0] });
}));

router.get('/summary', authorize('hr', 'manager'), asyncHandler(async (req, res) => {
  const role = String(req.user.role).toLowerCase();
  const isGlobalHr = ['hr', 'hr manager', 'admin', 'owner'].includes(role);
  const result = await pool.query(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE status = 'present')::int AS present,
            COUNT(*) FILTER (WHERE status = 'checked_in')::int AS checked_in,
            COUNT(*) FILTER (WHERE status = 'absent')::int AS absent,
            COUNT(*) FILTER (WHERE COALESCE(delay_minutes,0) > 0)::int AS delayed,
            COALESCE(SUM(delay_minutes),0)::int AS delay_minutes
     FROM attendance WHERE date = CURRENT_DATE AND ($1::boolean OR department = $2)`,
    [isGlobalHr, req.user.department]
  );
  res.json({ success: true, data: result.rows[0] });
}));

module.exports = router;
