import { Router } from 'express';
import { create, list, remove, update } from '../controllers/admin-user.controller';
import { requireAuth, requireRoles } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { createAdminSchema, idParam, updateAdminSchema } from '../validation/schemas';

const router = Router();

router.use(requireAuth, requireRoles('superadmin'));
router.get('/', list);
router.post('/', validate(createAdminSchema), create);
router.patch('/:id', validate(idParam, 'params'), validate(updateAdminSchema), update);
router.delete('/:id', validate(idParam, 'params'), remove);

export default router;
