const env = require('../config/env');
const AppError = require('../utils/AppError');

function notFound(req, _res, next) {
  next(new AppError(404, `Route not found: ${req.method} ${req.originalUrl}`, 'ROUTE_NOT_FOUND'));
}

function errorHandler(error, req, res, _next) {
  let statusCode = error.statusCode || 500;
  let message = error.isOperational ? error.message : 'An unexpected server error occurred.';
  let code = error.code || 'INTERNAL_SERVER_ERROR';

  if (error.name === 'ZodError') {
    statusCode = 400;
    message = error.issues?.map((item) => `${item.path.join('.')}: ${item.message}`).join('; ') || 'Invalid request data.';
    code = 'VALIDATION_ERROR';
  } else if (error.code === '23505') {
    statusCode = 409;
    message = 'A record with the same unique value already exists.';
    code = 'DUPLICATE_RECORD';
  } else if (error.code === '23503') {
    statusCode = 400;
    message = 'The requested record is linked to another record that does not exist.';
    code = 'INVALID_REFERENCE';
  } else if (error.code === '23514' || error.code === '22P02') {
    statusCode = 400;
    message = 'One or more values are not accepted by the database.';
    code = 'INVALID_DATABASE_VALUE';
  }

  if (statusCode >= 500) {
    console.error(`[${req.method} ${req.originalUrl}]`, error.stack || error.message);
  }

  const response = { success: false, error: { code, message } };
  if (env.NODE_ENV !== 'production' && statusCode >= 500) response.error.debug = error.message;
  res.status(statusCode).json(response);
}

module.exports = { notFound, errorHandler };
