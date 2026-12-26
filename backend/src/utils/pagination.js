const MAX_PAGE = 10000;
const POSITIVE_INT_REGEX = /^\d+$/;

function parsePositiveInt(raw, fallback) {
  if (typeof raw === 'number' && Number.isInteger(raw)) {
    return raw > 0 ? raw : fallback;
  }
  const str = String(raw ?? '').trim();
  if (!POSITIVE_INT_REGEX.test(str)) return fallback;
  const parsed = Number.parseInt(str, 10);
  return parsed > 0 ? parsed : fallback;
}

/**
 * Computes sanitized pagination parameters capped to prevent excessive OFFSET scans.
 * @param {Record<string, unknown>} query
 * @param {{ defaultLimit?: number, maxLimit?: number, maxPage?: number }} [options]
 * @returns {{ page: number, limit: number, offset: number }}
 */
function getPagination(query, { defaultLimit = 25, maxLimit = 100, maxPage = MAX_PAGE } = {}) {
  const page = Math.min(parsePositiveInt(query?.page, 1), maxPage);
  const requestedLimit = parsePositiveInt(query?.limit, defaultLimit);
  const limit = Math.min(requestedLimit, maxLimit);
  return { page, limit, offset: (page - 1) * limit };
}

module.exports = { MAX_PAGE, getPagination };
