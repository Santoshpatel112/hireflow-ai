import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { archiveJob, createJob, getJobDetails, listJobs, updateJob } from './job.service';
import { listJobsQuerySchema } from './job.validation';

export async function listJobsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = listJobsQuerySchema.parse(req.query);
    const result = await listJobs(req.auth!, query);
    sendSuccess(res, result.items, 200, result.meta);
  } catch (err) {
    next(err);
  }
}

export async function createJobController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const created = await createJob(req.auth!, req.body, req.requestId);
    sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
}

export async function getJobController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const job = await getJobDetails(req.auth!, String(req.params.id));
    sendSuccess(res, job);
  } catch (err) {
    next(err);
  }
}

export async function updateJobController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const updated = await updateJob(req.auth!, String(req.params.id), req.body, req.requestId);
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
}

export async function archiveJobController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const archived = await archiveJob(req.auth!, String(req.params.id), req.requestId);
    sendSuccess(res, archived);
  } catch (err) {
    next(err);
  }
}
