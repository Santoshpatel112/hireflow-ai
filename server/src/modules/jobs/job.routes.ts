import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/authorize';
import { csrfProtection } from '../../middleware/csrf';
import { validate } from '../../middleware/validate';
import {
  archiveJobController,
  createJobController,
  getJobController,
  listJobsController,
  updateJobController,
} from './job.controller';
import { createJobSchema, updateJobSchema } from './job.validation';

const router = Router();

router.use(authenticate);

router.get('/', listJobsController);
router.get('/:id', getJobController);
router.post(
  '/',
  requireRole('ADMIN', 'RECRUITER'),
  csrfProtection,
  validate({ body: createJobSchema }),
  createJobController,
);
router.patch(
  '/:id',
  requireRole('ADMIN', 'RECRUITER'),
  csrfProtection,
  validate({ body: updateJobSchema }),
  updateJobController,
);
router.post(
  '/:id/archive',
  requireRole('ADMIN', 'RECRUITER'),
  csrfProtection,
  archiveJobController,
);

export default router;
