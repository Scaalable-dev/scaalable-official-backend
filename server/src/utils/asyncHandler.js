/**
 * Wraps an async Express route handler so rejected promises are forwarded
 * automatically to Express's centralized error-handling middleware.
 *
 * @param {import('express').RequestHandler} handler
 * @returns {import('express').RequestHandler}
 */
export const asyncHandler = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};
