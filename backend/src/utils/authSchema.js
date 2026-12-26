const pool = require('../config/database');

const NEGATIVE_CACHE_TTL_MS = 60 * 1000;
let cachedHasTokenVersion = null;
let lastCheckedAt = 0;

/**
 * Checks whether `public.users.token_version` exists so auth code keeps working
 * cleanly both before and after the token-revocation migration is applied.
 * Positive results are cached for the process lifetime; negative results refresh
 * periodically so applying the migration activates revocation automatically.
 * @returns {Promise<boolean>}
 */
async function hasTokenVersionColumn() {
  if (cachedHasTokenVersion === true) return true;
  const now = Date.now();
  if (cachedHasTokenVersion === false && now - lastCheckedAt < NEGATIVE_CACHE_TTL_MS) {
    return false;
  }

  const result = await pool.query(
    `SELECT 1
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'users'
       AND column_name = 'token_version'
     LIMIT 1`
  );
  cachedHasTokenVersion = result.rowCount > 0;
  lastCheckedAt = now;
  return cachedHasTokenVersion;
}

/**
 * Clears the cached schema detection state (used by tests).
 */
function resetTokenVersionCache() {
  cachedHasTokenVersion = null;
  lastCheckedAt = 0;
}

module.exports = {
  hasTokenVersionColumn,
  resetTokenVersionCache
};
