import { Router } from 'express';
import { checkApiHealth, checkDatabaseHealth } from '../controllers/health.controller.js';

const router = Router();

router.get('/', checkApiHealth);
router.get('/db', checkDatabaseHealth);

export default router;
