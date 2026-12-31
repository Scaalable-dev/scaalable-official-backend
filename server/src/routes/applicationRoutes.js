import { Router } from 'express';
import {
  addApplicationNote,
  getApplicationById,
  getApplicationNotes,
  getApplications,
  submitApplication,
  updateApplicationStatus,
} from '../controllers/applicationController.js';
import { authenticateAdmin, authorizeAdmin } from '../middleware/auth.middleware.js';
import { applicationRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import {
  adminApplicationListQuerySchema,
  applicationIdParamSchema,
  createApplicationNoteSchema,
  createApplicationSchema,
  updateApplicationStatusSchema,
} from '../validators/applicationValidator.js';

const router = Router();

// Public application submission (rate-limited JSON payload with public Google Drive CV URL)
router.post('/', applicationRateLimiter, validate(createApplicationSchema), submitApplication);

// Admin-only application management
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

export default router;
