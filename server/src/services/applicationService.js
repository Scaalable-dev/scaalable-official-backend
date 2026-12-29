import { query } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import {
  buildPaginationMeta,
  escapeLikePattern,
  parsePagination,
} from '../utils/pagination.js';
import { deleteResume, getResumeDownload } from './storageService.js';

/**
 * Valid forward hiring pipeline transitions.
 * Terminal states (REJECTED, SELECTED) cannot transition further.
 */
export const ALLOWED_STATUS_TRANSITIONS = Object.freeze({
  PENDING: Object.freeze(['UNDER_REVIEW', 'SHORTLISTED', 'REJECTED']),
  UNDER_REVIEW: Object.freeze(['SHORTLISTED', 'INTERVIEW_SCHEDULED', 'REJECTED']),
  SHORTLISTED: Object.freeze(['INTERVIEW_SCHEDULED', 'SELECTED', 'REJECTED']),
  INTERVIEW_SCHEDULED: Object.freeze(['SELECTED', 'REJECTED']),
  REJECTED: Object.freeze([]),
  SELECTED: Object.freeze([]),
});

const SORT_COLUMN_MAP = Object.freeze({
  created_at: 'a.created_at',
  updated_at: 'a.updated_at',
  name: 'a.name',
  email: 'a.email',
  status: 'a.status',
  total_experience: 'a.total_experience',
  expected_ctc: 'a.expected_ctc',
  graduation_year: 'a.graduation_year',
});

