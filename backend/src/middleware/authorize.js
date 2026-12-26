const AppError = require('../utils/AppError');

const ROLE_ALIASES = Object.freeze({
  admin: ['admin', 'owner'],
  owner: ['owner'],
  hr: ['hr', 'hr manager', 'admin', 'owner'],
  finance: ['finance', 'accountant', 'chief accountant', 'cfo', 'admin', 'owner'],
  warehouse: ['warehouse', 'warehouse manager', 'inventory_manager', 'admin', 'owner'],
  manager: [
    'manager', 'hall manager', 'quality manager', 'warehouse manager',
    'maintenance manager', 'procurement manager', 'purchasing manager',
    'engineering manager', 'sales manager', 'planning manager',
    'admin', 'owner'
  ],
  maintenance: ['maintenance manager', 'technician', 'admin', 'owner'],
  procurement: ['procurement manager', 'procurement specialist', 'purchasing manager', 'admin', 'owner'],
  sales: ['sales manager', 'admin', 'owner'],
  quality: ['qc inspector', 'quality manager', 'admin', 'owner'],
  it: ['it support', 'it manager', 'admin', 'owner']
});

const MANAGER_ONLY_ROLES = Object.freeze([
  'manager', 'hall manager', 'quality manager', 'warehouse manager',
  'maintenance manager', 'procurement manager', 'purchasing manager',
  'engineering manager', 'sales manager', 'planning manager'
]);

/**
 * Normalizes a role string for case-insensitive comparison.
 * @param {string | null | undefined} role
 * @returns {string}
 */
function normalizeRole(role) {
  return String(role || '').trim().toLowerCase();
}

/**
 * Checks whether a user satisfies at least one required role or role alias.
 * @param {{ role?: string } | null | undefined} user
 * @param {...string} allowedRoles
 * @returns {boolean}
 */
function hasRole(user, ...allowedRoles) {
  const role = normalizeRole(user?.role);
  if (!role) return false;
  return allowedRoles.some((required) => {
    const normalized = normalizeRole(required);
    return role === normalized || (ROLE_ALIASES[normalized] || []).includes(role);
  });
}

function isOwner(user) {
  return normalizeRole(user?.role) === 'owner';
}

function isOwnerOrAdmin(user) {
  return hasRole(user, 'admin');
}

function isGlobalHr(user) {
  return hasRole(user, 'hr');
}

function isFinancePrivileged(user) {
  return hasRole(user, 'finance');
}

function isDepartmentManager(user) {
  return MANAGER_ONLY_ROLES.includes(normalizeRole(user?.role));
}

/**
 * Express middleware restricting access to users matching any allowed role/alias.
 * @param {...string} allowedRoles
 * @returns {import('express').RequestHandler}
 */
function authorize(...allowedRoles) {
  return function roleGuard(req, _res, next) {
    if (!req.user) return next(new AppError(401, 'Authentication is required.', 'AUTH_REQUIRED'));
    if (!hasRole(req.user, ...allowedRoles)) {
      return next(new AppError(403, 'You do not have permission to perform this action.', 'FORBIDDEN'));
    }
    next();
  };
}

authorize.ROLE_ALIASES = ROLE_ALIASES;
authorize.normalizeRole = normalizeRole;
authorize.hasRole = hasRole;
authorize.isOwner = isOwner;
authorize.isOwnerOrAdmin = isOwnerOrAdmin;
authorize.isGlobalHr = isGlobalHr;
authorize.isFinancePrivileged = isFinancePrivileged;
authorize.isDepartmentManager = isDepartmentManager;

module.exports = authorize;
