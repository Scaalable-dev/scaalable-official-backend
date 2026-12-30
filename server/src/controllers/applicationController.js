import * as applicationService from '../services/applicationService.js';
import { sendResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const streamPrivateFile = (res, next, { stream, contentType, size, downloadFilename }) => {
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${downloadFilename}"`);
  res.setHeader('Content-Length', String(size));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');

  stream.on('error', (streamError) => next(streamError));
  stream.pipe(res);
};

/**
 * PUBLIC: POST /api/applications
 * Submits a candidate application (job-specific or general) with resume upload.
 */
export const submitApplication = asyncHandler(async (req, res) => {
  const data = await applicationService.submitApplication(
    req.validated.body,
    req.uploadedResume,
    req.uploadedAdditionalDocument,
  );
  res.locals.applicationSaved = true;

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

/**
 * ADMIN: GET /api/applications/:id/resume
 * Streams the candidate's private resume securely to an authenticated admin.
 */
export const downloadApplicationResume = asyncHandler(async (req, res, next) => {
  const fileDownload = await applicationService.getApplicationResumeDownload(
    req.validated.params.id,
  );
  streamPrivateFile(res, next, fileDownload);
});

/**
 * ADMIN: GET /api/applications/:id/document
 * Streams the candidate's optional additional document securely to an authenticated admin.
 */
export const downloadApplicationDocument = asyncHandler(async (req, res, next) => {
  const fileDownload = await applicationService.getApplicationDocumentDownload(
    req.validated.params.id,
  );
  streamPrivateFile(res, next, fileDownload);
});