const parseStoredSkills = (rawSkills) => {
  if (Array.isArray(rawSkills)) {
    return rawSkills;
  }
  if (typeof rawSkills === 'string' && rawSkills.trim() !== '') {
    try {
      const parsed = JSON.parse(rawSkills);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

const toNullableNumber = (value) =>
  value !== null && value !== undefined ? Number(value) : null;

const formatAdminApplication = (row, includeCoverLetter = true) => {
  if (!row) {
    return null;
  }

  const formatted = {
    id: row.id,
    job_id: row.job_id ?? null,
    job_title: row.job_title ?? null,

    // Personal information (reuses `name` column as canonical full_name)
    full_name: row.name,
    name: row.name,
    email: row.email,
    phone: row.phone,
    current_location: row.current_location ?? '',

    // Social profiles
    linkedin_url: row.linkedin_url ?? null,
    github_url: row.github_url ?? null,
    portfolio_url: row.portfolio_url ?? null,

    // Professional information
    total_experience: toNullableNumber(row.total_experience) ?? 0,
    relevant_experience: toNullableNumber(row.relevant_experience) ?? 0,
    current_employment_status: row.current_employment_status ?? null,
    current_company: row.current_company ?? null,
    current_designation: row.current_designation ?? null,
    current_ctc: toNullableNumber(row.current_ctc),
    expected_ctc: toNullableNumber(row.expected_ctc) ?? 0,
    notice_period: row.notice_period ?? null,

    // Educational information
    highest_qualification: row.highest_qualification ?? '',
    specialization: row.specialization ?? '',
    college_name: row.college_name ?? '',
    graduation_year: toNullableNumber(row.graduation_year),
    cgpa_or_percentage: row.cgpa_or_percentage ?? null,

    // Skills
    skills: parseStoredSkills(row.skills),

    // Documents (never expose internal disk paths)
    has_resume: Boolean(row.resume_url),
    resume_download_url: row.resume_url ? `/api/applications/${row.id}/resume` : null,
    has_additional_document: Boolean(row.additional_document_url),
    additional_document_download_url: row.additional_document_url
      ? `/api/applications/${row.id}/document`
      : null,

    // Privacy & lifecycle
    privacy_consent: Boolean(row.privacy_consent),
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };

  if (includeCoverLetter) {
    formatted.cover_letter = row.cover_letter ?? null;
  }

  return formatted;
};

const formatNoteRow = (row) => ({
  id: row.id,
  application_id: row.application_id,
  admin_id: row.admin_id,
  admin_name: row.admin_name ?? null,
  note: row.note,
  created_at: row.created_at,
});

/**
 * PUBLIC: Submits a job-specific or general candidate application with resume
 * (and optional additional document). Deletes uploaded files if validation,
 * job checks, or DB persistence fail. Never returns file paths or PII publicly.
 */
export const submitApplication = async (
  payload,
  uploadedResume,
  uploadedAdditionalDocument = null,
) => {
  if (!uploadedResume?.storageKey) {
    if (uploadedAdditionalDocument?.storageKey) {
      await deleteResume(uploadedAdditionalDocument.storageKey).catch(() => {});
    }
    throw new ApiError(400, 'Resume file (PDF, DOC, or DOCX) is required.');
  }

  try {
    if (payload.job_id !== null) {
      const [jobRows] = await query(
        'SELECT id, status FROM jobs WHERE id = ? LIMIT 1',
        [payload.job_id],
      );

      if (!jobRows[0]) {
        throw new ApiError(404, 'The specified job does not exist.');
      }

      if (jobRows[0].status !== 'PUBLISHED') {
        throw new ApiError(400, 'Applications can only be submitted for published jobs.');
      }
    }

    const experienceSummary = `${payload.total_experience} years`;

    const [result] = await query(
      `INSERT INTO applications (
         job_id,
         name,
         email,
         phone,
         current_location,
         experience,
         total_experience,
         relevant_experience,
         current_employment_status,
         current_company,
         current_designation,
         current_ctc,
         expected_ctc,
         notice_period,
         highest_qualification,
         specialization,
         college_name,
         graduation_year,
         cgpa_or_percentage,
         skills,
         linkedin_url,
         github_url,
         portfolio_url,
         resume_url,
         additional_document_url,
         cover_letter,
         privacy_consent,
         status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
      [
        payload.job_id,
        payload.full_name,
        payload.email,
        payload.phone,
        payload.current_location,
        experienceSummary,
        payload.total_experience,
        payload.relevant_experience,
        payload.current_employment_status,
        payload.current_company ?? null,
        payload.current_designation ?? null,
        payload.current_ctc ?? null,
        payload.expected_ctc,
        payload.notice_period,
        payload.highest_qualification,
        payload.specialization,
        payload.college_name,
        payload.graduation_year,
        payload.cgpa_or_percentage ?? null,
        JSON.stringify(payload.skills),
        payload.linkedin_url ?? null,
        payload.github_url ?? null,
        payload.portfolio_url ?? null,
        uploadedResume.storageKey,
        uploadedAdditionalDocument?.storageKey ?? null,
        payload.cover_letter ?? null,
        payload.privacy_consent ? 1 : 0,
      ],
    );

    return {
      applicationId: result.insertId,
      status: 'PENDING',
    };
  } catch (error) {
    await deleteResume(uploadedResume.storageKey).catch(() => {});
    if (uploadedAdditionalDocument?.storageKey) {
      await deleteResume(uploadedAdditionalDocument.storageKey).catch(() => {});
    }

    if (error?.code === 'ER_DUP_ENTRY') {
      throw new ApiError(409, 'You have already submitted an application for this job.');
    }

    throw error;
  }
};

const ADMIN_APPLICATION_SELECT = `
  SELECT
    a.id,
    a.job_id,
    j.title AS job_title,
    a.name,
    a.email,
    a.phone,
    a.current_location,
    a.total_experience,
    a.relevant_experience,
    a.current_employment_status,
    a.current_company,
    a.current_designation,
    a.current_ctc,
    a.expected_ctc,
    a.notice_period,
    a.highest_qualification,
    a.specialization,
    a.college_name,
    a.graduation_year,
    a.cgpa_or_percentage,
    a.skills,
    a.linkedin_url,
    a.github_url,
    a.portfolio_url,
    a.resume_url,
    a.additional_document_url,
    a.cover_letter,
    a.privacy_consent,
    a.status,
    a.created_at,
    a.updated_at
  FROM applications a
  LEFT JOIN jobs j ON a.job_id = j.id
`;

/**
 * ADMIN: Lists candidate applications with search, job/status/employment/notice/date
 * filtering, sorting, and pagination. Includes all structured candidate fields.
 */
export const listApplicationsForAdmin = async (filters) => {
  const { page, limit, offset } = parsePagination(filters);

  const sortColumn = SORT_COLUMN_MAP[filters.sort_by] || 'a.created_at';
  const sortDirection = filters.sort_order === 'asc' ? 'ASC' : 'DESC';

  const conditions = [];
  const params = [];

  if (filters.search) {
    const escaped = `%${escapeLikePattern(filters.search)}%`;
    conditions.push("(a.name LIKE ? ESCAPE '\\\\' OR a.email LIKE ? ESCAPE '\\\\')");
    params.push(escaped, escaped);
  }

  if (filters.job_id === 'general') {
    conditions.push('a.job_id IS NULL');
  } else if (filters.job_id !== undefined) {
    conditions.push('a.job_id = ?');
    params.push(filters.job_id);
  }

  if (filters.status) {
    conditions.push('a.status = ?');
    params.push(filters.status);
  }

  if (filters.current_employment_status) {
    conditions.push('a.current_employment_status = ?');
    params.push(filters.current_employment_status);
  }

  if (filters.notice_period) {
    conditions.push('a.notice_period = ?');
    params.push(filters.notice_period);
  }

  if (filters.date) {
    conditions.push('DATE(a.created_at) = ?');
    params.push(filters.date);
  } else {
    if (filters.date_from) {
      conditions.push('a.created_at >= ?');
      params.push(`${filters.date_from} 00:00:00`);
    }
    if (filters.date_to) {
      conditions.push('a.created_at <= ?');
      params.push(`${filters.date_to} 23:59:59`);
    }
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countRows] = await query(
    `SELECT COUNT(*) AS total FROM applications a ${whereClause}`,
    params,
  );
  const total = Number(countRows[0]?.total || 0);

  const [rows] = await query(
    `${ADMIN_APPLICATION_SELECT}
     ${whereClause}
     ORDER BY ${sortColumn} ${sortDirection}, a.id DESC
     LIMIT ? OFFSET ?`,
    [...params, String(limit), String(offset)],
  );

  return {
    applications: rows.map((row) => formatAdminApplication(row, true)),
    pagination: buildPaginationMeta({ page, limit, total }),
  };
};

/**
 * ADMIN: Retrieves full details of a single application (without exposing filesystem paths).
 */
export const getApplicationByIdForAdmin = async (applicationId) => {
  const [rows] = await query(
    `${ADMIN_APPLICATION_SELECT}
     WHERE a.id = ?
     LIMIT 1`,
    [applicationId],
  );

  if (!rows[0]) {
    throw new ApiError(404, 'Application not found.');
  }

  return formatAdminApplication(rows[0], true);
};

/**
 * ADMIN: Updates an application's status while enforcing valid pipeline transitions.
 */
export const updateApplicationStatus = async (applicationId, nextStatus) => {
  const existing = await getApplicationByIdForAdmin(applicationId);

  if (existing.status === nextStatus) {
    throw new ApiError(400, `Application is already in ${nextStatus} status.`);
  }

  const allowedNext = ALLOWED_STATUS_TRANSITIONS[existing.status] || [];
  if (!allowedNext.includes(nextStatus)) {
    throw new ApiError(
      400,
      `Invalid status transition from ${existing.status} to ${nextStatus}.`,
    );
  }

  await query('UPDATE applications SET status = ? WHERE id = ?', [
    nextStatus,
    applicationId,
  ]);

  return getApplicationByIdForAdmin(applicationId);
};

/**
 * ADMIN: Adds a private review note to an application.
 */
export const addApplicationNote = async (applicationId, adminId, note) => {
  await getApplicationByIdForAdmin(applicationId);

  const [result] = await query(
    `INSERT INTO application_notes (application_id, admin_id, note)
     VALUES (?, ?, ?)`,
    [applicationId, adminId, note],
  );

  const [rows] = await query(
    `SELECT
       n.id,
       n.application_id,
       n.admin_id,
       ad.name AS admin_name,
       n.note,
       n.created_at
     FROM application_notes n
     LEFT JOIN admins ad ON n.admin_id = ad.id
     WHERE n.id = ?
     LIMIT 1`,
    [result.insertId],
  );

  return formatNoteRow(rows[0]);
};

/**
 * ADMIN: Lists all private notes for a specific application.
 */
export const getApplicationNotes = async (applicationId) => {
  await getApplicationByIdForAdmin(applicationId);

  const [rows] = await query(
    `SELECT
       n.id,
       n.application_id,
       n.admin_id,
       ad.name AS admin_name,
       n.note,
       n.created_at
     FROM application_notes n
     LEFT JOIN admins ad ON n.admin_id = ad.id
     WHERE n.application_id = ?
     ORDER BY n.created_at DESC, n.id DESC`,
    [applicationId],
  );

  return rows.map(formatNoteRow);
};

/**
 * ADMIN: Retrieves a secure download stream for a candidate's resume.
 */
export const getApplicationResumeDownload = async (applicationId) => {
  const [rows] = await query(
    'SELECT id, name, resume_url FROM applications WHERE id = ? LIMIT 1',
    [applicationId],
  );

  if (!rows[0]) {
    throw new ApiError(404, 'Application not found.');
  }

  if (!rows[0].resume_url) {
    throw new ApiError(404, 'No resume is attached to this application.');
  }

  return getResumeDownload(rows[0].resume_url, rows[0].name, 'resume');
};

/**
 * ADMIN: Retrieves a secure download stream for a candidate's optional additional document.
 */
export const getApplicationDocumentDownload = async (applicationId) => {
  const [rows] = await query(
    'SELECT id, name, additional_document_url FROM applications WHERE id = ? LIMIT 1',
    [applicationId],
  );

  if (!rows[0]) {
    throw new ApiError(404, 'Application not found.');
  }

  if (!rows[0].additional_document_url) {
    throw new ApiError(404, 'No additional document is attached to this application.');
  }

  return getResumeDownload(rows[0].additional_document_url, rows[0].name, 'document');
};
