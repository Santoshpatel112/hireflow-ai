import { NextFunction, Request, Response, Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { csrfProtection } from '../../middleware/csrf';
import { sendSuccess } from '../../utils/apiResponse';
import { AppError } from '../../utils/errors';
import {
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './notification.service';

const router = Router();
router.use(authenticate);

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await listUserNotifications(req.auth!.organizationId, req.auth!.userId);
    sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/read', csrfProtection, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const updated = await markNotificationRead(
      req.auth!.organizationId,
      req.auth!.userId,
      String(req.params.id),
    );
    if (!updated) {
      throw new AppError(404, 'NOT_FOUND', 'Notification not found');
    }
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

router.post('/read-all', csrfProtection, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await markAllNotificationsRead(req.auth!.organizationId, req.auth!.userId);
    sendSuccess(res, { updated: true });
  } catch (err) {
    next(err);
  }
});

export default router;
