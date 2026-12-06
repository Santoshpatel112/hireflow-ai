import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/authorize';
import { csrfProtection } from '../../middleware/csrf';
import { validate } from '../../middleware/validate';
import {
  createUserController,
  listHiringManagersController,
  listUsersController,
  updateUserController,
} from './user.controller';
import { createUserSchema, updateUserSchema } from './user.validation';

const router = Router();

router.use(authenticate);

router.get('/hiring-managers', requireRole('ADMIN'), listHiringManagersController);
router.get('/', requireRole('ADMIN'), listUsersController);
router.post('/', requireRole('ADMIN'), csrfProtection, validate({ body: createUserSchema }), createUserController);
router.patch('/:id', requireRole('ADMIN'), csrfProtection, validate({ body: updateUserSchema }), updateUserController);

export default router;
