import { closeDatabasePool, pool } from '../src/config/db.js';
import { env } from '../src/config/env.js';

/**
 * Idempotent, non-destructive MySQL 8 migration runner for Migration 002.
 * Checks information_schema before adding each column, index, or CHECK constraint
 * so existing databases can be upgraded safely without losing any records.
 */

const APPLICATION_COLUMNS = [
  ['current_location', "VARCHAR(150) NOT NULL DEFAULT '' AFTER phone"],
  ['total_experience', 'DECIMAL(4, 1) NOT NULL DEFAULT 0.0 AFTER experience'],
  ['relevant_experience', 'DECIMAL(4, 1) NOT NULL DEFAULT 0.0 AFTER total_experience'],
  [
    'current_employment_status',
    "ENUM('STUDENT', 'EMPLOYED', 'UNEMPLOYED', 'FREELANCER') NOT NULL DEFAULT 'UNEMPLOYED' AFTER relevant_experience",
  ],
  ['current_company', 'VARCHAR(150) NULL AFTER current_employment_status'],
  ['current_designation', 'VARCHAR(150) NULL AFTER current_company'],
  ['current_ctc', 'DECIMAL(12, 2) NULL AFTER current_designation'],
  ['expected_ctc', 'DECIMAL(12, 2) NOT NULL DEFAULT 0.00 AFTER current_ctc'],
  [
    'notice_period',
    "ENUM('IMMEDIATE', '15_DAYS', '30_DAYS', '60_DAYS', '90_DAYS', 'OTHER') NOT NULL DEFAULT 'IMMEDIATE' AFTER expected_ctc",
  ],
  ['highest_qualification', "VARCHAR(150) NOT NULL DEFAULT '' AFTER notice_period"],
  ['specialization', "VARCHAR(150) NOT NULL DEFAULT '' AFTER highest_qualification"],
  ['college_name', "VARCHAR(200) NOT NULL DEFAULT '' AFTER specialization"],
  ['graduation_year', 'SMALLINT UNSIGNED NOT NULL DEFAULT 2000 AFTER college_name'],
  ['cgpa_or_percentage', 'VARCHAR(30) NULL AFTER graduation_year'],
  ['skills', 'JSON NULL AFTER cgpa_or_percentage'],
  ['linkedin_url', 'VARCHAR(500) NULL AFTER skills'],
  ['github_url', 'VARCHAR(500) NULL AFTER linkedin_url'],
  ['portfolio_url', 'VARCHAR(500) NULL AFTER github_url'],
  ['additional_document_url', 'VARCHAR(500) NULL AFTER resume_url'],
  ['privacy_consent', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER cover_letter'],
];

const APPLICATION_INDEXES = [
  ['idx_applications_current_location', 'current_location'],
  ['idx_applications_employment_status', 'current_employment_status'],
  ['idx_applications_notice_period', 'notice_period'],
  ['idx_applications_graduation_year', 'graduation_year'],
];

const APPLICATION_CHECKS = [
  [
    'chk_applications_experience_non_negative',
    'total_experience >= 0 AND relevant_experience >= 0 AND relevant_experience <= total_experience',
  ],
  [
    'chk_applications_ctc_non_negative',
    '(current_ctc IS NULL OR current_ctc >= 0) AND expected_ctc >= 0',
  ],
  ['chk_applications_graduation_year', 'graduation_year BETWEEN 1950 AND 2100'],
];

const runMigration = async () => {
  let connection;

  try {
    connection = await pool.getConnection();

    const [colRows] = await connection.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'applications'`,
      [env.db.name],
    );
    const existingColumns = new Set(colRows.map((r) => r.COLUMN_NAME));

    let addedColumns = 0;
    for (const [colName, definition] of APPLICATION_COLUMNS) {
      if (!existingColumns.has(colName)) {
        await connection.query(`ALTER TABLE applications ADD COLUMN \`${colName}\` ${definition}`);
        addedColumns += 1;
      }
    }

    const [idxRows] = await connection.query(
      `SELECT DISTINCT INDEX_NAME FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'applications'`,
      [env.db.name],
    );
    const existingIndexes = new Set(idxRows.map((r) => r.INDEX_NAME));

    let addedIndexes = 0;
    for (const [idxName, colName] of APPLICATION_INDEXES) {
      if (!existingIndexes.has(idxName)) {
        await connection.query(`ALTER TABLE applications ADD INDEX \`${idxName}\` (\`${colName}\`)`);
        addedIndexes += 1;
      }
    }

    const [checkRows] = await connection.query(
      `SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'applications' AND CONSTRAINT_TYPE = 'CHECK'`,
      [env.db.name],
    );
    const existingChecks = new Set(checkRows.map((r) => r.CONSTRAINT_NAME));

    let addedChecks = 0;
    for (const [checkName, expression] of APPLICATION_CHECKS) {
      if (!existingChecks.has(checkName)) {
        await connection.query(
          `ALTER TABLE applications ADD CONSTRAINT \`${checkName}\` CHECK (${expression})`,
        );
        addedChecks += 1;
      }
    }

    console.log(
      `[DB MIGRATE] Completed safely on "${env.db.name}" (added ${addedColumns} column(s), ${addedIndexes} index(es), ${addedChecks} check constraint(s)).`,
    );
  } catch (error) {
    console.error(
      `[DB MIGRATE] Migration failed on "${env.db.name}" (${error?.code || 'MIGRATION_ERROR'})`,
    );
    process.exitCode = 1;
  } finally {
    if (connection) {
      connection.release();
    }
    await closeDatabasePool().catch(() => {});
  }
};

await runMigration();
