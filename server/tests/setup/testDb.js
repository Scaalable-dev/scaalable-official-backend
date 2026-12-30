import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { closeDatabasePool, pool } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { deleteResume } from '../../src/services/storageService.js';
import { signAdminToken } from '../../src/utils/jwt.js';
import { hashPassword } from '../../src/utils/password.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const schemaPath = path.resolve(__dirname, '../../database/schema.sql');
const SAFE_IDENTIFIER_REGEX = /^[a-zA-Z0-9_]+$/;

let mode = null; // 'mysql' | 'memory'
let originalExecute = null;
let originalGetConnection = null;

// In-memory relational store used only when local MySQL is unavailable and TEST_DB_REQUIRED !== 'true'
const memoryStore = {
  admins: [],
  jobs: [],
  applications: [],
  queries: [],
  application_notes: [],
  seq: { admins: 1, jobs: 1, applications: 1, queries: 1, application_notes: 1 },
  uploadedKeys: new Set(),
};

const assertSafeTestEnvironment = () => {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Refusing to run test DB operations when NODE_ENV !== "test".');
  }

  if (!env.db.name || !env.db.name.endsWith('_test') || !SAFE_IDENTIFIER_REGEX.test(env.db.name)) {
    throw new Error(
      `Refusing to run destructive test cleanup against non-test database "${env.db.name}". ` +
        'TEST_DB_NAME must end with "_test".',
    );
  }
};

const clearMemoryStore = () => {
  memoryStore.admins.length = 0;
  memoryStore.jobs.length = 0;
  memoryStore.applications.length = 0;
  memoryStore.queries.length = 0;
  memoryStore.application_notes.length = 0;
  memoryStore.seq = { admins: 1, jobs: 1, applications: 1, queries: 1, application_notes: 1 };
};

const unescapeLike = (raw) =>
  String(raw)
    .replace(/^%|%$/g, '')
    .replace(/\\([%_\\])/g, '$1')
    .toLowerCase();

const sortBySql = (list, sql, aliasPrefix = '') => {
  const re = aliasPrefix
    ? new RegExp(`ORDER BY\\s+${aliasPrefix}\\.([a-z_]+)\\s+(ASC|DESC)`, 'i')
    : /ORDER BY\s+([a-z_]+)\s+(ASC|DESC)/i;
  const match = sql.match(re);
  if (!match) return list;
  const [, field, dir] = match;
  const mult = dir.toUpperCase() === 'ASC' ? 1 : -1;
  return [...list].sort((a, b) => {
    const av = a[field];
    const bv = b[field];
    if (av === bv) return b.id - a.id;
    if (av === null || av === undefined) return 1;
    if (bv === null || bv === undefined) return -1;
    return av > bv ? mult : -mult;
  });
};

const filterJobsMemory = (sql, params) => {
  let list = [...memoryStore.jobs];
  let idx = 0;
  if (/status = 'PUBLISHED'/i.test(sql)) {
    list = list.filter((j) => j.status === 'PUBLISHED');
  } else if (/status = \?/i.test(sql)) {
    const status = params[idx++];
    list = list.filter((j) => j.status === status);
  }
  if (/title LIKE \?/i.test(sql)) {
    const p = unescapeLike(params[idx++]);
    list = list.filter((j) => j.title.toLowerCase().includes(p));
  }
  if (/department = \?/i.test(sql)) {
    const d = params[idx++];
    list = list.filter((j) => j.department === d);
  }
  if (/location = \?/i.test(sql)) {
    const l = params[idx++];
    list = list.filter((j) => j.location === l);
  }
  if (/employment_type = \?/i.test(sql)) {
    const e = params[idx++];
    list = list.filter((j) => j.employment_type === e);
  }
  list = sortBySql(list, sql);
  if (/LIMIT \? OFFSET \?/i.test(sql)) {
    const limit = Number(params[idx++]);
    const offset = Number(params[idx++]);
    list = list.slice(offset, offset + limit);
  }
  return list;
};

