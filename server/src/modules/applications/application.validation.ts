import { z } from 'zod';
import { APPLICATION_STATUSES } from './application.model';

const requiredNumber = (min: number, max: number, message: string, integer = false) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? Number.NaN : value),
    (integer ? z.coerce.number().int() : z.coerce.number()).min(min, message).max(max, message),
  );

export const applyToJobSchema = z.object({
  jobId: z.string().trim().min(1, 'A job must be selected'),
  fullName: z.string().trim().min(2, 'Full name is required').max(140),
  email: z.string().trim().email('Enter a valid email address').max(255),
  phone: z.string().trim().min(5, 'Phone number is required').max(40),
  currentLocation: z.string().trim().min(2, 'Current location is required').max(160),
  highestEducation: z.string().trim().min(2, 'Highest education is required').max(160),
  college: z.string().trim().min(2, 'College or university is required').max(160),
  graduationYear: requiredNumber(1950, 2100, 'Enter a valid graduation year', true),
  experienceYears: requiredNumber(0, 60, 'Enter valid years of experience'),
  employmentStatus: z.string().trim().min(2, 'Current employment status is required').max(80),
  skills: z
    .string()
    .trim()
    .min(1, 'Add at least one skill')
    .max(1000)
    .refine((value) => value.split(',').some((skill) => skill.trim()), 'Add at least one skill'),
  linkedInUrl: z.union([z.string().trim().url('Enter a valid LinkedIn URL'), z.literal('')]).optional(),
  githubUrl: z.union([z.string().trim().url('Enter a valid GitHub URL'), z.literal('')]).optional(),
  portfolioUrl: z.union([z.string().trim().url('Enter a valid portfolio URL'), z.literal('')]).optional(),
  coverLetter: z.string().trim().min(20, 'Cover letter must contain at least 20 characters').max(2000),
  whyInterested: z.string().trim().min(20, 'Tell us why you are interested').max(2000),
  noticePeriodDays: requiredNumber(0, 365, 'Enter a valid notice period', true),
  expectedSalary: requiredNumber(0, Number.MAX_SAFE_INTEGER, 'Enter a valid expected salary'),
  additionalInfo: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const updateApplicationStatusSchema = z.object({
  status: z.enum(APPLICATION_STATUSES),
  reason: z.string().trim().max(500).optional(),
});

export const updateApplicationReviewSchema = z.object({
  adminNotes: z.string().trim().max(2000).optional(),
  interviewSchedule: z
    .object({
      date: z.string().datetime(),
      duration: z.coerce.number().int().min(15).max(480),
      location: z.string().trim().max(200).optional(),
      meetingLink: z.union([z.string().trim().url(), z.literal('')]).optional(),
      notes: z.string().trim().max(1000).optional(),
    })
    .nullable()
    .optional(),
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
export type UpdateApplicationReviewInput = z.infer<typeof updateApplicationReviewSchema>;
export type ListApplicationsQuery = z.infer<typeof listApplicationsQuerySchema>;
