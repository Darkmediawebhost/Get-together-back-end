import { Router } from 'express';
import { createJob, downloadJob, jobStatus, listJobs, singlePdf } from '../controllers/badge.controller';
import { requireAuth, requireRoles } from '../middleware/auth';
import { badgeJobRateLimit } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import { badgeJobSchema, jobIdParam, listJobsQuery, participantIdParam, singleBadgeQuery } from '../validation/schemas';

const router = Router();

router.use(requireAuth, requireRoles('superadmin', 'admin'));
router.post('/jobs', badgeJobRateLimit, validate(badgeJobSchema), createJob);
router.get('/jobs', validate(listJobsQuery, 'query'), listJobs);
router.get('/jobs/:jobId', validate(jobIdParam, 'params'), jobStatus);
router.get('/jobs/:jobId/download', validate(jobIdParam, 'params'), downloadJob);
router.get(
  '/:participantId/pdf',
  validate(participantIdParam, 'params'),
  validate(singleBadgeQuery, 'query'),
  singlePdf,
);

export default router;
