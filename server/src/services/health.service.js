import { testDatabaseConnection } from '../config/db.js';
import { env } from '../config/env.js';

/**
 * Returns liveness metadata for the API server process.
 */
export const getApiHealth = () => ({
  status: 'ok',
  service: 'career-management-system-api',
  environment: env.nodeEnv,
  uptimeSeconds: Math.floor(process.uptime()),
});

/**
 * Verifies live MySQL connectivity using the shared connection pool.
 * Never exposes database credentials, hostnames, or raw auth error messages.
 */
export const getDatabaseHealth = async () => {
  try {
    const dbCheck = await testDatabaseConnection();

    return {
      healthy: true,
      data: {
        status: 'ok',
        database: {
          status: 'connected',
          name: env.db.name,
          latencyMs: dbCheck.latencyMs,
        },
      },
    };
  } catch (error) {
    return {
      healthy: false,
      data: {
        status: 'error',
        database: {
          status: 'disconnected',
          name: env.db.name,
          code: error?.code || 'DB_UNAVAILABLE',
        },
      },
    };
  }
};
