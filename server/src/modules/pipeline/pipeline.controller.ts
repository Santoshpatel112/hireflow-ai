import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import { getPipelineBoard, transitionCandidateStage } from './pipeline.service';
import { pipelineQuerySchema } from './pipeline.validation';

export async function getPipelineController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = pipelineQuerySchema.parse(req.query);
    const board = await getPipelineBoard(req.auth!, query);
    sendSuccess(res, board);
  } catch (err) {
    next(err);
  }
}

export async function changeStageController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { toStage, reason } = req.body;
    const updated = await transitionCandidateStage(
      req.auth!,
      String(req.params.id),
      toStage,
      reason,
      null,
      req.requestId,
    );
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
}
