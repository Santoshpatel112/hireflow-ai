import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { csrfProtection } from '../../middleware/csrf';
import { aiRateLimiter } from '../../middleware/rateLimiter';
import { validate } from '../../middleware/validate';
import {
  chatController,
  chatRequestSchema,
  createConversationController,
  createConversationSchema,
  deleteConversationController,
  getConversationController,
  listConversationsController,
} from './aiAgent.controller';

const router = Router();
router.use(authenticate);

router.get('/conversations', listConversationsController);
router.post(
  '/conversations',
  csrfProtection,
  validate({ body: createConversationSchema }),
  createConversationController,
);
router.get('/conversations/:id', getConversationController);
router.delete('/conversations/:id', csrfProtection, deleteConversationController);
router.post(
  '/chat',
  aiRateLimiter,
  csrfProtection,
  validate({ body: chatRequestSchema }),
  chatController,
);

export default router;
