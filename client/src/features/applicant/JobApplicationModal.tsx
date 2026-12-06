import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiRequest, ApiError } from '@/lib/api';
import { Job } from '@/types/domain';

interface Props {
  job: Job;
  open: boolean;
  onClose: () => void;
  onSubmitted: () => void;
}

const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const requiredNumber = (min: number, max: number, integer = false) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? Number.NaN : value),
    (integer ? z.coerce.number().int() : z.coerce.number()).min(min).max(max),
  );
const applicationFormSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(140),
  email: z.string().trim().email('Enter a valid email address').max(255),
  phone: z.string().trim().min(5, 'Enter a valid phone number').max(40),
  currentLocation: z.string().trim().min(2, 'Enter your current location').max(160),
  highestEducation: z.string().trim().min(2, 'Enter your highest education').max(160),
  college: z.string().trim().min(2, 'Enter your college or university').max(160),
  graduationYear: requiredNumber(1950, 2100, true),
  experienceYears: requiredNumber(0, 60),
  employmentStatus: z.string().trim().min(2, 'Enter your employment status').max(80),
  skills: z.string().trim().min(1, 'Add at least one skill').refine(
    (value) => value.split(',').some((skill) => skill.trim()),
    'Add at least one skill',
  ),
  linkedInUrl: z.union([z.string().trim().url('Enter a valid URL'), z.literal('')]).optional(),
  githubUrl: z.union([z.string().trim().url('Enter a valid URL'), z.literal('')]).optional(),
  portfolioUrl: z.union([z.string().trim().url('Enter a valid URL'), z.literal('')]).optional(),
  coverLetter: z.string().trim().min(20, 'Cover letter must contain at least 20 characters').max(2000),
  whyInterested: z.string().trim().min(20, 'Please provide at least 20 characters').max(2000),
  noticePeriodDays: requiredNumber(0, 365, true),
  expectedSalary: requiredNumber(0, Number.MAX_SAFE_INTEGER),
});

