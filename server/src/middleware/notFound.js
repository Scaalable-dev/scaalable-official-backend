import { ApiError } from '../utils/ApiError.js';

/**
 * Handles requests to undefined routes by forwarding a 404 ApiError.
 */
export const notFoundHandler = (req, _res, next) => {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
};
