import { getApiHealth, getDatabaseHealth } from '../services/health.service.js';
import { sendResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * GET /api/health
 * Verifies that the Express API server is running.
 */
export const checkApiHealth = (_req, res) => {
  const data = getApiHealth();
  return sendResponse(res, 200, 'API server is running.', data);
};

/**
 * GET /api/health/db
 * Verifies live connectivity to the configured MySQL database.
 */
export const checkDatabaseHealth = asyncHandler(async (_req, res) => {
  const { healthy, data } = await getDatabaseHealth();
  const statusCode = healthy ? 200 : 503;
  const message = healthy
    ? 'Database connection is healthy.'
    : 'Database connection failed.';

  return sendResponse(res, statusCode, message, data);
});
