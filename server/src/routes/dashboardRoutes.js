import { Router } from 'express';
import { getDashboardStats } from '../controllers/dashboardController.js';
import { authenticateAdmin, authorizeAdmin } from '../middleware/auth.middleware.js';

const router = Router();

router.get('/', authenticateAdmin, authorizeAdmin, getDashboardStats);

export default router;
