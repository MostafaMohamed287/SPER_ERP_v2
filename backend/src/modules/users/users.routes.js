const express = require('express');
const { z } = require('zod');
const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const pool = require('../../config/database');
const env = require('../../config/env');
const authenticate = require('../../middleware/authenticate');
const authorize = require('../../middleware/authorize');
const asyncHandler = require('../../utils/asyncHandler');
const AppError = require('../../utils/AppError');
const { getPagination } = require('../../utils/pagination');
const { escapeLikePattern } = require('../../utils/sql');
const { isPasswordByteLengthValid } = require('../../utils/password');
const { uuidParamSchema, optionalQueryParam, validateBody, validateParams, validateQuery } = require('../../middleware/validate');
const { writeAudit } = require('../../utils/audit');

const router = express.Router();
router.use(authenticate);
router.use(authorize('hr', 'manager'));

const createUserSchema = z.object({
  employee_id: z.string().trim().min(1).max(100),
  full_name: z.string().trim().min(2).max(200),
  email: z.string().trim().email().max(255),
  username: z.string().trim().min(3).max(100).optional(),
  department: z.string().trim().min(1).max(100),
  role: z.enum(['employee', 'hr']).default('employee'),
  position: z.string().trim().max(150).nullable().optional(),
  phone: z.string().trim().max(50).nullable().optional(),
  hire_date: z.string().date().nullable().optional(),
  base_salary: z.coerce.number().min(0).max(99999999.99).default(0),
  shift: z.enum(['morning', 'evening', 'night']).default('morning'),
  initialPassword: z
    .string()
    .min(10, 'Initial password must be at least 10 characters.')
    .max(72, 'Initial password must not exceed 72 characters.')
    .refine(isPasswordByteLengthValid, 'Initial password must not exceed 72 UTF-8 bytes.')
    .optional()
});

const updateUserSchema = z.object({
  full_name: z.string().trim().min(2).max(200).optional(),
  email: z.string().trim().email().max(255).optional(),
  department: z.string().trim().min(1).max(100).optional(),
  role: z.enum(['employee', 'hr']).optional(),
  position: z.string().trim().max(150).nullable().optional(),
  phone: z.string().trim().max(50).nullable().optional(),
  hire_date: z.string().date().nullable().optional(),
  base_salary: z.coerce.number().min(0).max(99999999.99).optional(),
  shift: z.enum(['morning', 'evening', 'night']).optional(),
  status: z.enum(['active', 'inactive', 'suspended']).optional()
}).refine((value) => Object.keys(value).length > 0, 'At least one field is required.');

const listUsersQuerySchema = z.object({
  page: optionalQueryParam(z.string()),
  limit: optionalQueryParam(z.string()),
  search: optionalQueryParam(z.string().trim().max(200)),
  department: optionalQueryParam(z.string().trim().max(100)),
  status: optionalQueryParam(z.enum(['active', 'inactive', 'suspended']))
});

const SAFE_COLUMNS = `id, employee_id, full_name, email, username, role, department,
  position, phone, hire_date, base_salary, shift, insurance_start, insurance_active,
  status, annual_leave_balance, avatar_color, created_at, updated_at`;
const GLOBAL_HR_ROLES = new Set(['hr', 'hr manager', 'owner']);

function isGlobalHr(user) {
  return GLOBAL_HR_ROLES.has(String(user.role || '').toLowerCase());
}