const filterApplicationsMemory = (sql, params) => {
  let list = memoryStore.applications.map((a) => {
    const job = memoryStore.jobs.find((j) => j.id === a.job_id);
    return { ...a, job_title: job ? job.title : null };
  });
  let idx = 0;
  if (/a\.name LIKE \? ESCAPE/i.test(sql)) {
    const p = unescapeLike(params[idx++]);
    idx += 1;
    list = list.filter(
      (a) => a.name.toLowerCase().includes(p) || a.email.toLowerCase().includes(p),
    );
  }
  if (/a\.job_id IS NULL/i.test(sql)) {
    list = list.filter((a) => a.job_id === null);
  } else if (/a\.job_id = \?/i.test(sql)) {
    const jid = Number(params[idx++]);
    list = list.filter((a) => a.job_id === jid);
  }
  if (/a\.status = \?/i.test(sql)) {
    const s = params[idx++];
    list = list.filter((a) => a.status === s);
  }
  if (/a\.current_employment_status = \?/i.test(sql)) {
    const es = params[idx++];
    list = list.filter((a) => a.current_employment_status === es);
  }
  if (/a\.notice_period = \?/i.test(sql)) {
    const np = params[idx++];
    list = list.filter((a) => a.notice_period === np);
  }
  if (/DATE\(a\.created_at\) = \?/i.test(sql)) {
    const d = params[idx++];
    list = list.filter((a) => a.created_at.toISOString().slice(0, 10) === d);
  } else {
    if (/a\.created_at >= \?/i.test(sql)) {
      const from = new Date(`${String(params[idx++]).replace(' ', 'T')}Z`);
      list = list.filter((a) => a.created_at >= from);
    }
    if (/a\.created_at <= \?/i.test(sql)) {
      const to = new Date(`${String(params[idx++]).replace(' ', 'T')}Z`);
      list = list.filter((a) => a.created_at <= to);
    }
  }
  list = sortBySql(list, sql, 'a');
  if (/LIMIT \? OFFSET \?/i.test(sql)) {
    const limit = Number(params[idx++]);
    const offset = Number(params[idx++]);
    list = list.slice(offset, offset + limit);
  }
  return list;
};

const filterQueriesMemory = (sql, params) => {
  let list = [...memoryStore.queries];
  let idx = 0;
  if (/name LIKE \? ESCAPE '\\\\' OR email LIKE \? ESCAPE '\\\\' OR subject LIKE/i.test(sql)) {
    const p = unescapeLike(params[idx++]);
    idx += 2;
    list = list.filter(
      (q) =>
        q.name.toLowerCase().includes(p) ||
        q.email.toLowerCase().includes(p) ||
        q.subject.toLowerCase().includes(p),
    );
  }
  if (/(?:WHERE|AND)\s+name LIKE \?/i.test(sql)) {
    const p = unescapeLike(params[idx++]);
    list = list.filter((q) => q.name.toLowerCase().includes(p));
  }
  if (/(?:WHERE|AND)\s+email LIKE \?/i.test(sql)) {
    const p = unescapeLike(params[idx++]);
    list = list.filter((q) => q.email.toLowerCase().includes(p));
  }
  if (/status = \?/i.test(sql)) {
    const s = params[idx++];
    list = list.filter((q) => q.status === s);
  }
  if (/DATE\(created_at\) = \?/i.test(sql)) {
    const d = params[idx++];
    list = list.filter((q) => q.created_at.toISOString().slice(0, 10) === d);
  } else {
    if (/created_at >= \?/i.test(sql)) {
      const from = new Date(`${String(params[idx++]).replace(' ', 'T')}Z`);
      list = list.filter((q) => q.created_at >= from);
    }
    if (/created_at <= \?/i.test(sql)) {
      const to = new Date(`${String(params[idx++]).replace(' ', 'T')}Z`);
      list = list.filter((q) => q.created_at <= to);
    }
  }
  list = sortBySql(list, sql);
  if (/LIMIT \? OFFSET \?/i.test(sql)) {
    const limit = Number(params[idx++]);
    const offset = Number(params[idx++]);
    list = list.slice(offset, offset + limit);
  }
  return list;
};

const countBy = (arr, field, value) => arr.filter((i) => i[field] === value).length;

