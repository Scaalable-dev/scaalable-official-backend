import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverRoot = path.resolve(__dirname, '../..');
const testEnvPath = path.resolve(serverRoot, '.env.test');
const defaultEnvPath = path.resolve(serverRoot, '.env');

if (process.env.NODE_ENV === 'test' && fs.existsSync(testEnvPath)) {
  dotenv.config({ path: testEnvPath, quiet: true });
}
dotenv.config({ path: defaultEnvPath, quiet: true });

const MIN_JWT_SECRET_LENGTH = 32;

const parseIntInRange = (value, fallback, min, max = Number.MAX_SAFE_INTEGER) => {
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
};

const parseTrustProxy = (value) => {
  if (!value || value.trim() === '' || value.trim().toLowerCase() === 'false') {
    return false;
  }
  if (value.trim().toLowerCase() === 'true') {
    return 1;
  }
  const hops = Number.parseInt(value, 10);
  return !Number.isNaN(hops) && hops >= 0 ? hops : false;
};

/**
 * Parses explicit frontend origins from CORS_ORIGIN.
 * Wildcard (*) is explicitly rejected because credentialed cookies are used.
 */
const parseCorsOrigins = (value) => {
  if (!value || value.trim() === '') {
    return ['http://localhost:3000'];
  }

  const origins = value
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0 && origin !== '*');

  if (origins.length === 0) {
    console.warn(
      '[CONFIG] Wildcard CORS_ORIGIN (*) is disallowed with credentials. Falling back to http://localhost:3000.',
    );
    return ['http://localhost:3000'];
  }

  return origins;
};

const parseSameSite = (value) => {
  const normalized = (value || 'lax').trim().toLowerCase();
  return ['lax', 'strict', 'none'].includes(normalized) ? normalized : 'lax';
};

const resolvedDbName =
  process.env.NODE_ENV === 'test'
    ? process.env.TEST_DB_NAME || process.env.DB_NAME || 'career_management_test'
    : process.env.DB_NAME || 'career_management';

export const env = Object.freeze({
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  port: parseIntInRange(process.env.PORT, 5000, 1, 65535),
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  corsOrigins: Object.freeze(parseCorsOrigins(process.env.CORS_ORIGIN)),
  db: Object.freeze({
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseIntInRange(process.env.DB_PORT, 3306, 1, 65535),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    name: resolvedDbName,
    connectionLimit: parseIntInRange(process.env.DB_CONNECTION_LIMIT, 10, 1, 100),
    queueLimit: parseIntInRange(process.env.DB_QUEUE_LIMIT, 0, 0),
    connectTimeout: parseIntInRange(process.env.DB_CONNECT_TIMEOUT, 10000, 1000),
    allowPublicKeyRetrieval:
      process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL !== undefined
        ? process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL.trim().toLowerCase() === 'true'
        : process.env.NODE_ENV !== 'production',
  }),
  auth: Object.freeze({
    jwtSecret: process.env.JWT_SECRET || '',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
    cookieName: process.env.AUTH_COOKIE_NAME || 'cms_admin_token',
    cookieMaxAgeMs: parseIntInRange(process.env.AUTH_COOKIE_MAX_AGE_MS, 86400000, 60000),
    cookieSameSite: parseSameSite(process.env.AUTH_COOKIE_SAMESITE),
    bcryptSaltRounds: parseIntInRange(process.env.BCRYPT_SALT_ROUNDS, 12, 10, 15),
    loginRateLimitWindowMs: parseIntInRange(process.env.LOGIN_RATE_LIMIT_WINDOW_MS, 900000, 1000),
    loginRateLimitMaxAttempts: parseIntInRange(process.env.LOGIN_RATE_LIMIT_MAX_ATTEMPTS, 10, 1, 1000),
  }),
  rateLimits: Object.freeze({
    apiWindowMs: parseIntInRange(process.env.API_RATE_LIMIT_WINDOW_MS, 900000, 1000),
    apiMaxAttempts: parseIntInRange(process.env.API_RATE_LIMIT_MAX_ATTEMPTS, 200, 10, 10000),
    applicationWindowMs: parseIntInRange(process.env.APPLICATION_RATE_LIMIT_WINDOW_MS, 900000, 1000),
    applicationMaxAttempts: parseIntInRange(process.env.APPLICATION_RATE_LIMIT_MAX_ATTEMPTS, 15, 1, 1000),
    queryWindowMs: parseIntInRange(process.env.QUERY_RATE_LIMIT_WINDOW_MS, 900000, 1000),
    queryMaxAttempts: parseIntInRange(process.env.QUERY_RATE_LIMIT_MAX_ATTEMPTS, 10, 1, 1000),
  }),
  storage: Object.freeze({
    driver: (process.env.STORAGE_DRIVER || 'local').trim().toLowerCase(),
    maxResumeSizeBytes:
      parseIntInRange(process.env.UPLOAD_MAX_FILE_SIZE_MB, 5, 1, 25) * 1024 * 1024,
    resumesDir: path.resolve(__dirname, '../../uploads/resumes'),
  }),
});

/**
 * Returns names of required MySQL environment variables that are unset.
 * Never returns or logs variable values.
 */
export const getMissingDatabaseEnvVars = () => {
  const required = ['DB_HOST', 'DB_PORT', 'DB_USER', 'DB_NAME'];
  return required.filter((key) => !process.env[key] || process.env[key].trim() === '');
};

/**
 * Returns names of required authentication environment variables that are unset.
 * Never returns or logs variable values.
 */
export const getMissingAuthEnvVars = () => {
  const required = ['JWT_SECRET'];
  return required.filter((key) => !process.env[key] || process.env[key].trim() === '');
};

/**
 * Validates critical runtime security configuration (e.g., JWT_SECRET entropy).
 * Returns an array of security issue descriptions without exposing secret values.
 */
export const getSecurityConfigIssues = () => {
  const issues = [];

  if (!env.auth.jwtSecret) {
    issues.push('JWT_SECRET is not set.');
  } else if (env.auth.jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
    issues.push(`JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters long.`);
  }

  return issues;
};
