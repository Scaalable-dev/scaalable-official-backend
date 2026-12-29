import { Router } from 'express';
import {
  closeJob,
  createJob,
  deleteJob,
  getAllJobsForAdmin,
  getJobByIdForAdmin,
  getPublishedJobById,
  getPublishedJobs,
  publishJob,
  updateJob,
} from '../controllers/jobController.js';
import { authenticateAdmin, authorizeAdmin } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.js';
import {
  adminJobListQuerySchema,
  createJobSchema,
  jobIdParamSchema,
  publicJobListQuerySchema,
  updateJobSchema,
} from '../validators/jobValidator.js';

const router = Router();

// Admin read routes (registered BEFORE public GET /:id to avoid path collision)
router.get(
  '/admin/all',
  authenticateAdmin,
  authorizeAdmin,
  validate(adminJobListQuerySchema),
  getAllJobsForAdmin,
);
router.get(
  '/admin/:id',
  authenticateAdmin,
  authorizeAdmin,
  validate(jobIdParamSchema),
  getJobByIdForAdmin,
);

// Public read routes (strictly PUBLISHED jobs only)
router.get('/', validate(publicJobListQuerySchema), getPublishedJobs);
router.get('/:id', validate(jobIdParamSchema), getPublishedJobById);

// Admin write & lifecycle routes
router.post('/', authenticateAdmin, authorizeAdmin, validate(createJobSchema), createJob);
router.put('/:id', authenticateAdmin, authorizeAdmin, validate(updateJobSchema), updateJob);
router.patch('/:id/publish', authenticateAdmin, authorizeAdmin, validate(jobIdParamSchema), publishJob);
router.patch('/:id/close', authenticateAdmin, authorizeAdmin, validate(jobIdParamSchema), closeJob);
router.delete('/:id', authenticateAdmin, authorizeAdmin, validate(jobIdParamSchema), deleteJob);

export default router;
