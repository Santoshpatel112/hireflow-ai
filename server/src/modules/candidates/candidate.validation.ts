import { z } from 'zod';
import { CANDIDATE_SOURCES, CANDIDATE_STAGES } from './candidate.model';

const phoneSchema = z
  .string()
  .trim()
  .max(40)
  .refine(
    (val) => {
      if (!val) return true;
      const cleaned = val.replace(/[\s()-]/g, '');
      return /^\+?\d{7,15}$/.test(cleaned);
    },
    { message: 'Phone number must contain 7 to 15 digits' },
  );

export const createCandidateSchema = z.object({
  fullName: z.string().trim().min(2).max(140),
  email: z.string().trim().toLowerCase().email().max(255),
  phone: phoneSchema.optional().default(''),
  skills: z.array(z.string().trim().min(1).max(60)).max(50).default([]),
  experienceYears: z.coerce.number().min(0).max(60).default(0),
  currentCompany: z.string().trim().max(140).optional().default(''),
  currentSalary: z.coerce.number().min(0).optional(),
  expectedSalary: z.coerce.number().min(0).optional(),
  noticePeriodDays: z.coerce.number().int().min(0).max(365).default(30),
  availabilityDate: z.string().datetime().optional().or(z.literal('')),
  assignedJobId: z.string().trim().optional().nullable(),
  stage: z.enum(CANDIDATE_STAGES).default('APPLIED'),
  source: z.enum(CANDIDATE_SOURCES).default('MANUAL'),
  initialNote: z.string().trim().max(2000).optional(),
});

export const updateCandidateSchema = z
  .object({
    fullName: z.string().trim().min(2).max(140).optional(),
    email: z.string().trim().toLowerCase().email().max(255).optional(),
    phone: phoneSchema.optional(),
    skills: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
    experienceYears: z.coerce.number().min(0).max(60).optional(),
    currentCompany: z.string().trim().max(140).optional(),
    currentSalary: z.coerce.number().min(0).optional(),
    expectedSalary: z.coerce.number().min(0).optional(),
    noticePeriodDays: z.coerce.number().int().min(0).max(365).optional(),
    availabilityDate: z.string().datetime().optional().nullable().or(z.literal('')),
    assignedJobId: z.string().trim().optional().nullable(),
    source: z.enum(CANDIDATE_SOURCES).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const addNoteSchema = z.object({
  note: z.string().trim().min(1).max(2000),
});

export const listCandidatesQuerySchema = z.object({
  q: z.string().trim().optional(),
  jobId: z.string().trim().optional(),
  stage: z.enum(CANDIDATE_STAGES).optional(),
  skills: z.string().trim().optional(),
  minExp: z.coerce.number().min(0).optional(),
  maxExp: z.coerce.number().min(0).optional(),
  maxNoticeDays: z.coerce.number().int().min(0).optional(),
  archived: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  sortBy: z.enum(['createdAt', 'fullName', 'experienceYears', 'noticePeriodDays']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateCandidateInput = z.infer<typeof createCandidateSchema>;
export type UpdateCandidateInput = z.infer<typeof updateCandidateSchema>;
export type ListCandidatesQuery = z.infer<typeof listCandidatesQuerySchema>;
