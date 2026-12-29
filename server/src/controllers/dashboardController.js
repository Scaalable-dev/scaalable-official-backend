import * as dashboardService from '../services/dashboardService.js';
import { sendResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * ADMIN: GET /api/admin/dashboard
 * Returns aggregated statistics and recent records across jobs, applications, and queries.
 */
export const getDashboardStats = asyncHandler(async (_req, res) => {
  const data = await dashboardService.getDashboardStats();
  return sendResponse(res, 200, 'Dashboard statistics retrieved successfully.', data);
});
