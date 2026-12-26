const express = require('express');
const { z } = require('zod');
const bcrypt = require('bcryptjs');
const pool = require('../../config/database');
const env = require('../../config/env');
const asyncHandler = require('../../utils/asyncHandler');
const AppError = require('../../utils/AppError');
const authenticate = require('../../middleware/authenticate');
const { loginLimiter, passwordChangeLimiter } = require('../../middleware/rateLimiters');
const { validateBody } = require('../../middleware/validate');
const { writeAudit } = require('../../utils/audit');
const { signAccessToken } = require('../../utils/jwt');
const { hasTokenVersionColumn } = require('../../utils/authSchema');
const { isPasswordByteLengthValid, verifyPasswordConstantTime } = require('../../utils/password');

const router = express.Router();
const loginSchema = z.object({
  username: z.string().trim().min(1).max(255),
  password: z.string().min(1).max(200)
});
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z
    .string()
    .min(10, 'New password must be at least 10 characters.')
    .max(72, 'New password must not exceed 72 characters.')
    .refine(isPasswordByteLengthValid, 'New password must not exceed 72 UTF-8 bytes.')
});

function publicUser(user) {
  return {
    id: user.id,
    employee_id: user.employee_id,
    full_name: user.full_name,
    email: user.email,
    username: user.username,
    role: user.role,
    department: user.department,
    position: user.position || null,
    shift: user.shift || null,
    status: user.status
  };
}

router.post('/login', loginLimiter, validateBody(loginSchema), asyncHandler(async (req, res) => {
  const login = req.body.username;
  const tokenVersionEnabled = await hasTokenVersionColumn();
  const tokenVersionSelect = tokenVersionEnabled ? ', token_version' : '';
  const result = await pool.query(
    `SELECT id, employee_id, full_name, email, username, role, department,
            position, shift, status, hashed_password${tokenVersionSelect}
     FROM users
     WHERE username = $1 OR LOWER(email) = LOWER($1)
     LIMIT 1`,
    [login]
  );

  const user = result.rows[0];
  // Always run bcrypt.compare to keep timing uniform and avoid user enumeration.
  const valid = await verifyPasswordConstantTime(req.body.password, user?.hashed_password);

  if (!user || !valid || user.status !== 'active') {
    await writeAudit({
      userId: user?.id || null,
      action: 'auth.login_failed',
      module: 'auth',
      entityId: user?.id || null,
      details: { reason: user && valid ? 'inactive_account' : 'invalid_credentials' },
      req
    });
    throw new AppError(401, 'Invalid username or password.', 'INVALID_CREDENTIALS');
  }

  await pool.query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);
  const extraClaims = tokenVersionEnabled ? { ver: Number(user.token_version || 0) } : {};
  const accessToken = signAccessToken(user.id, extraClaims);
  await writeAudit({
    userId: user.id,
    action: 'auth.login_succeeded',
    module: 'auth',
    entityId: user.id,
    details: { method: 'password' },
    req
  });

  res.json({ success: true, data: { accessToken, tokenType: 'Bearer', expiresIn: env.JWT_EXPIRES_IN, user: publicUser(user) } });
}));

router.get('/me', authenticate, (req, res) => {
  res.json({ success: true, data: { user: publicUser(req.user) } });
});

router.post('/change-password', authenticate, passwordChangeLimiter, validateBody(changePasswordSchema), asyncHandler(async (req, res) => {
  if (req.body.newPassword === req.body.currentPassword) {
    throw new AppError(400, 'New password must be different from the current password.', 'PASSWORD_REUSE');
  }

  const result = await pool.query('SELECT hashed_password FROM users WHERE id = $1', [req.user.id]);
  const currentHash = result.rows[0]?.hashed_password;
  if (!(await verifyPasswordConstantTime(req.body.currentPassword, currentHash))) {
    await writeAudit({
      userId: req.user.id,
      action: 'auth.password_change_failed',
      module: 'auth',
      entityId: req.user.id,
      details: { reason: 'current_password_invalid' },
      req
    });
    throw new AppError(400, 'Current password is incorrect.', 'CURRENT_PASSWORD_INVALID');
  }

  const newHash = await bcrypt.hash(req.body.newPassword, env.BCRYPT_ROUNDS);
  const tokenVersionEnabled = await hasTokenVersionColumn();
  const updated = tokenVersionEnabled
    ? await pool.query(
        `UPDATE users
         SET hashed_password = $1,
             token_version = COALESCE(token_version, 0) + 1,
             password_changed_at = NOW(),
             updated_at = NOW()
         WHERE id = $2`,
        [newHash, req.user.id]
      )
    : await pool.query(
        'UPDATE users SET hashed_password = $1, updated_at = NOW() WHERE id = $2',
        [newHash, req.user.id]
      );
  if (!updated.rowCount) {
    throw new AppError(401, 'This account is unavailable.', 'ACCOUNT_UNAVAILABLE');
  }

  await writeAudit({
    userId: req.user.id,
    action: 'auth.password_changed',
    module: 'auth',
    entityId: req.user.id,
    req
  });
  res.json({ success: true, data: { message: 'Password updated successfully.' } });
}));

module.exports = router;
