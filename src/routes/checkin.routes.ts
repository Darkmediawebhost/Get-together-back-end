import { Router } from 'express';
import { confirm, reset, search, verify } from '../controllers/checkin.controller';
import { requireAuth, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { checkInTokenSchema, resetCheckInSchema, searchQuery, verifyTokenSchema } from '../validation/schemas';

const router = Router();

const staff = [requireAuth, requireRoles('superadmin', 'admin', 'scanner')] as const;

router.post('/verify', ...staff, validate(verifyTokenSchema), verify);
router.post('/confirm', ...staff, validate(checkInTokenSchema), confirm);
router.post('/reset', requireAuth, requireRoles('superadmin'), validate(resetCheckInSchema), reset);
router.get('/search', ...staff, validate(searchQuery, 'query'), search);

export default router;
