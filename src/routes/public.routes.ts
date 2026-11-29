import { Router } from 'express';
import { eventInfo, getRegistration, health, register } from '../controllers/public.controller';
import { lookupRateLimit, registerRateLimit } from '../middleware/rateLimit';
import { photoUpload } from '../middleware/upload';
import { validate } from '../middleware/validate';
import { registerSchema, registrationIdParam, registrationLookupQuery } from '../validation/schemas';

const router = Router();

router.get('/health', health);
router.get('/event-info', eventInfo);
router.post('/register', registerRateLimit(), photoUpload('photo'), validate(registerSchema), register);
router.get(
  '/registration/:registrationId',
  lookupRateLimit,
  validate(registrationIdParam, 'params'),
  validate(registrationLookupQuery, 'query'),
  getRegistration,
);

export default router;
