import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { csrfProtection } from '../../middleware/csrf';
import { authRateLimiter } from '../../middleware/rateLimiter';
import { validate } from '../../middleware/validate';
import {
  loginController,
  logoutController,
  meController,
  registerController,
} from './auth.controller';
import { loginSchema, registerSchema } from './auth.validation';

const router = Router();

router.post('/register', authRateLimiter, validate({ body: registerSchema }), registerController);
router.post('/login', authRateLimiter, validate({ body: loginSchema }), loginController);
router.post('/logout', authenticate, csrfProtection, logoutController);
router.get('/me', authenticate, meController);

export default router;
