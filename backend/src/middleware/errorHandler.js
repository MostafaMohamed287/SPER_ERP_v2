const env = require('../config/env');
const AppError = require('../utils/AppError');

const PG_ERROR_MAP = Object.freeze({
  '23505': { statusCode: 409, code: 'DUPLICATE_RECORD', message: 'A record with the same unique value already exists.' },
  '23503': { statusCode: 400, code: 'INVALID_REFERENCE', message: 'The requested record is linked to another record that does not exist.' },
  '23502': { statusCode: 400, code: 'MISSING_REQUIRED_FIELD', message: 'A required field is missing.' },
  '23514': { statusCode: 400, code: 'INVALID_DATABASE_VALUE', message: 'One or more values are not accepted by the database.' },
  '22P02': { statusCode: 400, code: 'INVALID_DATABASE_VALUE', message: 'One or more values are not accepted by the database.' },
  '22007': { statusCode: 400, code: 'INVALID_DATE_VALUE', message: 'One or more date or time values are invalid.' },
  '22003': { statusCode: 400, code: 'NUMERIC_OUT_OF_RANGE', message: 'One or more numeric values are out of the allowed range.' }
});

function getSafePath(req) {
  return req.path || String(req.originalUrl || '').split('?')[0];
}

/**
 * Generates a 404 AppError without reflecting query strings.
 * @param {import('express').Request} req
 * @param {import('express').Response} _res
 * @param {import('express').NextFunction} next
 */
function notFound(req, _res, next) {
  next(new AppError(404, `Route not found: ${req.method} ${getSafePath(req)}`, 'ROUTE_NOT_FOUND'));
}

/**
 * Central Express error-handling middleware.
 * @param {any} error
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} _next
 */
function errorHandler(error, req, res, _next) {
  let statusCode = error.statusCode || 500;
  let message = error.isOperational ? error.message : 'An unexpected server error occurred.';
  let code = error.code || 'INTERNAL_SERVER_ERROR';

  if (error.name === 'ZodError') {
    statusCode = 400;
    message = error.issues?.map((item) => `${item.path.join('.')}: ${item.message}`).join('; ') || 'Invalid request data.';
    code = 'VALIDATION_ERROR';
  } else if (error.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Request body contains invalid JSON.';
    code = 'INVALID_JSON';
  } else if (error.type === 'entity.too.large') {
    statusCode = 413;
    message = 'Request payload exceeds the allowed size limit.';
    code = 'PAYLOAD_TOO_LARGE';
  } else if (error.code && Object.hasOwn(PG_ERROR_MAP, error.code)) {
    const mapped = PG_ERROR_MAP[error.code];
    statusCode = mapped.statusCode;
    message = mapped.message;
    code = mapped.code;
  }

  if (statusCode >= 500) {
    console.error(`[${req.method} ${getSafePath(req)}]`, error.stack || error.message);
  }

  const response = { success: false, error: { code, message } };
  if (env.NODE_ENV === 'development' && statusCode >= 500) {
    response.error.debug = error.message;
  }
  res.status(statusCode).json(response);
}

module.exports = { notFound, errorHandler };
