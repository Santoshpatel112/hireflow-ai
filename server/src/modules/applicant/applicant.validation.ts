import { z } from 'zod';

export const updateApplicantProfileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    phone: z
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
      )
      .optional(),
    headline: z.string().trim().max(160).optional(),
    skills: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
    experienceYears: z.coerce.number().min(0).max(60).optional(),
    currentCompany: z.string().trim().max(140).optional(),
    currentSalary: z.coerce.number().min(0).optional(),
    expectedSalary: z.coerce.number().min(0).optional(),
    noticePeriodDays: z.coerce.number().int().min(0).max(365).optional(),
    availabilityDate: z.string().datetime().optional().nullable().or(z.literal('')),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const saveJobSchema = z.object({
  jobId: z.string().trim().min(1, 'A job must be selected'),
});

export type UpdateApplicantProfileInput = z.infer<typeof updateApplicantProfileSchema>;
export type SaveJobInput = z.infer<typeof saveJobSchema>;
