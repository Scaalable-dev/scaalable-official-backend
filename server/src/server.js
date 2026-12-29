import app from './app.js';
import { closeDatabasePool, testDatabaseConnection } from './config/db.js';
import {
  env,
  getMissingDatabaseEnvVars,
  getSecurityConfigIssues,
} from './config/env.js';

let httpServer;
let isShuttingDown = false;
const SHUTDOWN_TIMEOUT_MS = 10000;

const shutdown = async (signal, exitCode = 0) => {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  console.log(`\n[SERVER] Received ${signal}. Shutting down gracefully...`);

  const forceExitTimer = setTimeout(() => {
    console.error('[SERVER] Graceful shutdown timed out. Forcing exit.');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExitTimer.unref();

  try {
    if (httpServer) {
      httpServer.closeIdleConnections?.();
      await new Promise((resolve, reject) => {
        httpServer.close((err) => (err ? reject(err) : resolve()));
      });
      console.log('[SERVER] HTTP server closed.');
    }

    await closeDatabasePool();
    console.log('[DB] MySQL connection pool closed.');
  } catch (error) {
    console.error(`[SERVER] Error during shutdown (${error?.code || error?.name || 'Error'})`);
    exitCode = 1;
  } finally {
    clearTimeout(forceExitTimer);
    process.exit(exitCode);
  }
};

const startServer = async () => {
  try {
    const missingEnvVars = getMissingDatabaseEnvVars();
    if (missingEnvVars.length > 0) {
      console.warn(
        `[CONFIG] Missing required database environment variable(s): ${missingEnvVars.join(', ')}`,
      );
    }

    const securityIssues = getSecurityConfigIssues();
    if (securityIssues.length > 0) {
      for (const issue of securityIssues) {
        console.error(`[SECURITY] ${issue}`);
      }
      if (env.isProduction) {
        console.error('[STARTUP] Aborting startup in production due to insecure configuration.');
        await closeDatabasePool().catch(() => {});
        process.exit(1);
      }
    }

    try {
      const dbStatus = await testDatabaseConnection();
      console.log(
        `[DB] Connected to MySQL database "${env.db.name}" (${dbStatus.latencyMs}ms)`,
      );
    } catch (dbError) {
      console.warn(
        `[DB] Initial MySQL connection failed for database "${env.db.name}" (${dbError?.code || 'DB_UNAVAILABLE'}).`,
      );
      console.warn(
        '[DB] Server will still start; use GET /api/health/db to verify once MySQL is running.',
      );
    }

    httpServer = app.listen(env.port, () => {
      console.log(
        `[SERVER] Career Management System API running in ${env.nodeEnv} mode on http://localhost:${env.port}`,
      );
      console.log(`[SERVER] API Health: http://localhost:${env.port}/api/health`);
      console.log(`[SERVER] DB Health:  http://localhost:${env.port}/api/health/db`);
    });

    httpServer.on('error', (error) => {
      console.error(`[SERVER] HTTP server error (${error?.code || error?.name || 'Error'})`);
      shutdown('SERVER_ERROR', 1);
    });
  } catch (error) {
    console.error(`[STARTUP] Failed to initialize server (${error?.code || error?.name || 'Error'})`);
    await closeDatabasePool().catch(() => {});
    process.exit(1);
  }
};

process.on('SIGINT', () => shutdown('SIGINT', 0));
process.on('SIGTERM', () => shutdown('SIGTERM', 0));

process.on('unhandledRejection', (reason) => {
  console.error('[PROCESS] Unhandled Promise Rejection:', reason?.name || 'UnhandledRejection');
  shutdown('unhandledRejection', 1);
});

process.on('uncaughtException', (error) => {
  console.error('[PROCESS] Uncaught Exception:', error?.name || 'UncaughtException');
  shutdown('uncaughtException', 1);
});

startServer();
