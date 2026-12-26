const pool = require('../config/database');
const AppError = require('../utils/AppError');
const { UUID_REGEX, verifyAccessToken } = require('../utils/jwt');
const { hasTokenVersionColumn } = require('../utils/authSchema');

/**
 * Verifies the Bearer JWT and loads the active user record from PostgreSQL.
 * Enforces `token_version` revocation automatically once that column exists.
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

    if (payload.ver !== undefined && !Number.isInteger(payload.ver)) {
      throw new AppError(401, 'Session is invalid or has expired. Please sign in again.', 'INVALID_TOKEN');
    }

    const tokenVersionEnabled = await hasTokenVersionColumn();
    const columns = tokenVersionEnabled
      ? 'id, employee_id, full_name, email, username, role, department, position, shift, status, token_version'
      : 'id, employee_id, full_name, email, username, role, department, position, shift, status';

    const result = await pool.query(
      `SELECT ${columns}
       FROM users
       WHERE id = $1
       LIMIT 1`,
      [payload.sub]
    );

    const user = result.rows[0];
    if (!user || user.status !== 'active') {
      throw new AppError(401, 'This account is unavailable.', 'ACCOUNT_UNAVAILABLE');
    }

    if (tokenVersionEnabled) {
      // Tokens minted before the column existed omit `ver` and map to the default version 0.
      const claimVersion = payload.ver === undefined ? 0 : payload.ver;
      if (claimVersion !== Number(user.token_version || 0)) {
        throw new AppError(401, 'Session has been revoked. Please sign in again.', 'TOKEN_REVOKED');
      }
    }

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = authenticate;
