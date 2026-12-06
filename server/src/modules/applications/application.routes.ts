import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/authorize';
import { csrfProtection } from '../../middleware/csrf';
import { validate } from '../../middleware/validate';
import {
  applyToJobController,
  getApplicantSummaryController,
  getApplicationController,
  listApplicationsController,
  listMyApplicationsController,
  updateApplicationStatusController,
} from './application.controller';
import {
  applyToJobSchema,
  updateApplicationStatusSchema,
} from './application.validation';

const router = Router();

router.use(authenticate);

// Applicant (USER) self-service endpoints
router.post(
  '/',
  requireRole('USER'),
  csrfProtection,
  validate({ body: applyToJobSchema }),
  applyToJobController,
);
router.get('/mine', requireRole('USER'), listMyApplicationsController);
router.get('/summary', requireRole('USER'), getApplicantSummaryController);

// Administrator review endpoints
router.get('/', requireRole('ADMIN'), listApplicationsController);
router.patch(
  '/:id/status',
  requireRole('ADMIN'),
  csrfProtection,
  validate({ body: updateApplicationStatusSchema }),
  updateApplicationStatusController,
);

// Shared: applicant sees own, admin sees any within the organization
router.get('/:id', getApplicationController);

export default router;
