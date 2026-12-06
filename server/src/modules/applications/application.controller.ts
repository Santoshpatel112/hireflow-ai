import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import {
  applyToJob,
  getApplicantSummary,
  getApplicationById,
  getApplicationResume,
  listApplications,
  listMyApplications,
  updateApplicationReview,
  updateApplicationStatus,
} from './application.service';
import {
  listApplicationsQuerySchema,
  updateApplicationReviewSchema,
} from './application.validation';

export async function applyToJobController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const application = await applyToJob(req.auth!, req.body, req.file, req.requestId);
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
    const summary = await getApplicantSummary(
      req.auth!,
      Number(req.query.rangeDays) || 30,
    );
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

export async function downloadApplicationResumeController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const file = await getApplicationResume(req.auth!, String(req.params.id));
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${file.fileName.replace(/["\\]/g, '_')}"`,
    );
    res.setHeader('Cache-Control', 'private, no-store');
    file.stream.pipe(res);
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

export async function updateApplicationReviewController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const updated = await updateApplicationReview(
      req.auth!,
      String(req.params.id),
      updateApplicationReviewSchema.parse(req.body),
      req.requestId,
    );
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
}
