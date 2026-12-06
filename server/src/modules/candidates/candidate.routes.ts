import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/authorize';
import { csrfProtection } from '../../middleware/csrf';
import { validate } from '../../middleware/validate';
import {
  addNoteController,
  archiveCandidateController,
  createCandidateController,
  downloadResumeController,
  getCandidateController,
  listCandidatesController,
  updateCandidateController,
  uploadResumeController,
} from './candidate.controller';
import {
  addNoteSchema,
  createCandidateSchema,
  updateCandidateSchema,
} from './candidate.validation';

const resumeUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const router = Router();

router.use(authenticate, requireRole('ADMIN'));

router.get('/', listCandidatesController);
router.get('/:id', getCandidateController);
router.get('/:id/resume', downloadResumeController);

router.post(
  '/',
  requireRole('ADMIN'),
  csrfProtection,
  validate({ body: createCandidateSchema }),
  createCandidateController,
);
router.patch(
  '/:id',
  requireRole('ADMIN'),
  csrfProtection,
  validate({ body: updateCandidateSchema }),
  updateCandidateController,
);
router.post(
  '/:id/archive',
  requireRole('ADMIN'),
  csrfProtection,
  archiveCandidateController,
);
router.post(
  '/:id/notes',
  requireRole('ADMIN'),
  csrfProtection,
  validate({ body: addNoteSchema }),
  addNoteController,
);
router.post(
  '/:id/resume',
  requireRole('ADMIN'),
  csrfProtection,
  resumeUpload.single('file'),
  uploadResumeController,
);

export default router;
