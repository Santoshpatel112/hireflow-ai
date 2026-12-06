import { z } from 'zod';
import { APPLICATION_STATUSES } from './application.model';

export const applyToJobSchema = z.object({
  jobId: z.string().trim().min(1, 'A job must be selected'),
  coverLetter: z.string().trim().max(2000).optional().or(z.literal('')),
  additionalInfo: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const updateApplicationStatusSchema = z.object({
  status: z.enum(APPLICATION_STATUSES),
  reason: z.string().trim().max(500).optional(),
});

export const listApplicationsQuerySchema = z.object({
  jobId: z.string().trim().optional(),
  status: z.enum(APPLICATION_STATUSES).optional(),
  q: z.string().trim().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type ApplyToJobInput = z.infer<typeof applyToJobSchema>;
export type UpdateApplicationStatusInput = z.infer<typeof updateApplicationStatusSchema>;
export type ListApplicationsQuery = z.infer<typeof listApplicationsQuerySchema>;
