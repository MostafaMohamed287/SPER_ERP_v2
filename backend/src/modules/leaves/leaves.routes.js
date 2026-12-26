const express = require('express');
const { z } = require('zod');
const pool = require('../../config/database');
const authenticate = require('../../middleware/authenticate');
const authorize = require('../../middleware/authorize');
const asyncHandler = require('../../utils/asyncHandler');
const AppError = require('../../utils/AppError');
const { getPagination } = require('../../utils/pagination');
const { uuidParamSchema, optionalQueryParam, validateBody, validateParams, validateQuery } = require('../../middleware/validate');
const { writeAudit } = require('../../utils/audit');

const router = express.Router();
router.use(authenticate);

const MAX_LEAVE_DAYS = 365;

const createLeaveSchema = z.object({
  type: z.enum(['Annual', 'Sick', 'Emergency', 'Unpaid', 'Maternity/Paternity']),
  start_date: z.string().date(),
  end_date: z.string().date(),
  reason: z.string().trim().max(1000).optional().default('')
}).refine((value) => value.end_date >= value.start_date, {
  message: 'End date must be on or after start date.', path: ['end_date']
}).refine((value) => {
  const start = new Date(`${value.start_date}T00:00:00Z`);
  const end = new Date(`${value.end_date}T00:00:00Z`);
  const days = Math.floor((end - start) / 86400000) + 1;
  return days <= MAX_LEAVE_DAYS;
}, {
  message: `Leave duration must not exceed ${MAX_LEAVE_DAYS} days.`, path: ['end_date']
});

const listLeavesQuerySchema = z.object({
  page: optionalQueryParam(z.string()),
  limit: optionalQueryParam(z.string()),
  employeeId: optionalQueryParam(z.string().uuid('Invalid employeeId format.')),
  status: optionalQueryParam(z.enum(['pending', 'pending_manager', 'pending_hr', 'pending_owner', 'approved', 'rejected']))
});

const reviewSchema = z.object({
  status: z.enum(['approved', 'rejected', 'pending_manager', 'pending_hr']),
  rejection_reason: z.string().trim().max(1000).nullable().optional()
});

router.get('/', validateQuery(listLeavesQuerySchema), asyncHandler(async (req, res) => {
  const query = req.validatedQuery;
  const { page, limit, offset } = getPagination(query);
  const role = String(req.user.role).toLowerCase();
  const isGlobalHr = ['hr', 'hr manager', 'admin', 'owner'].includes(role);
  const isDepartmentManager = ['manager', 'hall manager', 'quality manager', 'warehouse manager', 'maintenance manager', 'procurement manager', 'purchasing manager', 'engineering manager', 'sales manager', 'planning manager'].includes(role);
  const elevated = isGlobalHr || isDepartmentManager;
  const values = [];
  const conditions = [];
  if (!elevated) {
    values.push(req.user.id);
    conditions.push(`employee_id = $${values.length}`);
  } else {
    if (!isGlobalHr) {
      values.push(req.user.department);
      conditions.push(`department = $${values.length}`);
    }
    if (query.employeeId) {
      values.push(query.employeeId);
      conditions.push(`employee_id = $${values.length}`);
    }
  }
  if (query.status) {
    values.push(query.status);
    conditions.push(`status = $${values.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const count = await pool.query(`SELECT COUNT(*)::int AS total FROM leave_requests ${where}`, values);
  values.push(limit, offset);
  const result = await pool.query(
    `SELECT id, employee_id, employee_name, department, type, start_date, end_date,
            days, reason, status, rejection_reason, approved_by, created_at, updated_at
     FROM leave_requests ${where} ORDER BY created_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );
  res.json({ success: true, data: result.rows, pagination: { page, limit, total: count.rows[0].total } });
}));

router.post('/', validateBody(createLeaveSchema), asyncHandler(async (req, res) => {
  const start = new Date(`${req.body.start_date}T00:00:00Z`);
  const end = new Date(`${req.body.end_date}T00:00:00Z`);
  const days = Math.floor((end - start) / 86400000) + 1;
  const result = await pool.query(
    `INSERT INTO leave_requests
      (employee_id, employee_name, department, type, start_date, end_date, days, reason, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending_manager') RETURNING *`,
    [req.user.id, req.user.full_name, req.user.department, req.body.type,
      req.body.start_date, req.body.end_date, days, req.body.reason]
  );
  await writeAudit({ userId: req.user.id, action: 'leave.created', module: 'hr', entityId: result.rows[0].id, details: { days, type: req.body.type }, req });
  res.status(201).json({ success: true, data: result.rows[0] });
}));

router.patch('/:id/review', authorize('hr', 'manager'), validateParams(uuidParamSchema), validateBody(reviewSchema), asyncHandler(async (req, res) => {
  if (req.body.status === 'rejected' && !req.body.rejection_reason?.trim()) {
    throw new AppError(400, 'A rejection reason is required.', 'REJECTION_REASON_REQUIRED');
  }
  const role = String(req.user.role).toLowerCase();
  const isGlobalHr = ['hr', 'hr manager', 'admin', 'owner'].includes(role);
  const values = [req.body.status, req.body.status === 'rejected' ? req.body.rejection_reason : null,
    req.user.full_name, req.params.id];
  const departmentCondition = isGlobalHr ? '' : ' AND department = $5';
  if (!isGlobalHr) values.push(req.user.department);
  const result = await pool.query(
    `UPDATE leave_requests
     SET status = $1, rejection_reason = $2, approved_by = $3, updated_at = NOW()
     WHERE id = $4 AND status IN ('pending','pending_manager','pending_hr')${departmentCondition}
     RETURNING *`,
    values
  );
  if (!result.rowCount) throw new AppError(404, 'Pending leave request not found.', 'LEAVE_NOT_FOUND');
  await writeAudit({ userId: req.user.id, action: `leave.${req.body.status}`, module: 'hr', entityId: req.params.id, details: { status: req.body.status }, req });
  res.json({ success: true, data: result.rows[0] });
}));

module.exports = router;