router.get('/', validateQuery(listUsersQuerySchema), asyncHandler(async (req, res) => {
  const query = req.validatedQuery;
  const { page, limit, offset } = getPagination(query);
  const values = [];
  const conditions = [];
  if (!isGlobalHr(req.user)) {
    values.push(req.user.department);
    conditions.push(`department = $${values.length}`);
  }
  if (query.search) {
    values.push(`%${escapeLikePattern(query.search)}%`);
    conditions.push(`(full_name ILIKE $${values.length} ESCAPE '\\' OR employee_id ILIKE $${values.length} ESCAPE '\\' OR email ILIKE $${values.length} ESCAPE '\\')`);
  }
  if (query.department) {
    values.push(query.department);
    conditions.push(`department = $${values.length}`);
  }
  if (query.status) {
    values.push(query.status);
    conditions.push(`status = $${values.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const countResult = await pool.query(`SELECT COUNT(*)::int AS total FROM users ${where}`, values);
  values.push(limit, offset);
  const result = await pool.query(
    `SELECT ${SAFE_COLUMNS} FROM users ${where}
     ORDER BY full_name ASC LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );
  res.json({ success: true, data: result.rows, pagination: { page, limit, total: countResult.rows[0].total } });
}));

router.get('/:id', validateParams(uuidParamSchema), asyncHandler(async (req, res) => {
  const result = isGlobalHr(req.user)
    ? await pool.query(`SELECT ${SAFE_COLUMNS} FROM users WHERE id = $1 LIMIT 1`, [req.params.id])
    : await pool.query(`SELECT ${SAFE_COLUMNS} FROM users WHERE id = $1 AND department = $2 LIMIT 1`, [req.params.id, req.user.department]);
  if (!result.rowCount) throw new AppError(404, 'Employee not found.', 'EMPLOYEE_NOT_FOUND');
  res.json({ success: true, data: result.rows[0] });
}));

router.post('/', authorize('hr'), validateBody(createUserSchema), asyncHandler(async (req, res) => {
  const payload = req.body;
  const username = payload.username || payload.employee_id;
  const temporaryPassword = payload.initialPassword || crypto.randomBytes(12).toString('base64url');
  const hashedPassword = await bcrypt.hash(temporaryPassword, env.BCRYPT_ROUNDS);

  const result = await pool.query(
    `INSERT INTO users
      (employee_id, full_name, email, username, role, department, position, phone,
       hire_date, base_salary, shift, status, hashed_password, password_hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'active',$12,NULL)
     RETURNING ${SAFE_COLUMNS}`,
    [payload.employee_id, payload.full_name, payload.email, username, payload.role,
      payload.department, payload.position || null, payload.phone || null,
      payload.hire_date || null, payload.base_salary, payload.shift, hashedPassword]
  );

  await writeAudit({ userId: req.user.id, action: 'employee.created', module: 'hr', entityId: result.rows[0].id, details: { employee_id: payload.employee_id }, req });
  res.status(201).json({
    success: true,
    data: {
      ...result.rows[0],
      ...(payload.initialPassword ? {} : { temporaryPassword })
    }
  });
}));

router.patch('/:id', authorize('hr'), validateParams(uuidParamSchema), validateBody(updateUserSchema), asyncHandler(async (req, res) => {
  const allowedFields = ['full_name', 'email', 'department', 'role', 'position', 'phone', 'hire_date', 'base_salary', 'shift', 'status'];
  const values = [];
  const sets = [];
  for (const field of allowedFields) {
    if (Object.hasOwn(req.body, field)) {
      values.push(req.body[field]);
      sets.push(`${field} = $${values.length}`);
    }
  }
  values.push(new Date().toISOString());
  sets.push(`updated_at = $${values.length}`);
  values.push(req.params.id);

  const result = await pool.query(
    `UPDATE users SET ${sets.join(', ')} WHERE id = $${values.length}
     RETURNING ${SAFE_COLUMNS}`,
    values
  );
  if (!result.rowCount) throw new AppError(404, 'Employee not found.', 'EMPLOYEE_NOT_FOUND');
  await writeAudit({ userId: req.user.id, action: 'employee.updated', module: 'hr', entityId: req.params.id, details: { fields: Object.keys(req.body) }, req });
  res.json({ success: true, data: result.rows[0] });
}));

router.delete('/:id', authorize('hr'), validateParams(uuidParamSchema), asyncHandler(async (req, res) => {
  if (req.params.id === req.user.id) throw new AppError(400, 'You cannot deactivate your own account.', 'SELF_DEACTIVATION');
  const result = await pool.query(
    `UPDATE users SET status = 'inactive', updated_at = NOW()
     WHERE id = $1 AND status <> 'inactive' RETURNING id, employee_id, full_name, status`,
    [req.params.id]
  );
  if (!result.rowCount) throw new AppError(404, 'Active employee not found.', 'EMPLOYEE_NOT_FOUND');
  await writeAudit({ userId: req.user.id, action: 'employee.deactivated', module: 'hr', entityId: req.params.id, req });
  res.json({ success: true, data: result.rows[0] });
}));

module.exports = router;