export function JobApplicationModal({ job, open, onClose, onSubmitted }: Props) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [resume, setResume] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const mutation = useMutation({
    mutationFn: async (form: HTMLFormElement) => {
      const data = new FormData(form);
      data.set('jobId', job._id);
      if (resume) data.set('resume', resume);
      return apiRequest('/applications', { method: 'POST', body: data });
    },
    onSuccess: () => {
      toast.success('Application submitted successfully');
      void queryClient.invalidateQueries({ queryKey: ['applicant'] });
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      onSubmitted();
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiError && err.details.length) {
        setErrors(
          Object.fromEntries(
            err.details
              .filter((detail) => detail.field)
              .map((detail) => [detail.field as string, detail.message]),
          ),
        );
      }
      toast.error(err instanceof ApiError ? err.message : 'Unable to submit application');
    },
  });

  if (!open) return null;

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const parsed = applicationFormSchema.safeParse(Object.fromEntries(data.entries()));
    const nextErrors: Record<string, string> = parsed.success
      ? {}
      : Object.fromEntries(
          parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message]),
        );
    if (!resume) nextErrors.resume = 'Resume is mandatory';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    mutation.mutate(form);
  };

  const fieldError = (name: string) =>
    errors[name] ? <p className="mt-1 text-xs text-[#D32A43]">{errors[name]}</p> : null;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#1D0B1D]/60 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-4">
          <div>
            <p className="text-xs font-semibold text-[#D32A43]">Apply for this role</p>
            <h2 className="text-lg font-extrabold">{job.title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close application form" className="rounded-lg p-2 hover:bg-[var(--bg-surface-subtle)]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-6 p-5" noValidate>
          <section>
            <h3 className="mb-3 text-sm font-bold">Personal Information</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="mb-1 block text-xs font-semibold">Full Name *</label><Input name="fullName" defaultValue={user?.fullName ?? ''} readOnly />{fieldError('fullName')}</div>
              <div><label className="mb-1 block text-xs font-semibold">Email Address *</label><Input name="email" type="email" defaultValue={user?.email ?? ''} readOnly />{fieldError('email')}</div>
              <div><label className="mb-1 block text-xs font-semibold">Phone Number *</label><Input name="phone" />{fieldError('phone')}</div>
              <div><label className="mb-1 block text-xs font-semibold">Current Location *</label><Input name="currentLocation" />{fieldError('currentLocation')}</div>
            </div>
          </section>

          <section>
            <h3 className="mb-3 text-sm font-bold">Professional Information</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="mb-1 block text-xs font-semibold">Highest Education *</label><Input name="highestEducation" />{fieldError('highestEducation')}</div>
              <div><label className="mb-1 block text-xs font-semibold">College / University *</label><Input name="college" />{fieldError('college')}</div>
              <div><label className="mb-1 block text-xs font-semibold">Graduation Year *</label><Input name="graduationYear" type="number" />{fieldError('graduationYear')}</div>
              <div><label className="mb-1 block text-xs font-semibold">Years of Experience *</label><Input name="experienceYears" type="number" step="0.5" />{fieldError('experienceYears')}</div>
              <div><label className="mb-1 block text-xs font-semibold">Current Employment Status *</label><Input name="employmentStatus" />{fieldError('employmentStatus')}</div>
              <div><label className="mb-1 block text-xs font-semibold">Skills (comma-separated) *</label><Input name="skills" />{fieldError('skills')}</div>
              <div><label className="mb-1 block text-xs font-semibold">LinkedIn URL</label><Input name="linkedInUrl" type="url" />{fieldError('linkedInUrl')}</div>
              <div><label className="mb-1 block text-xs font-semibold">GitHub URL</label><Input name="githubUrl" type="url" />{fieldError('githubUrl')}</div>
              <div className="sm:col-span-2"><label className="mb-1 block text-xs font-semibold">Portfolio URL</label><Input name="portfolioUrl" type="url" />{fieldError('portfolioUrl')}</div>
            </div>
          </section>

          <section>
            <h3 className="mb-3 text-sm font-bold">Application Information</h3>
            <div className="space-y-3">
              <div><label className="mb-1 block text-xs font-semibold">Cover Letter *</label><textarea name="coverLetter" className="min-h-24 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-sm" />{fieldError('coverLetter')}</div>
              <div><label className="mb-1 block text-xs font-semibold">Why are you interested in this job? *</label><textarea name="whyInterested" className="min-h-24 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-sm" />{fieldError('whyInterested')}</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><label className="mb-1 block text-xs font-semibold">Notice Period (days) *</label><Input name="noticePeriodDays" type="number" />{fieldError('noticePeriodDays')}</div>
                <div><label className="mb-1 block text-xs font-semibold">Expected Salary *</label><Input name="expectedSalary" type="number" />{fieldError('expectedSalary')}</div>
              </div>
            </div>
          </section>

          <section>
            <h3 className="mb-3 text-sm font-bold">Resume *</h3>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-[var(--border-hairline)] p-4 hover:bg-[var(--bg-surface-subtle)]">
              <Upload className="h-5 w-5 text-[#D32A43]" />
              <span className="text-sm">{resume ? resume.name : 'Choose PDF, DOC, or DOCX (maximum 5 MB)'}</span>
              <input
                type="file"
                accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  if (file && file.size > MAX_RESUME_BYTES) {
                    toast.error('Resume must be 5 MB or smaller');
                    setResume(null);
                    event.target.value = '';
                    return;
                  }
                  if (file) {
                    const extension = file.name.toLowerCase().split('.').pop();
                    if (!extension || !['pdf', 'doc', 'docx'].includes(extension)) {
                      toast.error('Resume must be a PDF, DOC, or DOCX file');
                      setResume(null);
                      event.target.value = '';
                      return;
                    }
                  }
                  setResume(file);
                }}
              />
            </label>
            {fieldError('resume')}
          </section>

          <div className="flex justify-end gap-2 border-t border-[var(--border-hairline)] pt-4">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Submitting...' : 'Submit Application'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
