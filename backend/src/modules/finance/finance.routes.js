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

const expenseSchema = z.object({
  type: z.string().trim().min(1).max(100),
  amount: z.coerce.number().positive().max(99999999.99),
  date: z.string().date(),
  description: z.string().trim().max(1000).optional().default('')
});
const statusSchema = z.object({ status: z.enum(['approved', 'rejected', 'paid', 'funds_released']) });
const listPayrollQuerySchema = z.object({
  page: optionalQueryParam(z.string()),
  limit: optionalQueryParam(z.string()),
  month: optionalQueryParam(z.string().regex(/^\d{4}-\d{2}$/, 'Month must use YYYY-MM format.'))
});
const listExpensesQuerySchema = z.object({
  page: optionalQueryParam(z.string()),
  limit: optionalQueryParam(z.string()),
  status: optionalQueryParam(z.enum(['pending', 'approved', 'rejected']))
});

router.get('/payroll', authorize('finance', 'hr'), validateQuery(listPayrollQuerySchema), asyncHandler(async (req, res) => {
  const query = req.validatedQuery;
  const { page, limit, offset } = getPagination(query);
  const values = [];
  let where = '';
  if (query.month) {
    values.push(query.month);
    where = `WHERE month = $${values.length}`;
  }
  const count = await pool.query(`SELECT COUNT(*)::int AS total FROM payroll ${where}`, values);
  values.push(limit, offset);
  const result = await pool.query(
    `SELECT id, employee_id, employee_name, department, month, base_salary, overtime_pay,
            bonuses, performance_bonus, penalties, late_deductions, absence_deductions,
            net_salary, status, paid_date, created_at
     FROM payroll ${where} ORDER BY month DESC, employee_name ASC
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );
  res.json({ success: true, data: result.rows, pagination: { page, limit, total: count.rows[0].total } });
}));

router.patch('/payroll/:id/status', authorize('finance', 'hr'), validateParams(uuidParamSchema), validateBody(statusSchema), asyncHandler(async (req, res) => {
  if (!['paid', 'funds_released'].includes(req.body.status)) {
    throw new AppError(400, 'Payroll status can only be changed to funds_released or paid.', 'INVALID_PAYROLL_STATUS');
  }
  const result = await pool.query(
    `UPDATE payroll SET status = $1,
       paid_date = CASE WHEN $1 = 'paid' THEN CURRENT_DATE ELSE paid_date END
     WHERE id = $2 RETURNING id, employee_id, employee_name, month, net_salary, status, paid_date`,
    [req.body.status, req.params.id]
  );
  if (!result.rowCount) throw new AppError(404, 'Payroll record not found.', 'PAYROLL_NOT_FOUND');
  await writeAudit({ userId: req.user.id, action: `finance.payroll_${req.body.status}`, module: 'finance', entityId: req.params.id, req });
  res.json({ success: true, data: result.rows[0] });
}));

router.post('/payroll/release-month', authorize('finance', 'hr'), validateBody(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) })), asyncHandler(async (req, res) => {
  const result = await pool.query(
    `UPDATE payroll SET status = 'funds_released'
     WHERE month = $1 AND status = 'processing'
     RETURNING id`,
    [req.body.month]
  );
  await writeAudit({ userId: req.user.id, action: 'finance.payroll_month_released', module: 'finance', details: { month: req.body.month, count: result.rowCount }, req });
  res.json({ success: true, data: { count: result.rowCount } });
}));

router.get('/expenses', authorize('finance', 'hr'), validateQuery(listExpensesQuerySchema), asyncHandler(async (req, res) => {
  const query = req.validatedQuery;
  const { page, limit, offset } = getPagination(query);
  const values = [];
  const conditions = [];
  if (query.status) {
    values.push(query.status);
    conditions.push(`status = $${values.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const count = await pool.query(`SELECT COUNT(*)::int AS total FROM expenses ${where}`, values);
  values.push(limit, offset);
  const result = await pool.query(
    `SELECT id, employee_id, employee_name, type, amount, date, description, status, created_at, updated_at
     FROM expenses ${where} ORDER BY date DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );
  res.json({ success: true, data: result.rows, pagination: { page, limit, total: count.rows[0].total } });
}));

router.post('/expenses', validateBody(expenseSchema), asyncHandler(async (req, res) => {
  const result = await pool.query(
    `INSERT INTO expenses (employee_id, employee_name, type, amount, date, description, status)
     VALUES ($1,$2,$3,$4,$5,$6,'pending') RETURNING *`,
    [req.user.id, req.user.full_name, req.body.type, req.body.amount, req.body.date, req.body.description]
  );
  await writeAudit({ userId: req.user.id, action: 'finance.expense_submitted', module: 'finance', entityId: result.rows[0].id, req });
  res.status(201).json({ success: true, data: result.rows[0] });
}));

router.patch('/expenses/:id/status', authorize('finance', 'hr'), validateParams(uuidParamSchema), validateBody(z.object({ status: z.enum(['approved', 'rejected']) })), asyncHandler(async (req, res) => {
  const result = await pool.query(
    `UPDATE expenses SET status = $1, updated_at = NOW()
     WHERE id = $2 AND status = 'pending' RETURNING *`,
    [req.body.status, req.params.id]
  );
  if (!result.rowCount) throw new AppError(404, 'Pending expense not found.', 'EXPENSE_NOT_FOUND');
  await writeAudit({ userId: req.user.id, action: `finance.expense_${req.body.status}`, module: 'finance', entityId: req.params.id, req });
  res.json({ success: true, data: result.rows[0] });
}));

router.get('/summary', authorize('finance', 'hr'), asyncHandler(async (_req, res) => {
  const [payroll, expenses, safes, banks] = await Promise.all([
    pool.query(`SELECT COALESCE(SUM(net_salary),0)::numeric AS total FROM payroll WHERE month = TO_CHAR(CURRENT_DATE, 'YYYY-MM')`),
    pool.query(`SELECT COALESCE(SUM(amount),0)::numeric AS pending_total, COUNT(*)::int AS pending_count FROM expenses WHERE status = 'pending'`),
    pool.query(`SELECT COALESCE(SUM(balance),0)::numeric AS balance FROM finance_safes WHERE is_active = TRUE`),
    pool.query(`SELECT COALESCE(SUM(balance),0)::numeric AS balance FROM finance_bank_accounts WHERE is_active = TRUE`)
  ]);
  res.json({ success: true, data: {
    monthlyPayroll: Number(payroll.rows[0].total),
    pendingExpenses: Number(expenses.rows[0].pending_total),
    pendingExpensesCount: expenses.rows[0].pending_count,
    safesBalance: Number(safes.rows[0].balance),
    bankBalance: Number(banks.rows[0].balance),
    totalLiquidity: Number(safes.rows[0].balance) + Number(banks.rows[0].balance)
  } });
}));


router.get('/reports/summary', authorize('finance', 'hr'), asyncHandler(async (_req, res) => {
  const optional = async (sql) => {
    try {
      const result = await pool.query(sql);
      return result.rows[0] || null;
    } catch (error) {
      if (['42P01', '42703'].includes(error.code)) return null;
      throw error;
    }
  };
  const [expenses, payroll, revenue, safes, banks] = await Promise.all([
    optional(`SELECT COALESCE(SUM(amount),0)::numeric AS total, COUNT(*)::int AS count
              FROM expenses WHERE status = 'approved'`),
    optional(`SELECT COALESCE(SUM(net_salary),0)::numeric AS total, COUNT(*)::int AS count
              FROM payroll`),
    optional(`SELECT COALESCE(SUM(total),0)::numeric AS total, COUNT(*)::int AS count
              FROM finance_invoices WHERE invoice_type = 'sales'`),
    optional(`SELECT COALESCE(SUM(balance),0)::numeric AS total, COUNT(*)::int AS count
              FROM finance_safes WHERE is_active = TRUE`),
    optional(`SELECT COALESCE(SUM(balance),0)::numeric AS total, COUNT(*)::int AS count
              FROM finance_bank_accounts WHERE is_active = TRUE`)
  ]);
  const totalExpenses = Number(expenses?.total || 0);
  const totalPayroll = Number(payroll?.total || 0);
  const totalRevenue = Number(revenue?.total || 0);
  const safesBalance = Number(safes?.total || 0);
  const banksBalance = Number(banks?.total || 0);
  const treasuryAvailable = Boolean(safes || banks);
  const statusFor = (row) => !row ? 'not_connected' : Number(row.count || 0) > 0 ? 'connected' : 'empty';
  res.json({ success: true, data: {
    isConfigured: true,
    totalRevenue,
    totalExpenses,
    totalPayroll,
    netOperatingResult: totalRevenue - totalExpenses - totalPayroll,
    safesBalance,
    banksBalance,
    totalLiquidity: safesBalance + banksBalance,
    revenueStatus: statusFor(revenue),
    expensesStatus: statusFor(expenses),
    payrollStatus: statusFor(payroll),
    treasuryStatus: treasuryAvailable ? ((safesBalance + banksBalance) > 0 ? 'connected' : 'empty') : 'not_connected',
    notes: [
      ...(!revenue ? ['Sales invoice table is not available; revenue is shown as zero.'] : []),
      ...(!safes && !banks ? ['Treasury and bank account tables are not available.'] : [])
    ]
  } });
}));

router.get('/reports/expense-breakdown', authorize('finance', 'hr'), asyncHandler(async (_req, res) => {
  const result = await pool.query(
    `SELECT COALESCE(NULLIF(BTRIM(type), ''), 'Other') AS category,
            COALESCE(SUM(amount),0)::numeric AS total_amount,
            COUNT(*)::int AS count
     FROM expenses WHERE status = 'approved'
     GROUP BY COALESCE(NULLIF(BTRIM(type), ''), 'Other')
     ORDER BY total_amount DESC`
  );
  res.json({ success: true, data: result.rows.map((row) => ({
    category: row.category,
    totalAmount: Number(row.total_amount),
    count: row.count
  })) });
}));

module.exports = router;
