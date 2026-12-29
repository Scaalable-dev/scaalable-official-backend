import { query } from '../config/db.js';
import { ApiError } from '../utils/ApiError.js';
import {
  buildPaginationMeta,
  escapeLikePattern,
  parsePagination,
} from '../utils/pagination.js';

export const ALLOWED_QUERY_STATUS_TRANSITIONS = Object.freeze({
  NEW: Object.freeze(['IN_PROGRESS', 'RESOLVED', 'CLOSED']),
  IN_PROGRESS: Object.freeze(['RESOLVED', 'CLOSED']),
  RESOLVED: Object.freeze(['IN_PROGRESS', 'CLOSED']),
  CLOSED: Object.freeze([]),
});

const SORT_COLUMN_MAP = Object.freeze({
  created_at: 'created_at',
  updated_at: 'updated_at',
  name: 'name',
  email: 'email',
  subject: 'subject',
  status: 'status',
});

const formatQueryRow = (row) => {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    subject: row.subject,
    message: row.message,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
};

/**
 * PUBLIC: Persists a new contact query with status NEW.
 * Returns only a minimal confirmation without exposing internal details.
 */
export const submitQuery = async ({ name, email, subject, message }) => {
  const [result] = await query(
    `INSERT INTO queries (name, email, subject, message, status)
     VALUES (?, ?, ?, ?, 'NEW')`,
    [name, email, subject, message],
  );

  return {
    id: result.insertId,
    status: 'NEW',
    submitted_at: new Date().toISOString(),
  };
};

/**
 * ADMIN: Lists contact queries with search (name/email/subject), dedicated name & email
 * filters, status/date filters, sorting, and pagination.
 */
export const listQueriesForAdmin = async (filters) => {
  const { page, limit, offset } = parsePagination(filters);

  const sortColumn = SORT_COLUMN_MAP[filters.sort_by] || 'created_at';
  const sortDirection = filters.sort_order === 'asc' ? 'ASC' : 'DESC';

  const conditions = [];
  const params = [];

  if (filters.search) {
    const pattern = `%${escapeLikePattern(filters.search)}%`;
    conditions.push(
      "(name LIKE ? ESCAPE '\\\\' OR email LIKE ? ESCAPE '\\\\' OR subject LIKE ? ESCAPE '\\\\')",
    );
    params.push(pattern, pattern, pattern);
  }

  if (filters.name) {
    conditions.push("name LIKE ? ESCAPE '\\\\'");
    params.push(`%${escapeLikePattern(filters.name)}%`);
  }

  if (filters.email) {
    conditions.push("email LIKE ? ESCAPE '\\\\'");
    params.push(`%${escapeLikePattern(filters.email)}%`);
  }

  if (filters.status) {
    conditions.push('status = ?');
    params.push(filters.status);
  }

  if (filters.date) {
    conditions.push('DATE(created_at) = ?');
    params.push(filters.date);
  } else {
    if (filters.date_from) {
      conditions.push('created_at >= ?');
      params.push(`${filters.date_from} 00:00:00`);
    }
    if (filters.date_to) {
      conditions.push('created_at <= ?');
      params.push(`${filters.date_to} 23:59:59`);
    }
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countRows] = await query(
    `SELECT COUNT(*) AS total FROM queries ${whereClause}`,
    params,
  );
  const total = Number(countRows[0]?.total || 0);

  const [rows] = await query(
    `SELECT id, name, email, subject, message, status, created_at, updated_at
     FROM queries
     ${whereClause}
     ORDER BY ${sortColumn} ${sortDirection}, id DESC
     LIMIT ? OFFSET ?`,
    [...params, String(limit), String(offset)],
  );

  return {
    queries: rows.map(formatQueryRow),
    pagination: buildPaginationMeta({ page, limit, total }),
  };
};

/**
 * ADMIN: Retrieves details for a single contact query.
 */
export const getQueryByIdForAdmin = async (queryId) => {
  const [rows] = await query(
    `SELECT id, name, email, subject, message, status, created_at, updated_at
     FROM queries
     WHERE id = ?
     LIMIT 1`,
    [queryId],
  );

  if (!rows[0]) {
    throw new ApiError(404, 'Contact query not found.');
  }

  return formatQueryRow(rows[0]);
};

/**
 * ADMIN: Updates the status of a contact query while validating transitions.
 */
export const updateQueryStatus = async (queryId, nextStatus) => {
  const existing = await getQueryByIdForAdmin(queryId);

  if (existing.status === nextStatus) {
    throw new ApiError(400, `Contact query is already in ${nextStatus} status.`);
  }

  const allowedNext = ALLOWED_QUERY_STATUS_TRANSITIONS[existing.status] || [];
  if (!allowedNext.includes(nextStatus)) {
    throw new ApiError(
      400,
      `Invalid status transition from ${existing.status} to ${nextStatus}.`,
    );
  }

  await query('UPDATE queries SET status = ? WHERE id = ?', [nextStatus, queryId]);

  return getQueryByIdForAdmin(queryId);
};

/**
 * ADMIN: Permanently deletes a contact query by ID.
 */
export const deleteQuery = async (queryId) => {
  const [result] = await query('DELETE FROM queries WHERE id = ?', [queryId]);

  if (!result || Number(result.affectedRows) === 0) {
    throw new ApiError(404, 'Contact query not found.');
  }

  return { deletedQueryId: queryId };
};
