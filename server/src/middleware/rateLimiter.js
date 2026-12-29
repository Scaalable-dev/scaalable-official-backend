import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

const createJsonRateLimiter = ({ windowMs, limit, message }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        statusCode: 429,
        message,
        errors: [],
        timestamp: new Date().toISOString(),
      });
    },
  });

/**
 * General API rate limiter protecting against high-volume scraping and DoS floods.
 */
export const apiRateLimiter = createJsonRateLimiter({
  windowMs: env.rateLimits.apiWindowMs,
  limit: env.rateLimits.apiMaxAttempts,
  message: 'Too many requests from this IP. Please try again later.',
});

/**
 * Brute-force rate limiter for POST /api/admin/login.
 */
export const loginRateLimiter = createJsonRateLimiter({
  windowMs: env.auth.loginRateLimitWindowMs,
  limit: env.auth.loginRateLimitMaxAttempts,
  message: 'Too many login attempts. Please try again later.',
});

/**
 * Abuse & storage-exhaustion rate limiter for public POST /api/applications uploads.
 */
export const applicationRateLimiter = createJsonRateLimiter({
  windowMs: env.rateLimits.applicationWindowMs,
  limit: env.rateLimits.applicationMaxAttempts,
  message: 'Too many application submissions. Please try again later.',
});

/**
 * Anti-spam rate limiter for public POST /api/queries submissions.
 */
export const queryRateLimiter = createJsonRateLimiter({
  windowMs: env.rateLimits.queryWindowMs,
  limit: env.rateLimits.queryMaxAttempts,
  message: 'Too many contact queries submitted. Please try again later.',
});