const memoryExecute = async (sql, params = []) => {
  const trimmed = sql.trim();

  // --- ADMINS ---
  if (/^INSERT INTO admins/i.test(trimmed)) {
    const [name, email, password_hash, role = 'ADMIN', is_active = 1] = params;
    if (memoryStore.admins.some((a) => a.email === email)) {
      const err = new Error('Duplicate email');
      err.code = 'ER_DUP_ENTRY';
      throw err;
    }
    const now = new Date();
    const row = {
      id: memoryStore.seq.admins++,
      name,
      email,
      password_hash,
      role,
      is_active,
      created_at: now,
      updated_at: now,
    };
    memoryStore.admins.push(row);
    return [{ insertId: row.id, affectedRows: 1 }, []];
  }
  if (/FROM admins\s+WHERE email = \?/i.test(trimmed)) {
    const found = memoryStore.admins.find((a) => a.email === params[0]);
    return [found ? [{ ...found }] : [], []];
  }
  if (/FROM admins\s+WHERE id = \?/i.test(trimmed)) {
    const found = memoryStore.admins.find((a) => a.id === Number(params[0]));
    if (!found) return [[], []];
    const { password_hash: _omitted, ...safeRow } = found;
    return [[safeRow], []];
  }

  // --- DASHBOARD AGGREGATIONS ---
  if (/COUNT\(\*\) AS total[\s\S]*AS published[\s\S]*FROM jobs/i.test(trimmed)) {
    return [
      [
        {
          total: memoryStore.jobs.length,
          published: countBy(memoryStore.jobs, 'status', 'PUBLISHED'),
          draft: countBy(memoryStore.jobs, 'status', 'DRAFT'),
          closed: countBy(memoryStore.jobs, 'status', 'CLOSED'),
        },
      ],
      [],
    ];
  }
  if (/COUNT\(\*\) AS total[\s\S]*AS pending[\s\S]*FROM applications/i.test(trimmed)) {
    return [
      [
        {
          total: memoryStore.applications.length,
          pending: countBy(memoryStore.applications, 'status', 'PENDING'),
          under_review: countBy(memoryStore.applications, 'status', 'UNDER_REVIEW'),
          shortlisted: countBy(memoryStore.applications, 'status', 'SHORTLISTED'),
          interview_scheduled: countBy(memoryStore.applications, 'status', 'INTERVIEW_SCHEDULED'),
          rejected: countBy(memoryStore.applications, 'status', 'REJECTED'),
          selected: countBy(memoryStore.applications, 'status', 'SELECTED'),
        },
      ],
      [],
    ];
  }
  if (/COUNT\(\*\) AS total[\s\S]*AS new_count[\s\S]*FROM queries/i.test(trimmed)) {
    return [
      [
        {
          total: memoryStore.queries.length,
          new_count: countBy(memoryStore.queries, 'status', 'NEW'),
          in_progress: countBy(memoryStore.queries, 'status', 'IN_PROGRESS'),
          resolved: countBy(memoryStore.queries, 'status', 'RESOLVED'),
          closed: countBy(memoryStore.queries, 'status', 'CLOSED'),
        },
      ],
      [],
    ];
  }

  // --- DASHBOARD RECENT 5 ---
  if (/FROM applications a[\s\S]*LIMIT 5$/i.test(trimmed)) {
    const recent = [...memoryStore.applications]
      .sort((a, b) => b.created_at - a.created_at || b.id - a.id)
      .slice(0, 5)
      .map((a) => {
        const job = memoryStore.jobs.find((j) => j.id === a.job_id);
        return {
          id: a.id,
          job_id: a.job_id,
          job_title: job ? job.title : null,
          name: a.name,
          email: a.email,
          status: a.status,
          has_resume: a.resume_url ? 1 : 0,
          created_at: a.created_at,
        };
      });
    return [recent, []];
  }
  if (/FROM queries[\s\S]*LIMIT 5$/i.test(trimmed)) {
    const recent = [...memoryStore.queries]
      .sort((a, b) => b.created_at - a.created_at || b.id - a.id)
      .slice(0, 5)
      .map(({ id, name, email, subject, status, created_at }) => ({
        id,
        name,
        email,
        subject,
        status,
        created_at,
      }));
    return [recent, []];
  }
  if (/FROM jobs[\s\S]*WHERE status = 'PUBLISHED'[\s\S]*LIMIT 5$/i.test(trimmed)) {
    const recent = memoryStore.jobs
      .filter((j) => j.status === 'PUBLISHED')
      .sort((a, b) => b.created_at - a.created_at || b.id - a.id)
      .slice(0, 5)
      .map(({ id, title, department, location, employment_type, status, deadline, created_at }) => ({
        id,
        title,
        department,
        location,
        employment_type,
        status,
        deadline,
        created_at,
      }));
    return [recent, []];
  }

  // --- JOBS ---
  if (/^INSERT INTO jobs/i.test(trimmed)) {
    const now = new Date(Date.now() + memoryStore.seq.jobs * 1000);
    const job = {
      id: memoryStore.seq.jobs++,
      admin_id: params[0],
      title: params[1],
      department: params[2],
      description: params[3],
      requirements: params[4],
      responsibilities: params[5],
      location: params[6],
      employment_type: params[7],
      experience: params[8],
      salary_min: params[9],
      salary_max: params[10],
      deadline: params[11],
      status: params[12],
      created_at: now,
      updated_at: now,
    };
    memoryStore.jobs.push(job);
    return [{ insertId: job.id, affectedRows: 1 }, []];
  }
  if (/^SELECT COUNT\(\*\) AS total FROM jobs/i.test(trimmed)) {
    return [[{ total: filterJobsMemory(trimmed, params).length }], []];
  }
  if (/^SELECT\b[\s\S]*FROM jobs\s+WHERE id = \?/i.test(trimmed)) {
    const id = Number(params[0]);
    const publishedOnly = /status = 'PUBLISHED'/i.test(trimmed);
    const found = memoryStore.jobs.find(
      (j) => j.id === id && (!publishedOnly || j.status === 'PUBLISHED'),
    );
    return [found ? [{ ...found }] : [], []];
  }
  if (/^SELECT\b[\s\S]*FROM jobs/i.test(trimmed)) {
    return [filterJobsMemory(trimmed, params).map((j) => ({ ...j })), []];
  }
  if (/UPDATE jobs SET status = 'PUBLISHED' WHERE id = \?/i.test(trimmed)) {
    const job = memoryStore.jobs.find((j) => j.id === Number(params[0]));
    if (job) {
      job.status = 'PUBLISHED';
      job.updated_at = new Date();
    }
    return [{ affectedRows: job ? 1 : 0 }, []];
  }
  if (/UPDATE jobs SET status = 'CLOSED' WHERE id = \?/i.test(trimmed)) {
    const job = memoryStore.jobs.find((j) => j.id === Number(params[0]));
    if (job) {
      job.status = 'CLOSED';
      job.updated_at = new Date();
    }
    return [{ affectedRows: job ? 1 : 0 }, []];
  }
  if (/^UPDATE jobs SET /i.test(trimmed)) {
    const id = Number(params[params.length - 1]);
    const job = memoryStore.jobs.find((j) => j.id === id);
    if (job) {
      const setPart = trimmed.match(/^UPDATE jobs SET (.+) WHERE id = \?/i)[1];
      const cols = setPart.split(',').map((part) => part.trim().split('=')[0].trim());
      cols.forEach((col, index) => {
        job[col] = params[index];
      });
      job.updated_at = new Date();
    }
    return [{ affectedRows: job ? 1 : 0 }, []];
  }
  if (/UPDATE applications SET job_id = NULL WHERE job_id = \?/i.test(trimmed)) {
    const id = Number(params[0]);
    let affected = 0;
    for (const appRow of memoryStore.applications) {
      if (appRow.job_id === id) {
        appRow.job_id = null;
        affected += 1;
      }
    }
    return [{ affectedRows: affected }, []];
  }
  if (/DELETE FROM jobs WHERE id = \?/i.test(trimmed)) {
    const idx = memoryStore.jobs.findIndex((j) => j.id === Number(params[0]));
    if (idx !== -1) {
      memoryStore.jobs.splice(idx, 1);
      return [{ affectedRows: 1 }, []];
    }
    return [{ affectedRows: 0 }, []];
  }

  // --- APPLICATIONS & NOTES ---
  if (/^INSERT INTO applications/i.test(trimmed)) {
    const colMatch = trimmed.match(/\(([\s\S]*?)\)\s*VALUES/i);
    const cols = colMatch
      ? colMatch[1].split(',').map((c) => c.trim().replace(/`/g, ''))
      : [];

    const record = {};
    cols.forEach((col, i) => {
      if (i < params.length) {
        record[col] = params[i];
      }
    });

    const job_id = record.job_id ?? null;
    const email = record.email;
    if (
      job_id !== null &&
      memoryStore.applications.some((a) => a.job_id === job_id && a.email === email)
    ) {
      const dupErr = new Error('Duplicate entry');
      dupErr.code = 'ER_DUP_ENTRY';
      throw dupErr;
    }

    const now = new Date(Date.now() + memoryStore.seq.applications * 1000);
    const row = {
      id: memoryStore.seq.applications++,
      job_id,
      name: record.name ?? '',
      email,
      phone: record.phone ?? '',
      current_location: record.current_location ?? '',
      experience: record.experience ?? null,
      total_experience: record.total_experience ?? 0,
      relevant_experience: record.relevant_experience ?? 0,
      current_employment_status: record.current_employment_status ?? 'UNEMPLOYED',
      current_company: record.current_company ?? null,
      current_designation: record.current_designation ?? null,
      current_ctc: record.current_ctc ?? null,
      expected_ctc: record.expected_ctc ?? 0,
      notice_period: record.notice_period ?? 'IMMEDIATE',
      highest_qualification: record.highest_qualification ?? '',
      specialization: record.specialization ?? '',
      college_name: record.college_name ?? '',
      graduation_year: record.graduation_year ?? 2000,
      cgpa_or_percentage: record.cgpa_or_percentage ?? null,
      skills: record.skills ?? null,
      linkedin_url: record.linkedin_url ?? null,
      github_url: record.github_url ?? null,
      portfolio_url: record.portfolio_url ?? null,
      resume_url: record.resume_url ?? '',
      additional_document_url: record.additional_document_url ?? null,
      cover_letter: record.cover_letter ?? null,
      privacy_consent: record.privacy_consent ?? 0,
      status: 'PENDING',
      created_at: now,
      updated_at: now,
    };
    memoryStore.applications.push(row);
    if (row.resume_url) memoryStore.uploadedKeys.add(row.resume_url);
    if (row.additional_document_url) memoryStore.uploadedKeys.add(row.additional_document_url);
    return [{ insertId: row.id, affectedRows: 1 }, []];
  }
  if (/^SELECT COUNT\(\*\) AS total FROM applications/i.test(trimmed)) {
    return [[{ total: filterApplicationsMemory(trimmed, params).length }], []];
  }
  if (/SELECT id, name, resume_url FROM applications WHERE id = \?/i.test(trimmed)) {
    const found = memoryStore.applications.find((a) => a.id === Number(params[0]));
    return [found ? [{ id: found.id, name: found.name, resume_url: found.resume_url }] : [], []];
  }
  if (/SELECT id, name, additional_document_url FROM applications WHERE id = \?/i.test(trimmed)) {
    const found = memoryStore.applications.find((a) => a.id === Number(params[0]));
    return [
      found
        ? [{ id: found.id, name: found.name, additional_document_url: found.additional_document_url }]
        : [],
      [],
    ];
  }
  if (/^SELECT\b[\s\S]*FROM applications WHERE id = \?/i.test(trimmed)) {
    const found = memoryStore.applications.find((a) => a.id === Number(params[0]));
    return [found ? [{ ...found }] : [], []];
  }
  if (/FROM applications a[\s\S]*WHERE a\.id = \?/i.test(trimmed)) {
    const found = memoryStore.applications.find((a) => a.id === Number(params[0]));
    if (!found) return [[], []];
    const job = memoryStore.jobs.find((j) => j.id === found.job_id);
    return [[{ ...found, job_title: job ? job.title : null }], []];
  }
  if (/^SELECT\b[\s\S]*FROM applications a/i.test(trimmed)) {
    return [filterApplicationsMemory(trimmed, params), []];
  }
  if (/UPDATE applications SET status = \? WHERE id = \?/i.test(trimmed)) {
    const [nextStatus, id] = params;
    const found = memoryStore.applications.find((a) => a.id === Number(id));
    if (found) {
      found.status = nextStatus;
      found.updated_at = new Date();
    }
    return [{ affectedRows: found ? 1 : 0 }, []];
  }
  if (/^INSERT INTO application_notes/i.test(trimmed)) {
    const [application_id, admin_id, note] = params;
    const row = {
      id: memoryStore.seq.application_notes++,
      application_id,
      admin_id,
      note,
      created_at: new Date(),
    };
    memoryStore.application_notes.push(row);
    return [{ insertId: row.id, affectedRows: 1 }, []];
  }
  if (/FROM application_notes n[\s\S]*WHERE n\.id = \?/i.test(trimmed)) {
    const found = memoryStore.application_notes.find((n) => n.id === Number(params[0]));
    if (!found) return [[], []];
    const admin = memoryStore.admins.find((a) => a.id === found.admin_id);
    return [[{ ...found, admin_name: admin ? admin.name : null }], []];
  }
  if (/FROM application_notes n[\s\S]*WHERE n\.application_id = \?/i.test(trimmed)) {
    const appId = Number(params[0]);
    const list = memoryStore.application_notes
      .filter((n) => n.application_id === appId)
      .sort((a, b) => b.id - a.id)
      .map((n) => {
        const admin = memoryStore.admins.find((a) => a.id === n.admin_id);
        return { ...n, admin_name: admin ? admin.name : null };
      });
    return [list, []];
  }

  // --- QUERIES ---
  if (/^INSERT INTO queries/i.test(trimmed)) {
    const [name, email, subject, message] = params;
    const now = new Date(Date.now() + memoryStore.seq.queries * 1000);
    const row = {
      id: memoryStore.seq.queries++,
      name,
      email,
      subject,
      message,
      status: 'NEW',
      created_at: now,
      updated_at: now,
    };
    memoryStore.queries.push(row);
    return [{ insertId: row.id, affectedRows: 1 }, []];
  }
  if (/^SELECT COUNT\(\*\) AS total FROM queries/i.test(trimmed)) {
    return [[{ total: filterQueriesMemory(trimmed, params).length }], []];
  }
  if (/^SELECT\b[\s\S]*FROM queries\s+WHERE id = \?/i.test(trimmed)) {
    const found = memoryStore.queries.find((q) => q.id === Number(params[0]));
    return [found ? [{ ...found }] : [], []];
  }
  if (/^SELECT\b[\s\S]*FROM queries/i.test(trimmed)) {
    return [filterQueriesMemory(trimmed, params).map((q) => ({ ...q })), []];
  }
  if (/UPDATE queries SET status = \? WHERE id = \?/i.test(trimmed)) {
    const [nextStatus, id] = params;
    const found = memoryStore.queries.find((q) => q.id === Number(id));
    if (found) {
      found.status = nextStatus;
      found.updated_at = new Date();
    }
    return [{ affectedRows: found ? 1 : 0 }, []];
  }
  if (/DELETE FROM queries WHERE id = \?/i.test(trimmed)) {
    const idx = memoryStore.queries.findIndex((q) => q.id === Number(params[0]));
    if (idx !== -1) {
      memoryStore.queries.splice(idx, 1);
      return [{ affectedRows: 1 }, []];
    }
    return [{ affectedRows: 0 }, []];
  }

  throw new Error(`[TEST_DB_MEMORY] Unhandled SQL query in memory adapter: ${trimmed}`);
};

/**
 * Initializes the isolated test database (career_management_test).
 * Uses real MySQL when available; falls back to isolated in-memory adapter
 * only when TEST_DB_REQUIRED !== 'true' and local MySQL is unreachable.
 */
export const initTestDatabase = async () => {
  assertSafeTestEnvironment();

  if (mode) {
    return mode;
  }

  let setupConn;
  try {
    setupConn = await mysql.createConnection({
      host: env.db.host,
      port: env.db.port,
      user: env.db.user,
      password: env.db.password,
      connectTimeout: 2000,
      allowPublicKeyRetrieval: env.db.allowPublicKeyRetrieval,
      multipleStatements: true,
    });

    await setupConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${env.db.name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await setupConn.changeUser({ database: env.db.name });
    const schemaSql = await fsp.readFile(schemaPath, 'utf8');
    await setupConn.query(schemaSql);
    mode = 'mysql';
    return mode;
  } catch (error) {
    if (process.env.TEST_DB_REQUIRED === 'true') {
      throw new Error(
        `MySQL test database "${env.db.name}" is required but unreachable (${error?.code || error.message}).`,
      );
    }

    originalExecute = pool.execute.bind(pool);
    originalGetConnection = pool.getConnection.bind(pool);
    pool.execute = memoryExecute;
    pool.getConnection = async () => ({
      beginTransaction: async () => {},
      commit: async () => {},
      rollback: async () => {},
      release: () => {},
      query: async () => [[{ health_check: 1 }], []],
      execute: memoryExecute,
    });
    mode = 'memory';
    return mode;
  } finally {
    if (setupConn) {
      await setupConn.end().catch(() => {});
    }
  }
};

export const cleanupTestResumes = async () => {
  if (mode === 'mysql') {
    try {
      const [rows] = await pool.execute(
        'SELECT resume_url, additional_document_url FROM applications',
      );
      for (const row of rows) {
        if (row.resume_url) await deleteResume(row.resume_url);
        if (row.additional_document_url) await deleteResume(row.additional_document_url);
      }
    } catch {
      // ignore if table empty
    }
  } else {
    for (const key of memoryStore.uploadedKeys) {
      await deleteResume(key);
    }
    memoryStore.uploadedKeys.clear();
  }
};

/**
 * Cleans all tables in the isolated test database (never touches production DB).
 */
export const resetTestDatabase = async () => {
  assertSafeTestEnvironment();
  await cleanupTestResumes();

  if (mode === 'mysql') {
    const conn = await pool.getConnection();
    try {
      await conn.query('DELETE FROM application_notes');
      await conn.query('DELETE FROM applications');
      await conn.query('DELETE FROM jobs');
      await conn.query('DELETE FROM queries');
      await conn.query('DELETE FROM admins');
      await conn.query('ALTER TABLE application_notes AUTO_INCREMENT = 1');
      await conn.query('ALTER TABLE applications AUTO_INCREMENT = 1');
      await conn.query('ALTER TABLE jobs AUTO_INCREMENT = 1');
      await conn.query('ALTER TABLE queries AUTO_INCREMENT = 1');
      await conn.query('ALTER TABLE admins AUTO_INCREMENT = 1');
    } finally {
      conn.release();
    }
  } else {
    clearMemoryStore();
  }
};

export const teardownTestDatabase = async () => {
  await cleanupTestResumes();
  if (originalExecute) {
    pool.execute = originalExecute;
    originalExecute = null;
  }
  if (originalGetConnection) {
    pool.getConnection = originalGetConnection;
    originalGetConnection = null;
  }
  mode = null;
  await closeDatabasePool();
};

export const seedAdmin = async ({
  name = 'Test Administrator',
  email = 'admin@career.test',
  password = 'AdminPassword!2026',
  role = 'ADMIN',
  isActive = 1,
} = {}) => {
  const passwordHash = await hashPassword(password);
  const [result] = await pool.execute(
    `INSERT INTO admins (name, email, password_hash, role, is_active)
     VALUES (?, ?, ?, ?, ?)`,
    [name, email.toLowerCase(), passwordHash, role, isActive],
  );

  return {
    id: result.insertId,
    name,
    email: email.toLowerCase(),
    password,
    passwordHash,
    role,
    isActive: Boolean(isActive),
  };
};

export const createAuthCookieForAdmin = (admin) => {
  const token = signAdminToken({
    id: admin.id,
    email: admin.email,
    role: admin.role,
  });
  return `${env.auth.cookieName}=${token}`;
};

export const getTestDbMode = () => mode;
