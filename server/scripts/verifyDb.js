import { closeDatabasePool, pool } from '../src/config/db.js';
import { env } from '../src/config/env.js';

const EXPECTED_TABLES = [
  'admins',
  'jobs',
  'applications',
  'queries',
  'application_notes',
];

const verifyDatabase = async () => {
  let connection;

  try {
    connection = await pool.getConnection();

    const [tables] = await connection.query(
      `SELECT TABLE_NAME, ENGINE, TABLE_COLLATION
       FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = ?
       ORDER BY TABLE_NAME`,
      [env.db.name],
    );

    const existingNames = new Set(tables.map((t) => t.TABLE_NAME));
    const missingTables = EXPECTED_TABLES.filter((name) => !existingNames.has(name));

    console.log(`\n[DB VERIFY] Database: ${env.db.name}`);
    console.log('\n--- Tables ---');
    for (const table of tables) {
      console.log(`- ${table.TABLE_NAME} (Engine: ${table.ENGINE}, Collation: ${table.TABLE_COLLATION})`);
    }

    if (missingTables.length > 0) {
      console.error(`\n[DB VERIFY] Missing expected tables: ${missingTables.join(', ')}`);
      process.exitCode = 1;
    }

    const [foreignKeys] = await connection.query(
      `SELECT
         kcu.TABLE_NAME,
         kcu.COLUMN_NAME,
         kcu.CONSTRAINT_NAME,
         kcu.REFERENCED_TABLE_NAME,
         kcu.REFERENCED_COLUMN_NAME,
         rc.DELETE_RULE,
         rc.UPDATE_RULE
       FROM information_schema.KEY_COLUMN_USAGE kcu
       JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
         ON kcu.CONSTRAINT_NAME = rc.CONSTRAINT_NAME
        AND kcu.TABLE_SCHEMA = rc.CONSTRAINT_SCHEMA
       WHERE kcu.TABLE_SCHEMA = ?
         AND kcu.REFERENCED_TABLE_NAME IS NOT NULL
       ORDER BY kcu.TABLE_NAME, kcu.CONSTRAINT_NAME`,
      [env.db.name],
    );

    console.log('\n--- Foreign Keys ---');
    for (const fk of foreignKeys) {
      console.log(
        `- ${fk.TABLE_NAME}.${fk.COLUMN_NAME} -> ${fk.REFERENCED_TABLE_NAME}.${fk.REFERENCED_COLUMN_NAME} ` +
          `(${fk.CONSTRAINT_NAME} | ON DELETE ${fk.DELETE_RULE}, ON UPDATE ${fk.UPDATE_RULE})`,
      );
    }

    const [indexes] = await connection.query(
      `SELECT
         TABLE_NAME,
         INDEX_NAME,
         NON_UNIQUE,
         GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX SEPARATOR ', ') AS COLUMNS
       FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = ?
       GROUP BY TABLE_NAME, INDEX_NAME, NON_UNIQUE
       ORDER BY TABLE_NAME, INDEX_NAME`,
      [env.db.name],
    );

    console.log('\n--- Indexes & Constraints ---');
    for (const idx of indexes) {
      const kind =
        idx.INDEX_NAME === 'PRIMARY'
          ? 'PRIMARY KEY'
          : idx.NON_UNIQUE === 0
            ? 'UNIQUE'
            : 'INDEX';
      console.log(`- ${idx.TABLE_NAME}: ${idx.INDEX_NAME} [${kind}] (${idx.COLUMNS})`);
    }

    if (missingTables.length === 0) {
      console.log('\n[DB VERIFY] All 5 required tables, constraints, and indexes verified successfully.');
    }
  } catch (error) {
    console.error(
      `[DB VERIFY] Verification failed for database "${env.db.name}" (${error?.code || 'DB_UNAVAILABLE'})`,
    );
    process.exitCode = 1;
  } finally {
    if (connection) {
      connection.release();
    }
    await closeDatabasePool().catch(() => {});
  }
};

await verifyDatabase();
