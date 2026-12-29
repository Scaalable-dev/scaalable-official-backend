import { ApiError } from '../utils/ApiError.js';

/**
 * Validates incoming request data against a Zod schema (with { body, params, query })
 * or a custom validator function, forwarding a 400 ApiError on failure.
 * Attaches parsed values to req.validated (safe with Express 5 read-only req.query).
 *
 * @param {import('zod').ZodType | Function} schemaOrValidator
 * @returns {import('express').RequestHandler}
 */
export const validate = (schemaOrValidator) => (req, _res, next) => {
  if (typeof schemaOrValidator?.safeParse === 'function') {
    const result = schemaOrValidator.safeParse({
      body: req.body ?? {},
      params: req.params ?? {},
      query: req.query ?? {},
    });

    if (!result.success) {
      const errors = result.error.issues.map((issue) => ({
        field:
          issue.path.filter((segment) => !['body', 'params', 'query'].includes(String(segment))).join('.') ||
          'request',
        message: issue.message,
      }));

      return next(new ApiError(400, 'Request validation failed.', errors));
    }

    req.validated = result.data;

    if (result.data?.body !== undefined) {
      req.body = result.data.body;
    }

    return next();
  }

  const errors = schemaOrValidator({
    body: req.body,
    params: req.params,
    query: req.query,
  });

  if (Array.isArray(errors) && errors.length > 0) {
    return next(new ApiError(400, 'Request validation failed.', errors));
  }

  return next();
};
