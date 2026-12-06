import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileText, FileUp } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { apiRequest, ApiError, getApiUrl } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { ApplicantProfile } from '@/types/domain';

const MAX_RESUME_BYTES = 5 * 1024 * 1024;

const optionalNumber = z.preprocess(
  (v) => (v === '' || v === undefined || v === null ? undefined : v),
  z.coerce.number().min(0, 'Must be 0 or more').optional(),
);

const profileSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required'),
  phone: z.string().trim().optional(),
  headline: z.string().trim().optional(),
  skillsText: z.string().default(''),
  experienceYears: z.coerce.number().min(0, 'Experience must be 0 or more'),
  currentCompany: z.string().trim().optional(),
  currentSalary: optionalNumber,
  expectedSalary: optionalNumber,
  noticePeriodDays: z.coerce.number().int().min(0).max(365),
  availabilityDate: z.string().optional(),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

function toDateInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export function ApplicantProfilePage() {
  const queryClient = useQueryClient();

  const { data: profile, isLoading, isError } = useQuery({
    queryKey: ['applicant', 'profile'],
    queryFn: async () => (await apiRequest<ApplicantProfile>('/applicant/profile')).data,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { experienceYears: 0, noticePeriodDays: 30 },
  });

  useEffect(() => {
    if (!profile) return;
    reset({
      fullName: profile.fullName,
      phone: profile.phone ?? '',
      headline: profile.headline ?? '',
      skillsText: (profile.skills ?? []).join(', '),
      experienceYears: profile.experienceYears ?? 0,
      currentCompany: profile.currentCompany ?? '',
      currentSalary: profile.currentSalary ?? undefined,
      expectedSalary: profile.expectedSalary ?? undefined,
      noticePeriodDays: profile.noticePeriodDays ?? 0,
      availabilityDate: toDateInput(profile.availabilityDate),
    });
  }, [profile, reset]);

  const saveMutation = useMutation({
    mutationFn: (values: ProfileFormValues) =>
      apiRequest('/applicant/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: values.fullName,
          phone: values.phone ?? '',
          headline: values.headline ?? '',
          skills: (values.skillsText ?? '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          experienceYears: values.experienceYears,
          currentCompany: values.currentCompany ?? '',
          currentSalary: values.currentSalary ?? null,
          expectedSalary: values.expectedSalary ?? null,
          noticePeriodDays: values.noticePeriodDays,
          availabilityDate: values.availabilityDate
            ? new Date(values.availabilityDate).toISOString()
            : '',
        }),
      }),
    onSuccess: () => {
      toast.success('Profile updated');
      void queryClient.invalidateQueries({ queryKey: ['applicant', 'profile'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update profile');
    },
  });

  const resumeMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      return apiRequest<ApplicantProfile>('/applicant/resume', { method: 'POST', body: fd });
    },
    onSuccess: () => {
      toast.success('Resume uploaded');
      void queryClient.invalidateQueries({ queryKey: ['applicant', 'profile'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Resume upload failed');
    },
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_RESUME_BYTES) {
      toast.error('Resume must be 5 MB or smaller');
      return;
    }
    resumeMutation.mutate(file);
  };

  const handleDownload = async () => {
    try {
      const res = await fetch(getApiUrl('/applicant/resume'), { credentials: 'include' });
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = profile?.resumeFileName ?? 'resume';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Unable to download resume');
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (isError || !profile) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <p className="text-sm font-semibold text-[#D32A43]">
            Unable to load your profile. Please try again later.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">
          Applicant Profile
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">My Profile</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Keep your details and resume up to date to improve your applications.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Professional Details</CardTitle>
            <CardDescription>Your profile information for applications</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleSubmit((v) => saveMutation.mutate(v))}
              className="space-y-4"
              noValidate
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Full Name</label>
                  <Input {...register('fullName')} placeholder="Priya Nair" />
                  {errors.fullName && (
                    <p className="mt-1 text-xs text-[#D32A43]">{errors.fullName.message}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Phone</label>
                  <Input {...register('phone')} placeholder="+91-9876543210" />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold">Headline</label>
                  <Input
                    {...register('headline')}
                    placeholder="Senior Frontend Engineer"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold">
                    Skills (comma-separated)
                  </label>
                  <Input
                    {...register('skillsText')}
                    placeholder="React, TypeScript, Node.js"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Experience (years)</label>
                  <Input type="number" step="0.5" min="0" {...register('experienceYears')} />
                  {errors.experienceYears && (
                    <p className="mt-1 text-xs text-[#D32A43]">{errors.experienceYears.message}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Current Company</label>
                  <Input {...register('currentCompany')} placeholder="TechNova" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Current Salary</label>
                  <Input type="number" min="0" {...register('currentSalary')} />
                  {errors.currentSalary && (
                    <p className="mt-1 text-xs text-[#D32A43]">{errors.currentSalary.message}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Expected Salary</label>
                  <Input type="number" min="0" {...register('expectedSalary')} />
                  {errors.expectedSalary && (
                    <p className="mt-1 text-xs text-[#D32A43]">{errors.expectedSalary.message}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    Notice Period (days, 0 = Immediate)
                  </label>
                  <Input type="number" min="0" max="365" {...register('noticePeriodDays')} />
                  {errors.noticePeriodDays && (
                    <p className="mt-1 text-xs text-[#D32A43]">
                      {errors.noticePeriodDays.message}
                    </p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Available From</label>
                  <Input type="date" {...register('availabilityDate')} />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={isSubmitting || saveMutation.isPending}>
                  {saveMutation.isPending ? 'Saving...' : 'Save Profile'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Resume</CardTitle>
            <CardDescription>PDF or DOCX, up to 5 MB</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {profile.hasResume ? (
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] text-[#D32A43]">
                  <FileText className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{profile.resumeFileName}</p>
                  {profile.resumeUploadedAt && (
                    <p className="text-xs text-[var(--text-muted)]">
                      Uploaded {formatDate(profile.resumeUploadedAt)}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">No resume uploaded yet.</p>
            )}

            <div className="flex flex-wrap gap-2">
              {profile.hasResume && (
                <Button variant="outline" size="sm" onClick={handleDownload}>
                  <Download className="h-4 w-4" />
                  Download
                </Button>
              )}
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold hover:bg-[var(--bg-surface-subtle)]">
                <FileUp className="h-4 w-4 text-[#D32A43]" />
                <span>{resumeMutation.isPending ? 'Uploading...' : 'Upload Resume'}</span>
                <input
                  type="file"
                  accept=".pdf,.docx"
                  onChange={handleFileChange}
                  disabled={resumeMutation.isPending}
                  className="sr-only"
                />
              </label>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
