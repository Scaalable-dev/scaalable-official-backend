import * as applicationService from '../services/applicationService.js';
import { sendResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * PUBLIC: POST /api/applications
 * Submits a candidate application (job-specific or general) with a public Google Drive CV URL.
 */
export const submitApplication = asyncHandler(async (req, res) => {
  const data = await applicationService.submitApplication(req.validated.body);
  return sendResponse(res, 201, 'Application submitted successfully', data);
});

/**
 * ADMIN: GET /api/applications
 * Lists candidate applications with search, filtering, sorting, and pagination.
 */
export const getApplications = asyncHandler(async (req, res) => {
  const result = await applicationService.listApplicationsForAdmin(req.validated.query);
  return sendResponse(res, 200, 'Applications retrieved successfully.', result);
});

/**
 * ADMIN: GET /api/applications/:id
 * Retrieves full details for a single application.
 */
export const getApplicationById = asyncHandler(async (req, res) => {
  const application = await applicationService.getApplicationByIdForAdmin(req.validated.params.id);
  return sendResponse(res, 200, 'Application retrieved successfully.', { application });
});

/**
 * ADMIN: PATCH /api/applications/:id/status
 * Updates an application's hiring pipeline status.
 */
export const updateApplicationStatus = asyncHandler(async (req, res) => {
  const application = await applicationService.updateApplicationStatus(
    req.validated.params.id,
    req.validated.body.status,
  );
  return sendResponse(res, 200, 'Application status updated successfully.', { application });
});

/**
 * ADMIN: POST /api/applications/:id/notes
 * Adds a private admin note to an application.
 */
export const addApplicationNote = asyncHandler(async (req, res) => {
  const note = await applicationService.addApplicationNote(
    req.validated.params.id,
    req.admin.id,
    req.validated.body.note,
  );
  return sendResponse(res, 201, 'Application note added successfully.', { note });
});

/**
 * ADMIN: GET /api/applications/:id/notes
 * Lists all private admin notes for an application.
 */
export const getApplicationNotes = asyncHandler(async (req, res) => {
  const notes = await applicationService.getApplicationNotes(req.validated.params.id);
  return sendResponse(res, 200, 'Application notes retrieved successfully.', { notes });
});
