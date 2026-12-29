import { closeDatabasePool, testDatabaseConnection } from '../src/config/db.js';
import { env, getMissingDatabaseEnvVars } from '../src/config/env.js';

const missing = getMissingDatabaseEnvVars();
if (missing.length > 0) {
  console.warn(`[DB CHECK] Missing environment variable(s): ${missing.join(', ')}`);
}

try {
  const result = await testDatabaseConnection();
  console.log(
    `[DB CHECK] Connected to MySQL database "${env.db.name}" (${result.latencyMs}ms)`,
  );
  await closeDatabasePool();
  process.exit(0);
} catch (error) {
  console.error(
    `[DB CHECK] Connection failed for database "${env.db.name}" (${error?.code || 'DB_UNAVAILABLE'})`,
  );
  await closeDatabasePool().catch(() => {});
  process.exit(1);
}
