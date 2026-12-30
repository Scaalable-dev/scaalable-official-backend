import mysql from 'mysql2/promise';
import { env } from './env.js';

let isPoolClosed = false;

/**
 * Reusable MySQL connection pool shared across all services.
 */
export const pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.name,
  waitForConnections: true,
  connectionLimit: env.db.connectionLimit,
  queueLimit: env.db.queueLimit,
  connectTimeout: env.db.connectTimeout,
  allowPublicKeyRetrieval: env.db.allowPublicKeyRetrieval,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
  charset: 'utf8mb4',
});

/**
 * Executes a parameterized SQL statement using the shared connection pool.
 * Connections are acquired and released automatically by mysql2.
 *
 * @param {string} sql - Parameterized SQL statement.
 * @param {Array<unknown>} [params=[]] - Query parameters.
 * @returns {Promise<[unknown, unknown]>} Rows and field metadata.
 */
export const query = (sql, params = []) => pool.execute(sql, params);

/**
 * Verifies that the application can connect to MySQL and execute a query.
 * Guarantees the acquired connection is released back to the pool.
 *
 * @returns {Promise<{ connected: true, latencyMs: number }>}
 */
export const testDatabaseConnection = async () => {
  const start = Date.now();
  const connection = await pool.getConnection();

  try {
    await connection.query('SELECT 1 AS health_check');
    return {
      connected: true,
      latencyMs: Date.now() - start,
    };
  } finally {
    connection.release();
  }
};

/**
 * Gracefully drains and closes all pooled MySQL connections (idempotent).
 */
export const closeDatabasePool = async () => {
  if (isPoolClosed) {
    return;
  }
  isPoolClosed = true;
  await pool.end();
};
