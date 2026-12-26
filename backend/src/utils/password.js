const bcrypt = require('bcryptjs');
const env = require('../config/env');

const MAX_PASSWORD_BYTES = 72;
let dummyHashPromise = null;

/**
 * Bcrypt silently truncates UTF-8 input past 72 bytes.
 * @param {string} password
 * @returns {boolean}
 */
function isPasswordByteLengthValid(password) {
  return Buffer.byteLength(String(password), 'utf8') <= MAX_PASSWORD_BYTES;
}

function getDummyHash() {
  if (!dummyHashPromise) {
    // Generated once lazily at the configured cost so unknown-user timing matches real users.
    dummyHashPromise = bcrypt.hash('invalid-user-timing-guard', env.BCRYPT_ROUNDS);
  }
  return dummyHashPromise;
}

/**
 * Compares a password against a stored hash without leaking account existence via timing.
 * @param {string} candidate
 * @param {string | null | undefined} storedHash
 * @returns {Promise<boolean>}
 */
async function verifyPasswordConstantTime(candidate, storedHash) {
  const hashToCompare = storedHash || (await getDummyHash());
  const matches = await bcrypt.compare(candidate, hashToCompare);
  return Boolean(storedHash) && matches;
}

module.exports = {
  MAX_PASSWORD_BYTES,
  isPasswordByteLengthValid,
  verifyPasswordConstantTime
};
