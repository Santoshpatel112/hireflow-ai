import { NextFunction, Request, Response, Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/authorize';
import { sendSuccess } from '../../utils/apiResponse';
import { listAuditLogs } from './auditLog.service';

const querySchema = z.object({
  action: z.string().trim().optional(),
  entityType: z.string().trim().optional(),
  actorId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const router = Router();
router.use(authenticate, requireRole('ADMIN', 'RECRUITER'));

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = querySchema.parse(req.query);
    const result = await listAuditLogs({
      organizationId: req.auth!.organizationId,
      ...query,
    });
    sendSuccess(res, result.items, 200, result.meta);
  } catch (err) {
    next(err);
  }
});

export default router;
