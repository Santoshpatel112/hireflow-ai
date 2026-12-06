import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/authorize';
import { csrfProtection } from '../../middleware/csrf';
import { validate } from '../../middleware/validate';
import {
  approveActionController,
  listApprovalsController,
  rejectActionController,
  reviewActionSchema,
} from './approval.controller';

const router = Router();
router.use(authenticate);

router.get('/', listApprovalsController);
router.post(
  '/:id/approve',
  requireRole('ADMIN', 'RECRUITER', 'HIRING_MANAGER'),
  csrfProtection,
  validate({ body: reviewActionSchema }),
  approveActionController,
);
router.post(
  '/:id/reject',
  requireRole('ADMIN', 'RECRUITER', 'HIRING_MANAGER'),
  csrfProtection,
  validate({ body: reviewActionSchema }),
  rejectActionController,
);

export default router;
