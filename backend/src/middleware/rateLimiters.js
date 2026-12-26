const rateLimit = require('express-rate-limit');
const env = require('../config/env');

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

/**
 * Builds an Express rate limiter using the API's standard JSON error envelope.
 * Note: uses the default in-memory store (single-instance deployments).
 * @param {{
 *   windowMs?: number,
 *   limit: number,
 *   code: string,
 *   message: string,
 *   skipSuccessfulRequests?: boolean,
 *   keyGenerator?: (req: import('express').Request) => string
 * }} options
 * @returns {import('express').RequestHandler}
 */
function createRateLimiter({
  windowMs = FIFTEEN_MINUTES_MS,
  limit,
  code,
  message,
  skipSuccessfulRequests = false,
  keyGenerator
}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests,
    ...(keyGenerator ? { keyGenerator } : {}),
    message: { success: false, error: { code, message } }
  });
}

function userOrIpKey(req) {
  return req.user?.id ? `user:${req.user.id}` : `ip:${req.ip || 'unknown'}`;
}

const apiLimiter = createRateLimiter({
  limit: env.API_RATE_LIMIT_MAX,
  code: 'API_RATE_LIMIT',
  message: 'Too many requests. Please slow down and try again later.'
});

const loginLimiter = createRateLimiter({
  limit: env.LOGIN_RATE_LIMIT_MAX,
  code: 'LOGIN_RATE_LIMIT',
  message: 'Too many login attempts. Try again later.',
  skipSuccessfulRequests: true
});

const passwordChangeLimiter = createRateLimiter({
  limit: env.PASSWORD_CHANGE_RATE_LIMIT_MAX,
  code: 'PASSWORD_CHANGE_RATE_LIMIT',
  message: 'Too many password change attempts. Try again later.',
  keyGenerator: userOrIpKey
});

module.exports = {
  FIFTEEN_MINUTES_MS,
  createRateLimiter,
  userOrIpKey,
  apiLimiter,
  loginLimiter,
  passwordChangeLimiter
};
