import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { sendSuccess } from '../../utils/apiResponse';
import {
  approvePendingAction,
  listPendingActions,
  rejectPendingAction,
} from './approval.service';
import { ACTION_STATUSES } from './pendingAction.model';

export const reviewActionSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const listApprovalsQuerySchema = z.object({
  status: z.enum(ACTION_STATUSES).optional(),
});

export async function listApprovalsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = listApprovalsQuerySchema.parse(req.query);
    const items = await listPendingActions(req.auth!, query.status);
    sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
}

export async function approveActionController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = req.body as z.infer<typeof reviewActionSchema>;
    const result = await approvePendingAction(
      req.auth!,
      String(req.params.id),
      body.reason,
      req.requestId,
    );
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}

export async function rejectActionController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = req.body as z.infer<typeof reviewActionSchema>;
    const result = await rejectPendingAction(
      req.auth!,
      String(req.params.id),
      body.reason,
      req.requestId,
    );
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}
