import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { AppError } from '../../utils/errors';
import {
  getApplicantProfile,
  getApplicantResumeDownload,
  listSavedJobs,
  saveJob,
  unsaveJob,
  updateApplicantProfile,
  uploadApplicantResume,
} from './applicant.service';

export async function getProfileController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const profile = await getApplicantProfile(req.auth!);
    sendSuccess(res, profile);
  } catch (err) {
    next(err);
  }
}

export async function updateProfileController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const profile = await updateApplicantProfile(req.auth!, req.body, req.requestId);
    sendSuccess(res, profile);
  } catch (err) {
    next(err);
  }
}

export async function uploadResumeController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.file) {
      throw new AppError(400, 'FILE_ERROR', 'Resume file is required');
    }
    const profile = await uploadApplicantResume(req.auth!, req.file, req.requestId);
    sendSuccess(res, profile);
  } catch (err) {
    next(err);
  }
}

export async function downloadResumeController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { stream, fileName, mimeType } = await getApplicantResumeDownload(req.auth!);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    stream.pipe(res);
  } catch (err) {
    next(err);
  }
}

export async function listSavedJobsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const saved = await listSavedJobs(req.auth!);
    sendSuccess(res, saved);
  } catch (err) {
    next(err);
  }
}

export async function saveJobController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await saveJob(req.auth!, (req.body as { jobId: string }).jobId, req.requestId);
    sendSuccess(res, result, 201);
  } catch (err) {
    next(err);
  }
}

export async function unsaveJobController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await unsaveJob(req.auth!, String(req.params.jobId), req.requestId);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}
