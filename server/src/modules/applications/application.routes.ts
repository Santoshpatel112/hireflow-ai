import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/authorize';
import { csrfProtection } from '../../middleware/csrf';
import { validate } from '../../middleware/validate';
import {
  applyToJobController,
  downloadApplicationResumeController,
  getApplicantSummaryController,
  getApplicationController,
  listApplicationsController,
  listMyApplicationsController,
  updateApplicationReviewController,
  updateApplicationStatusController,
} from './application.controller';
import {
  applyToJobSchema,
  updateApplicationReviewSchema,
  updateApplicationStatusSchema,
} from './application.validation';

const router = Router();
const resumeUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.use(authenticate);

// Applicant (USER) self-service endpoints
router.post(
  '/',
  requireRole('USER'),
  csrfProtection,
  resumeUpload.single('resume'),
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
router.patch(
  '/:id/review',
  requireRole('ADMIN'),
  csrfProtection,
  validate({ body: updateApplicationReviewSchema }),
  updateApplicationReviewController,
);

// Shared: applicant sees own, admin sees any within the organization
router.get('/:id/resume', downloadApplicationResumeController);
router.get('/:id', getApplicationController);

export default router;
