const { z } = require('zod');

const uuidParamSchema = z.object({
  id: z.string().uuid('Invalid resource ID format.')
});

/**
 * Wraps a Zod schema so empty or whitespace-only query values are treated as omitted.
 * @param {import('zod').ZodType} schema
 * @returns {import('zod').ZodType}
 */
function optionalQueryParam(schema) {
  return z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    schema.optional()
  );
}

/**
 * Validates and replaces `req.body` with parsed Zod data.
 * @param {import('zod').ZodType} schema
 * @returns {import('express').RequestHandler}
 */
function validateBody(schema) {
  return function bodyValidator(req, _res, next) {
    const result = schema.safeParse(req.body);
    if (!result.success) return next(result.error);
    req.body = result.data;
    next();
  };
}

/**
 * Validates `req.params` and stores parsed data on `req.validatedParams`.
 * @param {import('zod').ZodType} schema
 * @returns {import('express').RequestHandler}
 */
function validateParams(schema) {
  return function paramsValidator(req, _res, next) {
    const result = schema.safeParse(req.params);
    if (!result.success) return next(result.error);
    req.validatedParams = result.data;
    next();
  };
}

/**
 * Validates `req.query` and stores parsed data on `req.validatedQuery`
 * (Express 5 exposes `req.query` as a getter-only property).
 * @param {import('zod').ZodType} schema
 * @returns {import('express').RequestHandler}
 */
function validateQuery(schema) {
  return function queryValidator(req, _res, next) {
    const result = schema.safeParse(req.query);
    if (!result.success) return next(result.error);
    req.validatedQuery = result.data;
    next();
  };
}

module.exports = {
  uuidParamSchema,
  optionalQueryParam,
  validateBody,
  validateParams,
  validateQuery
};
