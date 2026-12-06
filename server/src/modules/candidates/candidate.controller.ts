import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { AppError } from '../../utils/errors';
import {
  addCandidateNote,
  archiveCandidate,
  createCandidate,
  getCandidateDetails,
  getCandidateResumeDownload,
  listCandidates,
  updateCandidate,
  uploadCandidateResume,
} from './candidate.service';
import { listCandidatesQuerySchema } from './candidate.validation';

export async function listCandidatesController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = listCandidatesQuerySchema.parse(req.query);
    const result = await listCandidates(req.auth!, query);
    sendSuccess(res, result.items, 200, result.meta);
  } catch (err) {
    next(err);
  }
}

export async function createCandidateController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const created = await createCandidate(req.auth!, req.body, req.requestId);
    sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
}

export async function getCandidateController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const candidate = await getCandidateDetails(req.auth!, String(req.params.id));
    sendSuccess(res, candidate);
  } catch (err) {
    next(err);
  }
}

export async function updateCandidateController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const updated = await updateCandidate(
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

export async function archiveCandidateController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const archived = await archiveCandidate(req.auth!, String(req.params.id), req.requestId);
    sendSuccess(res, archived);
  } catch (err) {
    next(err);
  }
}

export async function addNoteController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const updated = await addCandidateNote(
      req.auth!,
      String(req.params.id),
      (req.body as { note: string }).note,
      req.requestId,
    );
    sendSuccess(res, updated, 201);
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
    const updated = await uploadCandidateResume(
      req.auth!,
      String(req.params.id),
      req.file,
      req.requestId,
    );
    sendSuccess(res, updated);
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
    const { stream, fileName, mimeType } = await getCandidateResumeDownload(
      req.auth!,
      String(req.params.id),
    );
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    stream.pipe(res);
  } catch (err) {
    next(err);
  }
}
