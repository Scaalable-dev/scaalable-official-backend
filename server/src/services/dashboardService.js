import { query } from '../config/db.js';

const toSafeCount = (value) => Number(value || 0);

/**
 * Fetches aggregated dashboard statistics and recent records across
 * jobs, candidate applications, and contact queries in parallel.
 * Uses single-pass conditional aggregations and safe column projections.
 */
export const getDashboardStats = async () => {
  const [
    [jobStatsRows],
    [applicationStatsRows],
    [queryStatsRows],
    [recentApplicationRows],
    [recentQueryRows],
    [recentJobRows],
  ] = await Promise.all([
    query(
      `SELECT
         COUNT(*) AS total,
         COALESCE(SUM(CASE WHEN status = 'PUBLISHED' THEN 1 ELSE 0 END), 0) AS published,
         COALESCE(SUM(CASE WHEN status = 'DRAFT' THEN 1 ELSE 0 END), 0) AS draft,
         COALESCE(SUM(CASE WHEN status = 'CLOSED' THEN 1 ELSE 0 END), 0) AS closed
       FROM jobs`,
    ),
    query(
      `SELECT
         COUNT(*) AS total,
         COALESCE(SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END), 0) AS pending,
         COALESCE(SUM(CASE WHEN status = 'UNDER_REVIEW' THEN 1 ELSE 0 END), 0) AS under_review,
         COALESCE(SUM(CASE WHEN status = 'SHORTLISTED' THEN 1 ELSE 0 END), 0) AS shortlisted,
         COALESCE(SUM(CASE WHEN status = 'INTERVIEW_SCHEDULED' THEN 1 ELSE 0 END), 0) AS interview_scheduled,
         COALESCE(SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END), 0) AS rejected,
         COALESCE(SUM(CASE WHEN status = 'SELECTED' THEN 1 ELSE 0 END), 0) AS selected
       FROM applications`,
    ),
    query(
      `SELECT
         COUNT(*) AS total,
         COALESCE(SUM(CASE WHEN status = 'NEW' THEN 1 ELSE 0 END), 0) AS new_count,
         COALESCE(SUM(CASE WHEN status = 'IN_PROGRESS' THEN 1 ELSE 0 END), 0) AS in_progress,
         COALESCE(SUM(CASE WHEN status = 'RESOLVED' THEN 1 ELSE 0 END), 0) AS resolved,
         COALESCE(SUM(CASE WHEN status = 'CLOSED' THEN 1 ELSE 0 END), 0) AS closed
       FROM queries`,
    ),
    query(
      `SELECT
         a.id,
         a.job_id,
         j.title AS job_title,
         a.name,
         a.email,
         a.status,
         CASE WHEN a.resume_url IS NOT NULL AND a.resume_url <> '' THEN 1 ELSE 0 END AS has_resume,
         a.created_at
       FROM applications a
       LEFT JOIN jobs j ON a.job_id = j.id
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT 5`,
    ),
    query(
      `SELECT id, name, email, subject, status, created_at
       FROM queries
       ORDER BY created_at DESC, id DESC
       LIMIT 5`,
    ),
    query(
      `SELECT id, title, department, location, employment_type, status, deadline, created_at
       FROM jobs
       WHERE status = 'PUBLISHED'
       ORDER BY created_at DESC, id DESC
       LIMIT 5`,
    ),
  ]);

  const jobStats = jobStatsRows[0] || {};
  const appStats = applicationStatsRows[0] || {};
  const queryStats = queryStatsRows[0] || {};

  return {
    jobs: {
      total: toSafeCount(jobStats.total),
      published: toSafeCount(jobStats.published),
      draft: toSafeCount(jobStats.draft),
      closed: toSafeCount(jobStats.closed),
    },
    applications: {
      total: toSafeCount(appStats.total),
      pending: toSafeCount(appStats.pending),
      underReview: toSafeCount(appStats.under_review),
      shortlisted: toSafeCount(appStats.shortlisted),
      interviewScheduled: toSafeCount(appStats.interview_scheduled),
      rejected: toSafeCount(appStats.rejected),
      selected: toSafeCount(appStats.selected),
    },
    queries: {
      total: toSafeCount(queryStats.total),
      new: toSafeCount(queryStats.new_count),
      inProgress: toSafeCount(queryStats.in_progress),
      resolved: toSafeCount(queryStats.resolved),
      closed: toSafeCount(queryStats.closed),
    },
    recentApplications: recentApplicationRows.map((row) => ({
      id: row.id,
      job_id: row.job_id ?? null,
      job_title: row.job_title ?? null,
      name: row.name,
      email: row.email,
      status: row.status,
      has_resume: Boolean(row.has_resume),
      resume_download_url: row.has_resume ? `/api/applications/${row.id}/resume` : null,
      created_at: row.created_at,
    })),
    recentQueries: recentQueryRows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      subject: row.subject,
      status: row.status,
      created_at: row.created_at,
    })),
    recentJobs: recentJobRows.map((row) => ({
      id: row.id,
      title: row.title,
      department: row.department,
      location: row.location,
      employment_type: row.employment_type,
      status: row.status,
      deadline: row.deadline ?? null,
      created_at: row.created_at,
    })),
  };
};
