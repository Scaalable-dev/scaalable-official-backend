import { env } from '../config/env.js';

/**
 * Returns secure HttpOnly cookie options tailored to local dev vs production.
 * SameSite=None always requires Secure=true per browser specifications.
 */
export const getAuthCookieOptions = () => ({
  httpOnly: true,
  secure: env.isProduction || env.auth.cookieSameSite === 'none',
  sameSite: env.auth.cookieSameSite,
  maxAge: env.auth.cookieMaxAgeMs,
  path: '/',
});

/**
 * Returns matching cookie options (without maxAge) for reliable cookie clearing.
 */
export const getClearAuthCookieOptions = () => ({
  httpOnly: true,
  secure: env.isProduction || env.auth.cookieSameSite === 'none',
  sameSite: env.auth.cookieSameSite,
  path: '/',
});

/**
 * Stores the signed JWT inside an HttpOnly authentication cookie.
 */
export const setAuthCookie = (res, token) => {
  res.cookie(env.auth.cookieName, token, getAuthCookieOptions());
};

/**
 * Clears the authentication cookie on logout or invalid session.
 */
export const clearAuthCookie = (res) => {
  res.clearCookie(env.auth.cookieName, getClearAuthCookieOptions());
};
