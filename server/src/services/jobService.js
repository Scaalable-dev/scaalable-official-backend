import { pool, query } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import {
  buildPaginationMeta,
  escapeLikePattern,
  parsePagination,
} from '../utils/pagination.js';

const PUBLIC_JOB_COLUMNS = [
  'id',
  'title',
  'department',
  'description',
  'requirements',
  'responsibilities',
  'location',
  'employment_type',
  'experience',
  'salary_min',
  'salary_max',
  'deadline',
  'status',
  'created_at',
  'updated_at',
].join(', ');

const ADMIN_JOB_COLUMNS = `admin_id, ${PUBLIC_JOB_COLUMNS}`;

const SORT_COLUMN_MAP = Object.freeze({
  created_at: 'created_at',
  updated_at: 'updated_at',
  title: 'title',
  deadline: 'deadline',
  salary_min: 'salary_min',
  salary_max: 'salary_max',
  department: 'department',
  location: 'location',
});

const UPDATABLE_COLUMNS = Object.freeze([
  'title',
  'department',
  'description',
  'requirements',
  'responsibilities',
  'location',
  'employment_type',
  'experience',
  'salary_min',
  'salary_max',
  'deadline',
  'status',
]);

const formatJobRow = (row, includeAdminId = false) => {
  if (!row) {
    return null;
  }

  const formatted = {
    id: row.id,
    title: row.title,
    department: row.department,
    description: row.description,
    requirements: row.requirements ?? null,
    responsibilities: row.responsibilities ?? null,
    location: row.location,
    employment_type: row.employment_type,
    experience: row.experience ?? null,
    salary_min: row.salary_min !== null && row.salary_min !== undefined ? Number(row.salary_min) : null,
    salary_max: row.salary_max !== null && row.salary_max !== undefined ? Number(row.salary_max) : null,
    deadline: row.deadline ?? null,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };

  if (includeAdminId) {
    return { id: formatted.id, admin_id: row.admin_id, ...formatted };
  }

  return formatted;
};

