import { env } from '../config/env.js';
import { getAdminById } from '../services/auth.service.js';
import { ApiError } from '../utils/ApiError.js';
import { clearAuthCookie } from '../utils/cookie.js';
import { verifyAdminToken } from '../utils/jwt.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const ALLOWED_ADMIN_ROLES = new Set(['ADMIN', 'SUPER_ADMIN']);

/**
 * Verifies the HttpOnly JWT authentication cookie and attaches the active
 * sanitized administrator record to req.admin.
 */
export const authenticateAdmin = asyncHandler(async (req, res, next) => {
  const token = req.cookies?.[env.auth.cookieName];

  if (!token) {
    throw new ApiError(401, 'Authentication required. Please log in.');
  }

  let decoded;
  try {
    decoded = verifyAdminToken(token);
  } catch (error) {
    clearAuthCookie(res);
    throw error;
  }

  const adminId = Number(decoded.sub);
  if (!Number.isInteger(adminId) || adminId <= 0) {
    clearAuthCookie(res);
    throw new ApiError(401, 'Invalid authentication token.');
  }

  const admin = await getAdminById(adminId);
  if (!admin || !admin.isActive) {
    clearAuthCookie(res);
    throw new ApiError(401, 'Administrator session is no longer valid.');
  }

  req.admin = admin;
  res.setHeader('Cache-Control', 'no-store');
  next();
});

/**
 * Ensures the authenticated user holds an authorized administrator role.
 */
export const authorizeAdmin = (req, _res, next) => {
  if (!req.admin) {
    return next(new ApiError(401, 'Authentication required. Please log in.'));
  }

  if (!req.admin.isActive || !ALLOWED_ADMIN_ROLES.has(req.admin.role)) {
    return next(new ApiError(403, 'Forbidden: administrator privileges required.'));
  }

  return next();
};
