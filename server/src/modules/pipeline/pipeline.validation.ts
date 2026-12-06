import { z } from 'zod';
import { CANDIDATE_STAGES } from '../candidates/candidate.model';

export const stageTransitionSchema = z.object({
  toStage: z.enum(CANDIDATE_STAGES),
  reason: z.string().trim().max(500).optional(),
});

export const pipelineQuerySchema = z.object({
  jobId: z.string().trim().optional(),
  hiringManagerId: z.string().trim().optional(),
  q: z.string().trim().optional(),
});
