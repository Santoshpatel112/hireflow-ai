import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/authorize';
import { csrfProtection } from '../../middleware/csrf';
import { validate } from '../../middleware/validate';
import {
  deleteDocumentController,
  downloadDocumentController,
  getDocumentController,
  listDocumentsController,
  reindexDocumentController,
  searchDocumentsController,
  searchDocumentsSchema,
  uploadDocumentController,
} from './document.controller';

const docUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const router = Router();
router.use(authenticate, requireRole('ADMIN'));

router.get('/', listDocumentsController);
router.get('/:id', getDocumentController);
router.get('/:id/download', downloadDocumentController);
router.post('/search', csrfProtection, validate({ body: searchDocumentsSchema }), searchDocumentsController);

router.post(
  '/',
  requireRole('ADMIN'),
  csrfProtection,
  docUpload.single('file'),
  uploadDocumentController,
);
router.post(
  '/:id/reindex',
  requireRole('ADMIN'),
  csrfProtection,
  reindexDocumentController,
);
router.delete(
  '/:id',
  requireRole('ADMIN'),
  csrfProtection,
  deleteDocumentController,
);

export default router;
