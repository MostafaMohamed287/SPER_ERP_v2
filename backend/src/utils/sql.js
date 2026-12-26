/**
 * Escapes PostgreSQL LIKE/ILIKE wildcard characters so user search input is matched literally.
 * Pair with `ESCAPE '\'` in SQL queries.
 * @param {string} value
 * @returns {string}
 */
function escapeLikePattern(value) {
  return String(value).replace(/[\\%_]/g, '\\$&');
}

module.exports = { escapeLikePattern };
