import { Router } from 'express';
import { loginAdmin, logoutAdmin, me } from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth';
import { loginRateLimit } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import { loginSchema } from '../validation/schemas';

const router = Router();

router.post('/login', loginRateLimit(), validate(loginSchema), loginAdmin);
router.post('/logout', logoutAdmin);
router.get('/me', requireAuth, me);

export default router;
