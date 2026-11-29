import { Router } from 'express';
import {
  approve,
  exportParticipants,
  list,
  remove,
  stats,
  update,
  view,
  reject,
} from '../controllers/participant.controller';
import { requireAuth, requireRoles } from '../middleware/auth';
import { exportRateLimit } from '../middleware/rateLimit';
import { photoUpload } from '../middleware/upload';
import { validate } from '../middleware/validate';
import { exportQuery, idParam, listParticipantsQuery, updateParticipantSchema } from '../validation/schemas';

const router = Router();

router.use(requireAuth, requireRoles('superadmin', 'admin'));
router.get('/stats', stats);
router.get('/export', exportRateLimit, validate(exportQuery, 'query'), exportParticipants);
router.get('/', validate(listParticipantsQuery, 'query'), list);
router.get('/:id', validate(idParam, 'params'), view);
router.patch(
  '/:id',
  validate(idParam, 'params'),
  photoUpload('photo'),
  validate(updateParticipantSchema),
  update,
);
router.post('/:id/approve', validate(idParam, 'params'), approve);
router.post('/:id/reject', validate(idParam, 'params'), reject);
router.delete('/:id', validate(idParam, 'params'), remove);

export default router;
