import { loginAdmin } from '../services/auth.service.js';
import { sendResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { clearAuthCookie, setAuthCookie } from '../utils/cookie.js';

/**
 * POST /api/admin/login
 * Authenticates the administrator and stores the JWT in an HttpOnly cookie.
 */
export const login = asyncHandler(async (req, res) => {
  const { token, admin } = await loginAdmin(req.body);
  setAuthCookie(res, token);
  res.setHeader('Cache-Control', 'no-store');

  return sendResponse(res, 200, 'Login successful.', { admin });
});

/**
 * POST /api/admin/logout
 * Clears the HttpOnly authentication cookie.
 */
export const logout = (_req, res) => {
  clearAuthCookie(res);
  res.setHeader('Cache-Control', 'no-store');

  return sendResponse(res, 200, 'Logged out successfully.', null);
};

/**
 * GET /api/admin/me
 * Returns the currently authenticated administrator (without password_hash).
 */
export const getCurrentAdmin = (req, res) =>
  sendResponse(res, 200, 'Authenticated administrator retrieved successfully.', {
    admin: req.admin,
  });
