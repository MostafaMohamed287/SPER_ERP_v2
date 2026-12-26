const express = require('express');
const pool = require('../../config/database');
const authenticate = require('../../middleware/authenticate');
const asyncHandler = require('../../utils/asyncHandler');

const router = express.Router();
router.use(authenticate);

function metric(label, value, note, icon, status = 'connected') {
  return { label, value: String(value), note, icon, status };
}

async function optionalScalar(sql, values = []) {
  try {
    const result = await pool.query(sql, values);
    return result.rows[0] || null;
  } catch (error) {
    // Some optional ERP modules may not have been migrated yet.
    if (['42P01', '42703'].includes(error.code)) return null;
    throw error;
  }
}

router.get('/overview', asyncHandler(async (req, res) => {
  const role = String(req.user.role || '').toLowerCase();
  const hrAccess = ['hr', 'hr manager', 'admin', 'owner', 'manager', 'hall manager', 'quality manager'].includes(role);
  const financeAccess = ['finance', 'accountant', 'chief accountant', 'cfo', 'hr', 'hr manager', 'admin', 'owner'].includes(role);
  const inventoryAccess = ['warehouse', 'warehouse manager', 'inventory_manager', 'hr', 'hr manager', 'admin', 'owner', 'manager', 'hall manager'].includes(role);
  const today = await pool.query('SELECT CURRENT_DATE::text AS today');
  const date = today.rows[0].today;

  const [employees, attendance, leaves, inventory, payroll, treasury, expenses, loans] = await Promise.all([
    hrAccess ? optionalScalar(`SELECT COUNT(*)::int AS total,
                                      COUNT(*) FILTER (WHERE status = 'active')::int AS active
                               FROM users`) : Promise.resolve(null),
    hrAccess
      ? optionalScalar(`SELECT COUNT(*) FILTER (WHERE status IN ('present','checked_in'))::int AS present,
                               COUNT(*)::int AS total FROM attendance WHERE date = $1`, [date])
      : optionalScalar(`SELECT COUNT(*) FILTER (WHERE status IN ('present','checked_in'))::int AS present,
                               COUNT(*)::int AS total FROM attendance WHERE date = $1 AND employee_id = $2`, [date, req.user.id]),
    hrAccess
      ? optionalScalar(`SELECT COUNT(*)::int AS total FROM leave_requests
                        WHERE status IN ('pending','pending_manager','pending_hr','pending_owner')`)
      : optionalScalar(`SELECT COUNT(*)::int AS total FROM leave_requests
                        WHERE employee_id = $1 AND status IN ('pending','pending_manager','pending_hr','pending_owner')`, [req.user.id]),
    inventoryAccess
      ? optionalScalar(`SELECT COUNT(*)::int AS total,
                               COUNT(*) FILTER (WHERE quantity <= min_quantity)::int AS low_stock
                        FROM inventory_items`)
      : Promise.resolve(null),
    financeAccess
      ? optionalScalar(`SELECT COALESCE(SUM(net_salary),0)::numeric AS total, COUNT(*)::int AS slips
                        FROM payroll WHERE month = TO_CHAR(CURRENT_DATE, 'YYYY-MM')`)
      : Promise.resolve(null),
    financeAccess
      ? optionalScalar(`SELECT COALESCE(SUM(balance),0)::numeric AS total, COUNT(*)::int AS accounts
                        FROM finance_safes WHERE is_active = TRUE`)
      : Promise.resolve(null),
    financeAccess
      ? optionalScalar(`SELECT COUNT(*)::int AS total FROM expenses WHERE status = 'pending'`)
      : optionalScalar(`SELECT COUNT(*)::int AS total FROM expenses WHERE employee_id = $1 AND status = 'pending'`, [req.user.id]),
    financeAccess
      ? optionalScalar(`SELECT COUNT(*)::int AS total FROM loans WHERE status = 'pending'`)
      : optionalScalar(`SELECT COUNT(*)::int AS total FROM loans WHERE employee_id = $1 AND status = 'pending'`, [req.user.id])
  ]);

  const pendingCount = (leaves?.total || 0) + (expenses?.total || 0) + (loans?.total || 0);
  const data = {
    totalEmployees: metric('Total Employees', employees?.total ?? 'Restricted', employees ? `${employees.active} active in system` : 'HR access required', 'users', employees ? 'connected' : 'not_connected'),
    attendanceToday: metric('Attendance Today', attendance?.present ?? 'N/A', `${attendance?.total ?? 0} logs recorded today`, 'clock', attendance ? 'connected' : 'not_connected'),
    pendingRequests: metric('Pending Requests', pendingCount, `${leaves?.total ?? 0} leaves, ${expenses?.total ?? 0} expenses, ${loans?.total ?? 0} loans`, 'clipboard-list', leaves || expenses || loans ? 'connected' : 'not_connected'),
    inventoryAlerts: metric('Inventory Items', inventory?.total ?? 'Restricted', inventory ? `${inventory.low_stock} low-stock alert(s)` : 'Inventory access required', 'package', inventory ? 'connected' : 'not_connected'),
    monthlyPayroll: metric('Monthly Payroll', payroll ? `EGP ${Number(payroll.total).toLocaleString('en-US')}` : 'Restricted', payroll ? `${payroll.slips} payroll slips this month` : 'Finance access required', 'wallet', payroll ? 'connected' : 'not_connected'),
    financialSummary: metric('Financial Treasury', treasury ? `EGP ${Number(treasury.total).toLocaleString('en-US')}` : 'Restricted', treasury ? `${treasury.accounts} active safe account(s)` : 'Finance access required', 'chart-no-axes-combined', treasury ? 'connected' : 'not_connected'),
    isBackendConnected: true,
    statusMessage: 'API and database connection active',
    lastUpdated: new Date().toISOString()
  };

  res.json({ success: true, data });
}));

module.exports = router;
