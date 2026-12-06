import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import {
  applyToJob,
  getApplicantSummary,
  getApplicationById,
  listApplications,
  listMyApplications,
  updateApplicationStatus,
} from './application.service';
import { listApplicationsQuerySchema } from './application.validation';

export async function applyToJobController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const application = await applyToJob(req.auth!, req.body, req.requestId);
    sendSuccess(res, application, 201);
  } catch (err) {
    next(err);
  }
}

export async function listMyApplicationsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const applications = await listMyApplications(req.auth!);
    sendSuccess(res, applications);
  } catch (err) {
    next(err);
  }
}

export async function getApplicantSummaryController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const summary = await getApplicantSummary(req.auth!);
    sendSuccess(res, summary);
  } catch (err) {
    next(err);
  }
}

export async function getApplicationController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const application = await getApplicationById(req.auth!, String(req.params.id));
    sendSuccess(res, application);
  } catch (err) {
    next(err);
  }
}

export async function listApplicationsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = listApplicationsQuerySchema.parse(req.query);
    const result = await listApplications(req.auth!, query);
    sendSuccess(res, result.items, 200, result.meta);
  } catch (err) {
    next(err);
  }
}

export async function updateApplicationStatusController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const updated = await updateApplicationStatus(
      req.auth!,
      String(req.params.id),
      req.body,
      req.requestId,
    );
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
}
