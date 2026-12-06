import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/authorize';
import { csrfProtection } from '../../middleware/csrf';
import { validate } from '../../middleware/validate';
import {
  confirmCsvController,
  confirmSchema,
  downloadMessySampleCsvController,
  downloadSampleCsvController,
  exportCsvReportController,
  listImportsController,
  previewCsvController,
  previewSchema,
  uploadCsvController,
} from './csvImport.controller';

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const router = Router();
router.use(authenticate, requireRole('ADMIN', 'RECRUITER'));

router.get('/', listImportsController);
router.get('/sample', downloadSampleCsvController);
router.get('/sample-messy', downloadMessySampleCsvController);
router.get('/:id/report', exportCsvReportController);
router.post('/upload', csrfProtection, csvUpload.single('file'), uploadCsvController);
router.post('/:id/preview', csrfProtection, validate({ body: previewSchema }), previewCsvController);
router.post('/:id/confirm', csrfProtection, validate({ body: confirmSchema }), confirmCsvController);

export default router;
