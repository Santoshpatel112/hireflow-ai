import { z } from 'zod';
import { EMPLOYMENT_TYPES, JOB_STATUSES } from './job.model';

export const createJobSchema = z
  .object({
    title: z.string().trim().min(2).max(160),
    department: z.string().trim().min(2).max(100),
    description: z.string().trim().min(10).max(10000),
    requiredSkills: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
    experienceMin: z.coerce.number().min(0).max(50),
    experienceMax: z.coerce.number().min(0).max(60),
    employmentType: z.enum(EMPLOYMENT_TYPES).default('FULL_TIME'),
    location: z.string().trim().min(2).max(140),
    salaryRange: z
      .object({
        min: z.coerce.number().min(0).default(0),
        max: z.coerce.number().min(0).default(0),
        currency: z.string().trim().min(1).max(10).default('USD'),
      })
      .default({ min: 0, max: 0, currency: 'USD' }),
    hiringManagerId: z.string().trim().optional().nullable(),
    status: z.enum(JOB_STATUSES).default('OPEN'),
    closesAt: z.string().datetime().optional().nullable(),
  })
  .refine((data) => data.experienceMax >= data.experienceMin, {
    message: 'Maximum experience must be greater than or equal to minimum experience',
    path: ['experienceMax'],
  })
  .refine(
    (data) => data.salaryRange.max === 0 || data.salaryRange.max >= data.salaryRange.min,
    {
      message: 'Maximum salary must be greater than or equal to minimum salary',
      path: ['salaryRange', 'max'],
    },
  );

export const updateJobSchema = z
  .object({
    title: z.string().trim().min(2).max(160).optional(),
    department: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().min(10).max(10000).optional(),
    requiredSkills: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
    experienceMin: z.coerce.number().min(0).max(50).optional(),
    experienceMax: z.coerce.number().min(0).max(60).optional(),
    employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
    location: z.string().trim().min(2).max(140).optional(),
    salaryRange: z
      .object({
        min: z.coerce.number().min(0),
        max: z.coerce.number().min(0),
        currency: z.string().trim().min(1).max(10).default('USD'),
      })
      .optional(),
    hiringManagerId: z.string().trim().optional().nullable(),
    status: z.enum(JOB_STATUSES).optional(),
    closesAt: z.string().datetime().optional().nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be updated',
  });

export const listJobsQuerySchema = z.object({
  q: z.string().trim().optional(),
  status: z.enum(JOB_STATUSES).optional(),
  department: z.string().trim().optional(),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
  hiringManagerId: z.string().trim().optional(),
  sortBy: z.enum(['createdAt', 'title', 'status']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateJobInput = z.infer<typeof createJobSchema>;
export type UpdateJobInput = z.infer<typeof updateJobSchema>;
export type ListJobsQuery = z.infer<typeof listJobsQuerySchema>;
