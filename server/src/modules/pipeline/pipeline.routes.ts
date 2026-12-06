import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/authorize';
import { csrfProtection } from '../../middleware/csrf';
import { validate } from '../../middleware/validate';
import { changeStageController, getPipelineController } from './pipeline.controller';
import { stageTransitionSchema } from './pipeline.validation';

const router = Router();

router.use(authenticate);

router.get('/', getPipelineController);
router.patch(
  '/candidates/:id/stage',
  requireRole('ADMIN', 'RECRUITER', 'HIRING_MANAGER'),
  csrfProtection,
  validate({ body: stageTransitionSchema }),
  changeStageController,
);

export default router;
