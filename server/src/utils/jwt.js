import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ApiError } from './ApiError.js';

const JWT_ALGORITHM = 'HS256';
const ADMIN_TOKEN_TYPE = 'admin_access';

const assertJwtSecret = () => {
  if (!env.auth.jwtSecret) {
    throw new ApiError(500, 'Authentication service is not properly configured.');
  }
};

/**
 * Signs an access JWT for an authenticated administrator.
 *
 * @param {{ id: number, email: string, role: string }} admin
 * @param {string} [expiresIn]
 * @returns {string}
 */
export const signAdminToken = (admin, expiresIn = env.auth.jwtExpiresIn) => {
  assertJwtSecret();

  return jwt.sign(
    {
      sub: String(admin.id),
      email: admin.email,
      role: admin.role,
      type: ADMIN_TOKEN_TYPE,
    },
    env.auth.jwtSecret,
    {
      algorithm: JWT_ALGORITHM,
      expiresIn,
    },
  );
};

/**
 * Verifies an admin JWT and maps expiration/signature failures to 401 ApiErrors.
 *
 * @param {string} token
 * @returns {{ sub: string, email: string, role: string, type: string, iat: number, exp: number }}
 */
export const verifyAdminToken = (token) => {
  assertJwtSecret();

  try {
    const decoded = jwt.verify(token, env.auth.jwtSecret, {
      algorithms: [JWT_ALGORITHM],
    });

    if (!decoded || typeof decoded !== 'object' || decoded.type !== ADMIN_TOKEN_TYPE || !decoded.sub) {
      throw new ApiError(401, 'Invalid authentication token.');
    }

    return decoded;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    if (error?.name === 'TokenExpiredError') {
      throw new ApiError(401, 'Authentication token has expired. Please log in again.');
    }

    throw new ApiError(401, 'Invalid authentication token.');
  }
};
