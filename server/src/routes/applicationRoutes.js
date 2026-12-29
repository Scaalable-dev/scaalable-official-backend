import { Router } from 'express';
import {
  addApplicationNote,
  downloadApplicationDocument,
  downloadApplicationResume,
  getApplicationById,
  getApplicationNotes,
  getApplications,
  submitApplication,
  updateApplicationStatus,
} from '../controllers/applicationController.js';
import { authenticateAdmin, authorizeAdmin } from '../middleware/auth.middleware.js';
import { applicationRateLimiter } from '../middleware/rateLimiter.js';
import { uploadResume } from '../middleware/uploadMiddleware.js';
import { validate } from '../middleware/validate.js';
import {
  adminApplicationListQuerySchema,
  applicationIdParamSchema,
  createApplicationNoteSchema,
  createApplicationSchema,
  updateApplicationStatusSchema,
} from '../validators/applicationValidator.js';

const router = Router();

// Public application submission (rate-limited BEFORE multipart buffering, with required resume + optional additional_document)
router.post('/', applicationRateLimiter, uploadResume, validate(createApplicationSchema), submitApplication);

// Admin-only application management & secure document downloads
router.get(
  '/',
  authenticateAdmin,
  authorizeAdmin,
  validate(adminApplicationListQuerySchema),
  getApplications,
);
router.get(
  '/:id',
  authenticateAdmin,
  authorizeAdmin,
  validate(applicationIdParamSchema),
  getApplicationById,
);
router.patch(
  '/:id/status',
  authenticateAdmin,
  authorizeAdmin,
  validate(updateApplicationStatusSchema),
  updateApplicationStatus,
);
router.post(
  '/:id/notes',
  authenticateAdmin,
  authorizeAdmin,
  validate(createApplicationNoteSchema),
  addApplicationNote,
);
router.get(
  '/:id/notes',
  authenticateAdmin,
  authorizeAdmin,
  validate(applicationIdParamSchema),
  getApplicationNotes,
);
router.get(
  '/:id/resume',
  authenticateAdmin,
  authorizeAdmin,
  validate(applicationIdParamSchema),
  downloadApplicationResume,
);
router.get(
  '/:id/document',
  authenticateAdmin,
  authorizeAdmin,
  validate(applicationIdParamSchema),
  downloadApplicationDocument,
);

export default router;
