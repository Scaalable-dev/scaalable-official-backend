import { Router } from 'express';
import adminRoutes from './admin.routes.js';
import applicationRoutes from './applicationRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';
import healthRoutes from './health.routes.js';
import jobRoutes from './jobRoutes.js';
import queryRoutes from './queryRoutes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/admin/dashboard', dashboardRoutes);
router.use('/admin', adminRoutes);
router.use('/jobs', jobRoutes);
router.use('/applications', applicationRoutes);
router.use('/queries', queryRoutes);

export default router;
