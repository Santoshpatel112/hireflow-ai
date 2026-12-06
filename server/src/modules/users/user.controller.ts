import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import {
  createOrgUser,
  listHiringManagers,
  listOrgUsers,
  updateOrgUser,
} from './user.service';
import { listUsersQuerySchema } from './user.validation';

export async function listUsersController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = listUsersQuerySchema.parse(req.query);
    const result = await listOrgUsers(
      req.auth!.organizationId,
      query.page,
      query.limit,
      query.role,
    );
    sendSuccess(res, result.items, 200, result.meta);
  } catch (err) {
    next(err);
  }
}

export async function listHiringManagersController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const items = await listHiringManagers(req.auth!.organizationId);
    sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
}

export async function createUserController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const created = await createOrgUser(req.auth!, req.body, req.requestId);
    sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
}

export async function updateUserController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const updated = await updateOrgUser(req.auth!, String(req.params.id), req.body, req.requestId);
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
}
