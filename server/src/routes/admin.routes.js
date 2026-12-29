import { Router } from 'express';
import { getCurrentAdmin, login, logout } from '../controllers/auth.controller.js';
import { authenticateAdmin, authorizeAdmin } from '../middleware/auth.middleware.js';
import { loginRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import { loginSchema } from '../validators/auth.validator.js';

const router = Router();

// Note: There is intentionally NO public admin registration route.
// Administrator creation is restricted to the one-time CLI setup script (npm run admin:setup).

router.post('/login', loginRateLimiter, validate(loginSchema), login);
router.post('/logout', logout);
router.get('/me', authenticateAdmin, authorizeAdmin, getCurrentAdmin);

export default router;
