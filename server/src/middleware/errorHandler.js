import { env } from '../config/env.js';
import { deleteResume } from '../services/storageService.js';
import { ApiError } from '../utils/ApiError.js';

const DB_BAD_REQUEST_CODES = new Set([
  'ER_NO_REFERENCED_ROW_2',
  'ER_ROW_IS_REFERENCED_2',
  'ER_DATA_TOO_LONG',
  'ER_BAD_NULL_ERROR',
  'ER_CHECK_CONSTRAINT_VIOLATED',
  'ER_TRUNCATED_WRONG_VALUE',
  'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD',
]);

const DB_UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED',
  'PROTOCOL_CONNECTION_LOST',
  'ER_ACCESS_DENIED_ERROR',
  'ER_BAD_DB_ERROR',
  'ENOTFOUND',
  'ETIMEDOUT',
  'ER_LOCK_WAIT_TIMEOUT',
  'ER_CON_COUNT_ERROR',
  'ER_TOO_MANY_USER_CONNECTIONS',
]);

const mapKnownError = (err) => {
  if (err instanceof ApiError) {
    return err;
  }

  // Malformed JSON payload from express.json()
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return new ApiError(400, 'Invalid JSON payload in request body.');
  }

  // Request body exceeds configured size limit
  if (err?.type === 'entity.too.large') {
    return new ApiError(413, 'Request payload exceeds maximum allowed size.');
  }

  // Common MySQL errors mapped safely without exposing credentials or internals
  if (err?.code === 'ER_DUP_ENTRY') {
    return new ApiError(409, 'A record with the provided unique value already exists.');
  }

  if (err?.code && DB_BAD_REQUEST_CODES.has(err.code)) {
    return new ApiError(400, 'Invalid data or database constraint violation.');
  }

  if (err?.code && DB_UNAVAILABLE_CODES.has(err.code)) {
    return new ApiError(503, 'Database service is currently unavailable.');
  }

  return new ApiError(
    err?.statusCode && Number.isInteger(err.statusCode) ? err.statusCode : 500,
    err?.message || 'Internal Server Error',
  );
};

/**
 * Centralized Express error-handling middleware.
 */
export const errorHandler = (err, req, res, _next) => {
  // Roll back any uploaded files if request validation or application creation failed
  if (!res.locals?.applicationSaved) {
    if (req?.uploadedResume?.storageKey) {
      deleteResume(req.uploadedResume.storageKey).catch(() => {});
    }
    if (req?.uploadedAdditionalDocument?.storageKey) {
      deleteResume(req.uploadedAdditionalDocument.storageKey).catch(() => {});
    }
  }

  const normalizedError = mapKnownError(err);
  const statusCode = normalizedError.statusCode || 500;

  if (statusCode >= 500) {
    console.error(`[ERROR] ${err?.name || 'Error'} (${err?.code || statusCode})`);
  }

  const responsePayload = {
    success: false,
    statusCode,
    message:
      statusCode >= 500 && env.isProduction
        ? 'Internal Server Error'
        : normalizedError.message,
    errors: normalizedError.errors || [],
    timestamp: new Date().toISOString(),
  };

  if (!env.isProduction && err?.stack && !DB_UNAVAILABLE_CODES.has(err?.code)) {
    responsePayload.stack = err.stack;
  }

  res.status(statusCode).json(responsePayload);
};
