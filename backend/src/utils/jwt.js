const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

const JWT_ALGORITHM = 'HS256';
const JWT_ISSUER = 'sper-erp-api';
const JWT_AUDIENCE = 'sper-erp-client';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Signs a short-lived HS256 access token pinned to this API's issuer and audience.
 * @param {string} userId
 * @param {Record<string, unknown>} [extraClaims]
 * @returns {string}
 */
function signAccessToken(userId, extraClaims = {}) {
  return jwt.sign(
    { ...extraClaims, sub: userId },
    env.JWT_SECRET,
    {
      algorithm: JWT_ALGORITHM,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      expiresIn: env.JWT_EXPIRES_IN,
      jwtid: crypto.randomUUID()
    }
  );
}

/**
 * Verifies an access token against the pinned algorithm, issuer, and audience.
 * @param {string} token
 * @returns {jwt.JwtPayload | string}
 */
function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_SECRET, {
    algorithms: [JWT_ALGORITHM],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE
  });
}

module.exports = {
  JWT_ALGORITHM,
  JWT_ISSUER,
  JWT_AUDIENCE,
  UUID_REGEX,
  signAccessToken,
  verifyAccessToken
};