const buildFilterClauses = ({
  search,
  department,
  location,
  employment_type: employmentType,
  status,
  forcePublishedOnly = false,
}) => {
  const conditions = [];
  const params = [];

  if (forcePublishedOnly) {
    conditions.push('status = ?');
    params.push('PUBLISHED');
  } else if (status) {
    conditions.push('status = ?');
    params.push(status);
  }

  if (search) {
    conditions.push("title LIKE ? ESCAPE '\\\\'");
    params.push(`%${escapeLikePattern(search)}%`);
  }

  if (department) {
    conditions.push('department = ?');
    params.push(department);
  }

  if (location) {
    conditions.push('location = ?');
    params.push(location);
  }

  if (employmentType) {
    conditions.push('employment_type = ?');
    params.push(employmentType);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return { whereClause, params };
};

const listJobsInternal = async ({
  filters,
  columns,
  includeAdminId,
  forcePublishedOnly,
}) => {
  const { page, limit, offset } = parsePagination(filters);

  const sortColumn = SORT_COLUMN_MAP[filters.sort_by] || 'created_at';
  const sortDirection = filters.sort_order === 'asc' ? 'ASC' : 'DESC';

  const { whereClause, params } = buildFilterClauses({
    ...filters,
    forcePublishedOnly,
  });

  const [countRows] = await query(
    `SELECT COUNT(*) AS total FROM jobs ${whereClause}`,
    params,
  );
  const total = Number(countRows[0]?.total || 0);

  const [rows] = await query(
    `SELECT ${columns}
     FROM jobs
     ${whereClause}
     ORDER BY ${sortColumn} ${sortDirection}, id DESC
     LIMIT ? OFFSET ?`,
    [...params, String(limit), String(offset)],
  );

  return {
    jobs: rows.map((row) => formatJobRow(row, includeAdminId)),
    pagination: buildPaginationMeta({ page, limit, total }),
  };
};

/**
 * PUBLIC: Lists PUBLISHED jobs with search, filtering, sorting, and pagination.
 */
export const listPublishedJobs = (filters) =>
  listJobsInternal({
    filters,
    columns: PUBLIC_JOB_COLUMNS,
    includeAdminId: false,
    forcePublishedOnly: true,
  });

/**
 * PUBLIC: Retrieves a single PUBLISHED job by ID.
 * Draft and closed jobs return 404 to prevent leaking unpublished postings.
 */
export const getPublishedJobById = async (jobId) => {
  const [rows] = await query(
    `SELECT ${PUBLIC_JOB_COLUMNS}
     FROM jobs
     WHERE id = ? AND status = 'PUBLISHED'
     LIMIT 1`,
    [jobId],
  );

  if (!rows[0]) {
    throw new ApiError(404, 'Job not found.');
  }

  return formatJobRow(rows[0], false);
};

/**
 * ADMIN: Lists all jobs (DRAFT, PUBLISHED, CLOSED) with search, filtering, sorting, and pagination.
 */
export const listAllJobsForAdmin = (filters) =>
  listJobsInternal({
    filters,
    columns: ADMIN_JOB_COLUMNS,
    includeAdminId: true,
    forcePublishedOnly: false,
  });

/**
 * ADMIN: Retrieves any job by ID regardless of status.
 */
export const getJobByIdForAdmin = async (jobId) => {
  const [rows] = await query(
    `SELECT ${ADMIN_JOB_COLUMNS}
     FROM jobs
     WHERE id = ?
     LIMIT 1`,
    [jobId],
  );

  if (!rows[0]) {
    throw new ApiError(404, 'Job not found.');
  }

  return formatJobRow(rows[0], true);
};

/**
 * ADMIN: Creates a new job posting linked to the authenticated administrator.
 */
export const createJob = async (adminId, payload) => {
  const [result] = await query(
    `INSERT INTO jobs (
       admin_id,
       title,
       department,
       description,
       requirements,
       responsibilities,
       location,
       employment_type,
       experience,
       salary_min,
       salary_max,
       deadline,
       status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      adminId,
      payload.title,
      payload.department,
      payload.description,
      payload.requirements ?? null,
      payload.responsibilities ?? null,
      payload.location,
      payload.employment_type ?? 'FULL_TIME',
      payload.experience ?? null,
      payload.salary_min ?? null,
      payload.salary_max ?? null,
      payload.deadline ?? null,
      payload.status ?? 'DRAFT',
    ],
  );

  return getJobByIdForAdmin(result.insertId);
};

/**
 * ADMIN: Updates an existing job posting using parameterized queries.
 */
export const updateJob = async (jobId, updates) => {
  const existingJob = await getJobByIdForAdmin(jobId);

  const nextSalaryMin =
    updates.salary_min !== undefined ? updates.salary_min : existingJob.salary_min;
  const nextSalaryMax =
    updates.salary_max !== undefined ? updates.salary_max : existingJob.salary_max;

  if (
    nextSalaryMin !== null &&
    nextSalaryMax !== null &&
    Number(nextSalaryMax) < Number(nextSalaryMin)
  ) {
    throw new ApiError(400, 'Maximum salary must be greater than or equal to minimum salary.');
  }

  const setClauses = [];
  const params = [];

  for (const column of UPDATABLE_COLUMNS) {
    if (updates[column] !== undefined) {
      setClauses.push(`${column} = ?`);
      params.push(updates[column]);
    }
  }

  if (setClauses.length === 0) {
    return existingJob;
  }

  params.push(jobId);

  await query(`UPDATE jobs SET ${setClauses.join(', ')} WHERE id = ?`, params);

  return getJobByIdForAdmin(jobId);
};

/**
 * ADMIN: Publishes a DRAFT job.
 */
export const publishJob = async (jobId) => {
  const existingJob = await getJobByIdForAdmin(jobId);

  if (existingJob.status === 'PUBLISHED') {
    throw new ApiError(400, 'Job is already published.');
  }

  if (existingJob.status !== 'DRAFT') {
    throw new ApiError(400, 'Only draft jobs can be published.');
  }

  await query("UPDATE jobs SET status = 'PUBLISHED' WHERE id = ?", [jobId]);

  return getJobByIdForAdmin(jobId);
};

/**
 * ADMIN: Closes a PUBLISHED job.
 */
export const closeJob = async (jobId) => {
  const existingJob = await getJobByIdForAdmin(jobId);

  if (existingJob.status === 'CLOSED') {
    throw new ApiError(400, 'Job is already closed.');
  }

  if (existingJob.status !== 'PUBLISHED') {
    throw new ApiError(400, 'Only published jobs can be closed.');
  }

  await query("UPDATE jobs SET status = 'CLOSED' WHERE id = ?", [jobId]);

  return getJobByIdForAdmin(jobId);
};

/**
 * ADMIN: Deletes a job while preserving associated applications (setting their job_id to NULL).
 */
export const deleteJob = async (jobId) => {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      'SELECT id FROM jobs WHERE id = ? LIMIT 1',
      [jobId],
    );

    if (!rows[0]) {
      throw new ApiError(404, 'Job not found.');
    }

    const [updateResult] = await connection.execute(
      'UPDATE applications SET job_id = NULL WHERE job_id = ?',
      [jobId],
    );

    await connection.execute('DELETE FROM jobs WHERE id = ?', [jobId]);

    await connection.commit();

    return {
      deletedJobId: jobId,
      preservedApplications: Number(updateResult?.affectedRows || 0),
    };
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
};
