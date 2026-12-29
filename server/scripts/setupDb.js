import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { env, getMissingDatabaseEnvVars } from '../src/config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const schemaPath = path.resolve(__dirname, '../database/schema.sql');

const SAFE_IDENTIFIER_REGEX = /^[a-zA-Z0-9_]+$/;

const setupDatabase = async () => {
  const missing = getMissingDatabaseEnvVars();
  if (missing.length > 0) {
    console.error(`[DB SETUP] Missing required environment variable(s): ${missing.join(', ')}`);
    process.exit(1);
  }

  if (!SAFE_IDENTIFIER_REGEX.test(env.db.name)) {
    console.error('[DB SETUP] Invalid DB_NAME: only letters, numbers, and underscores are allowed.');
    process.exit(1);
  }

  const schemaSql = await fs.readFile(schemaPath, 'utf8');
  let connection;

  try {
    // Dedicated setup connection (multipleStatements enabled only for DDL script execution)
    connection = await mysql.createConnection({
      host: env.db.host,
      port: env.db.port,
      user: env.db.user,
      password: env.db.password,
      connectTimeout: env.db.connectTimeout,
      allowPublicKeyRetrieval: env.db.allowPublicKeyRetrieval,
      multipleStatements: true,
    });

    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${env.db.name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await connection.changeUser({ database: env.db.name });
    await connection.query(schemaSql);

    console.log(`[DB SETUP] Schema applied safely to database "${env.db.name}".`);
  } catch (error) {
    console.error(
      `[DB SETUP] Failed to apply schema to database "${env.db.name}" (${error?.code || 'DB_ERROR'})`,
    );
    process.exitCode = 1;
  } finally {
    if (connection) {
      await connection.end().catch(() => {});
    }
  }
};

await setupDatabase();
