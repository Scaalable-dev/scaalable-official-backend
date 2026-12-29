import { Router } from 'express';
import {
  deleteQuery,
  getQueries,
  getQueryById,
  submitQuery,
  updateQueryStatus,
} from '../controllers/queryController.js';
import { authenticateAdmin, authorizeAdmin } from '../middleware/auth.middleware.js';
import { queryRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import {
  adminQueryListSchema,
  createQuerySchema,
  queryIdParamSchema,
  updateQueryStatusSchema,
} from '../validators/queryValidator.js';

const router = Router();

// Public contact form submission (rate-limited & Zod-validated)
router.post('/', queryRateLimiter, validate(createQuerySchema), submitQuery);

// Admin-only query management endpoints
router.get(
  '/',
  authenticateAdmin,
  authorizeAdmin,
  validate(adminQueryListSchema),
  getQueries,
);
router.get(
  '/:id',
  authenticateAdmin,
  authorizeAdmin,
  validate(queryIdParamSchema),
  getQueryById,
);
router.patch(
  '/:id/status',
  authenticateAdmin,
  authorizeAdmin,
  validate(updateQueryStatusSchema),
  updateQueryStatus,
);
router.delete(
  '/:id',
  authenticateAdmin,
  authorizeAdmin,
  validate(queryIdParamSchema),
  deleteQuery,
);

export default router;
