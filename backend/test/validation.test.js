process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://test:test@localhost:5432/test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-test-jwt-secret-value-at-least-32-chars';

const test = require('node:test');
const assert = require('node:assert/strict');
const { z } = require('zod');
const AppError = require('../src/utils/AppError');
const { escapeLikePattern } = require('../src/utils/sql');
const { notFound, errorHandler } = require('../src/middleware/errorHandler');
const { uuidParamSchema, optionalQueryParam, validateBody, validateParams, validateQuery } = require('../src/middleware/validate');

function runErrorHandler(error, reqOverrides = {}) {
  let statusCode = null;
  let body = null;
  const req = {
    method: 'GET',
    path: '/api/v1/test',
    originalUrl: '/api/v1/test?secret=hidden',
    ...reqOverrides
  };
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    }
  };
  errorHandler(error, req, res, () => {});
  return { statusCode, body };
}

test('errorHandler maps PostgreSQL constraint, date, range, and not-null codes cleanly', () => {
  assert.equal(runErrorHandler({ code: '23505' }).body.error.code, 'DUPLICATE_RECORD');
  assert.equal(runErrorHandler({ code: '23505' }).statusCode, 409);
  assert.equal(runErrorHandler({ code: '23503' }).body.error.code, 'INVALID_REFERENCE');
  assert.equal(runErrorHandler({ code: '23502' }).body.error.code, 'MISSING_REQUIRED_FIELD');
  assert.equal(runErrorHandler({ code: '23514' }).body.error.code, 'INVALID_DATABASE_VALUE');
  assert.equal(runErrorHandler({ code: '22P02' }).body.error.code, 'INVALID_DATABASE_VALUE');
  assert.equal(runErrorHandler({ code: '22007' }).body.error.code, 'INVALID_DATE_VALUE');
  assert.equal(runErrorHandler({ code: '22003' }).body.error.code, 'NUMERIC_OUT_OF_RANGE');
});

test('errorHandler maps malformed JSON and oversized payload errors', () => {
  const parseErr = runErrorHandler({ type: 'entity.parse.failed', status: 400 });
  assert.equal(parseErr.statusCode, 400);
  assert.equal(parseErr.body.error.code, 'INVALID_JSON');

  const sizeErr = runErrorHandler({ type: 'entity.too.large', status: 413 });
  assert.equal(sizeErr.statusCode, 413);
  assert.equal(sizeErr.body.error.code, 'PAYLOAD_TOO_LARGE');
});

test('errorHandler preserves operational AppError (such as CORS 403) and hides debug outside development', () => {
  const cors = runErrorHandler(new AppError(403, 'Origin is not allowed by CORS.', 'CORS_FORBIDDEN'));
  assert.equal(cors.statusCode, 403);
  assert.equal(cors.body.error.code, 'CORS_FORBIDDEN');

  const originalError = console.error;
  console.error = () => {};
  try {
    const internal = runErrorHandler(new Error('secret db stack detail'));
    assert.equal(internal.statusCode, 500);
    assert.equal(internal.body.error.code, 'INTERNAL_SERVER_ERROR');
    assert.equal(internal.body.error.message, 'An unexpected server error occurred.');
    assert.equal(internal.body.error.debug, undefined);
  } finally {
    console.error = originalError;
  }
});

test('errorHandler formats ZodError as 400 VALIDATION_ERROR', () => {
  const parsed = z.object({ amount: z.number().positive() }).safeParse({ amount: -5 });
  assert.equal(parsed.success, false);
  const res = runErrorHandler(parsed.error);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  assert.match(res.body.error.message, /amount/);
});

test('notFound omits query string from route message', () => {
  let err = null;
  notFound({ method: 'GET', path: '/api/v1/missing', originalUrl: '/api/v1/missing?email=a@b.com' }, {}, (value) => {
    err = value;
  });
  assert.equal(err?.statusCode, 404);
  assert.equal(err?.message, 'Route not found: GET /api/v1/missing');
});

test('validateParams rejects non-UUID id and stores parsed UUID on req.validatedParams', () => {
  const middleware = validateParams(uuidParamSchema);

  let badErr = null;
  middleware({ params: { id: 'not-a-uuid' } }, {}, (e) => { badErr = e; });
  assert.equal(badErr?.name, 'ZodError');

  const id = '550e8400-e29b-41d4-a716-446655440000';
  const req = { params: { id } };
  let okErr = null;
  middleware(req, {}, (e) => { okErr = e; });
  assert.equal(okErr, undefined);
  assert.equal(req.validatedParams.id, id);
});

test('validateQuery works with Express 5 getter-only req.query', () => {
  const schema = z.object({ date: z.string().date().optional() });
  const middleware = validateQuery(schema);

  const validReq = {};
  Object.defineProperty(validReq, 'query', { get: () => ({ date: '2026-12-26' }) });
  let err = null;
  middleware(validReq, {}, (e) => { err = e; });
  assert.equal(err, undefined);
  assert.deepEqual(validReq.validatedQuery, { date: '2026-12-26' });

  const invalidReq = {};
  Object.defineProperty(invalidReq, 'query', { get: () => ({ date: 'not-a-date' }) });
  middleware(invalidReq, {}, (e) => { err = e; });
  assert.equal(err?.name, 'ZodError');
});

test('validateBody replaces req.body with parsed data', () => {
  const middleware = validateBody(z.object({ name: z.string().trim().min(1) }));
  const req = { body: { name: '  Cairo Plant  ' } };
  let err = null;
  middleware(req, {}, (e) => { err = e; });
  assert.equal(err, undefined);
  assert.equal(req.body.name, 'Cairo Plant');
});

test('optionalQueryParam treats empty and whitespace strings as undefined', () => {
  const schema = z.object({
    status: optionalQueryParam(z.enum(['pending', 'approved'])),
    date: optionalQueryParam(z.string().date()),
    employeeId: optionalQueryParam(z.string().uuid()),
    month: optionalQueryParam(z.string().regex(/^\d{4}-\d{2}$/))
  });
  const emptyResult = schema.safeParse({ status: '', date: '   ', employeeId: '', month: '' });
  assert.equal(emptyResult.success, true);
  assert.deepEqual(emptyResult.data, {
    status: undefined,
    date: undefined,
    employeeId: undefined,
    month: undefined
  });

  const validResult = schema.safeParse({ status: 'pending', date: '2026-12-26', month: '2026-12' });
  assert.equal(validResult.success, true);
  assert.equal(validResult.data.status, 'pending');

  const invalidResult = schema.safeParse({ status: 'bogus' });
  assert.equal(invalidResult.success, false);
});

test('escapeLikePattern escapes backslash, percent, and underscore', () => {
  assert.equal(escapeLikePattern('100%_raw\\mix'), '100\\%\\_raw\\\\mix');
});
