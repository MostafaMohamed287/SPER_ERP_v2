const pool = require('../config/database');
const AppError = require('../utils/AppError');
const { UUID_REGEX, verifyAccessToken } = require('../utils/jwt');

/**
 * Verifies the Bearer JWT and loads the active user record from PostgreSQL.
 * @param {import('express').Request} req
 * @param {import('express').Response} _res
 * @param {import('express').NextFunction} next
 */
async function authenticate(req, _res, next) {
  try {
    const header = (req.get('authorization') || '').trim();
    const parts = header.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1]) {
      throw new AppError(401, 'Authentication is required.', 'AUTH_REQUIRED');
    }

    let payload;
    try {
      payload = verifyAccessToken(parts[1]);
    } catch {
      throw new AppError(401, 'Session is invalid or has expired. Please sign in again.', 'INVALID_TOKEN');
    }

    if (typeof payload !== 'object' || typeof payload.sub !== 'string' || !UUID_REGEX.test(payload.sub)) {
      throw new AppError(401, 'Session is invalid or has expired. Please sign in again.', 'INVALID_TOKEN');
    }

    const result = await pool.query(
      `SELECT id, employee_id, full_name, email, username, role, department, position, shift, status
       FROM users
       WHERE id = $1
       LIMIT 1`,
      [payload.sub]
    );

    const user = result.rows[0];
    if (!user || user.status !== 'active') {
      throw new AppError(401, 'This account is unavailable.', 'ACCOUNT_UNAVAILABLE');
    }

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = authenticate;
