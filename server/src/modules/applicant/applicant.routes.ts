import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/authorize';
import { csrfProtection } from '../../middleware/csrf';
import { validate } from '../../middleware/validate';
import {
  downloadResumeController,
  getProfileController,
  listSavedJobsController,
  saveJobController,
  unsaveJobController,
  updateProfileController,
  uploadResumeController,
} from './applicant.controller';
import { saveJobSchema, updateApplicantProfileSchema } from './applicant.validation';

const resumeUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const router = Router();
router.use(authenticate, requireRole('USER'));

router.get('/profile', getProfileController);
router.patch(
  '/profile',
  csrfProtection,
  validate({ body: updateApplicantProfileSchema }),
  updateProfileController,
);

router.post('/resume', csrfProtection, resumeUpload.single('file'), uploadResumeController);
router.get('/resume', downloadResumeController);

router.get('/saved-jobs', listSavedJobsController);
router.post('/saved-jobs', csrfProtection, validate({ body: saveJobSchema }), saveJobController);
router.delete('/saved-jobs/:jobId', csrfProtection, unsaveJobController);

export default router;
