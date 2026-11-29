import { Router } from 'express';
import { patchSettings, viewSettings } from '../controllers/settings.controller';
import { requireAuth, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { updateSettingsSchema } from '../validation/schemas';

const router = Router();

router.use(requireAuth, requireRoles('superadmin', 'admin'));
router.get('/', viewSettings);
router.patch('/', validate(updateSettingsSchema), patchSettings);

export default router;
