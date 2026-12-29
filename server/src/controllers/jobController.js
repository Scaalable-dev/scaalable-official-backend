import * as jobService from '../services/jobService.js';
import { sendResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * PUBLIC: GET /api/jobs
 * Lists published jobs with search, filtering, sorting, and pagination.
 */
export const getPublishedJobs = asyncHandler(async (req, res) => {
  const result = await jobService.listPublishedJobs(req.validated.query);
  return sendResponse(res, 200, 'Published jobs retrieved successfully.', result);
});

/**
 * PUBLIC: GET /api/jobs/:id
 * Retrieves details for a single published job.
 */
export const getPublishedJobById = asyncHandler(async (req, res) => {
  const job = await jobService.getPublishedJobById(req.validated.params.id);
  return sendResponse(res, 200, 'Job retrieved successfully.', { job });
});

/**
 * ADMIN: POST /api/jobs
 * Creates a new job posting.
 */
export const createJob = asyncHandler(async (req, res) => {
  const job = await jobService.createJob(req.admin.id, req.validated.body);
  return sendResponse(res, 201, 'Job created successfully.', { job });
});

/**
 * ADMIN: GET /api/jobs/admin/all
 * Lists all jobs (any status) with search, filtering, sorting, and pagination.
 */
export const getAllJobsForAdmin = asyncHandler(async (req, res) => {
  const result = await jobService.listAllJobsForAdmin(req.validated.query);
  return sendResponse(res, 200, 'Jobs retrieved successfully.', result);
});

/**
 * ADMIN: GET /api/jobs/admin/:id
 * Retrieves full job details for any status.
 */
export const getJobByIdForAdmin = asyncHandler(async (req, res) => {
  const job = await jobService.getJobByIdForAdmin(req.validated.params.id);
  return sendResponse(res, 200, 'Job retrieved successfully.', { job });
});

/**
 * ADMIN: PUT /api/jobs/:id
 * Updates an existing job posting.
 */
export const updateJob = asyncHandler(async (req, res) => {
  const job = await jobService.updateJob(req.validated.params.id, req.validated.body);
  return sendResponse(res, 200, 'Job updated successfully.', { job });
});

/**
 * ADMIN: PATCH /api/jobs/:id/publish
 * Publishes a draft job.
 */
export const publishJob = asyncHandler(async (req, res) => {
  const job = await jobService.publishJob(req.validated.params.id);
  return sendResponse(res, 200, 'Job published successfully.', { job });
});

/**
 * ADMIN: PATCH /api/jobs/:id/close
 * Closes a published job.
 */
export const closeJob = asyncHandler(async (req, res) => {
  const job = await jobService.closeJob(req.validated.params.id);
  return sendResponse(res, 200, 'Job closed successfully.', { job });
});

/**
 * ADMIN: DELETE /api/jobs/:id
 * Deletes a job while preserving associated candidate applications (job_id = NULL).
 */
export const deleteJob = asyncHandler(async (req, res) => {
  const result = await jobService.deleteJob(req.validated.params.id);
  return sendResponse(res, 200, 'Job deleted successfully.', result);
});
