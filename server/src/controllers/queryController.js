import * as queryService from '../services/queryService.js';
import { sendResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * PUBLIC: POST /api/queries
 * Submits a new public contact query.
 */
export const submitQuery = asyncHandler(async (req, res) => {
  const created = await queryService.submitQuery(req.validated.body);
  return sendResponse(res, 201, 'Contact query submitted successfully.', { query: created });
});

/**
 * ADMIN: GET /api/queries
 * Lists contact queries with search, filtering, sorting, and pagination.
 */
export const getQueries = asyncHandler(async (req, res) => {
  const result = await queryService.listQueriesForAdmin(req.validated.query);
  return sendResponse(res, 200, 'Contact queries retrieved successfully.', result);
});

/**
 * ADMIN: GET /api/queries/:id
 * Retrieves a single contact query by ID.
 */
export const getQueryById = asyncHandler(async (req, res) => {
  const item = await queryService.getQueryByIdForAdmin(req.validated.params.id);
  return sendResponse(res, 200, 'Contact query retrieved successfully.', { query: item });
});

/**
 * ADMIN: PATCH /api/queries/:id/status
 * Updates the status of a contact query.
 */
export const updateQueryStatus = asyncHandler(async (req, res) => {
  const updated = await queryService.updateQueryStatus(
    req.validated.params.id,
    req.validated.body.status,
  );
  return sendResponse(res, 200, 'Contact query status updated successfully.', { query: updated });
});

/**
 * ADMIN: DELETE /api/queries/:id
 * Deletes a contact query by ID.
 */
export const deleteQuery = asyncHandler(async (req, res) => {
  const result = await queryService.deleteQuery(req.validated.params.id);
  return sendResponse(res, 200, 'Contact query deleted successfully.', result);
});
