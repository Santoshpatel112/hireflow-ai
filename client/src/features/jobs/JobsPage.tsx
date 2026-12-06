import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Briefcase, MapPin, Plus, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ModalDialog } from '@/components/ui/dialog';
import { ConfirmDialog, EmptyState, Skeleton } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { apiRequest, ApiError } from '@/lib/api';
import { Job, PaginationMeta } from '@/types/domain';

const jobFormSchema = z
  .object({
    title: z.string().trim().min(2, 'Title is required'),
    department: z.string().trim().min(2, 'Department is required'),
    location: z.string().trim().min(2, 'Location is required'),
    employmentType: z.enum(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP']),
    experienceMin: z.coerce.number().min(0),
    experienceMax: z.coerce.number().min(0),
    requiredSkillsText: z.string().trim().default(''),
    salaryMin: z.coerce.number().min(0).default(0),
    salaryMax: z.coerce.number().min(0).default(0),
    currency: z.string().trim().default('USD'),
    hiringManagerId: z.string().optional(),
    status: z.enum(['DRAFT', 'OPEN', 'ON_HOLD', 'CLOSED']),
    description: z.string().trim().min(10, 'Provide at least 10 characters of description'),
  })
  .refine((d) => d.experienceMax >= d.experienceMin, {
    message: 'Max experience must be >= min experience',
    path: ['experienceMax'],
  })
  .refine((d) => d.salaryMax === 0 || d.salaryMax >= d.salaryMin, {
    message: 'Max salary must be >= min salary',
    path: ['salaryMax'],
  });

type JobFormValues = z.infer<typeof jobFormSchema>;

export function JobsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canManage = user && ['ADMIN', 'RECRUITER'].includes(user.role);

  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState<'createdAt' | 'title' | 'status'>('createdAt');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<Job | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Job | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['jobs', q, statusFilter, sortBy, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '10', sortBy });
      if (q.trim()) params.set('q', q.trim());
      if (statusFilter) params.set('status', statusFilter);
      const res = await apiRequest<Job[]>(`/jobs?${params.toString()}`);
      return { items: res.data, meta: res.meta as PaginationMeta };
    },
  });

  const { data: managers = [] } = useQuery({
    queryKey: ['hiring-managers'],
    queryFn: async () => {
      const res = await apiRequest<Array<{ id: string; fullName: string; role: string }>>(
        '/users/hiring-managers',
      );
      return res.data;
    },
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<JobFormValues>({
    resolver: zodResolver(jobFormSchema),
    defaultValues: {
      employmentType: 'FULL_TIME',
      status: 'OPEN',
      experienceMin: 2,
      experienceMax: 5,
      currency: 'USD',
    },
  });

  const openCreateModal = () => {
    setEditingJob(null);
    reset({
      title: '',
      department: '',
      location: '',
      employmentType: 'FULL_TIME',
      experienceMin: 2,
      experienceMax: 5,
      requiredSkillsText: '',
      salaryMin: 80000,
      salaryMax: 130000,
      currency: 'USD',
      hiringManagerId: '',
      status: 'OPEN',
      description: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (job: Job) => {
    setEditingJob(job);
    const hmId =
      typeof job.hiringManagerId === 'object' && job.hiringManagerId
        ? job.hiringManagerId._id
        : (job.hiringManagerId ?? '');
    reset({
      title: job.title,
      department: job.department,
      location: job.location,
      employmentType: job.employmentType,
      experienceMin: job.experienceMin,
      experienceMax: job.experienceMax,
      requiredSkillsText: job.requiredSkills.join(', '),
      salaryMin: job.salaryRange?.min ?? 0,
      salaryMax: job.salaryRange?.max ?? 0,
      currency: job.salaryRange?.currency ?? 'USD',
      hiringManagerId: hmId,
      status: job.status === 'ARCHIVED' ? 'CLOSED' : job.status,
      description: job.description,
    });
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (values: JobFormValues) => {
      const payload = {
        title: values.title,
        department: values.department,
        location: values.location,
        employmentType: values.employmentType,
        experienceMin: values.experienceMin,
        experienceMax: values.experienceMax,
        requiredSkills: values.requiredSkillsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        salaryRange: {
          min: values.salaryMin,
          max: values.salaryMax,
          currency: values.currency,
        },
        hiringManagerId: values.hiringManagerId || null,
        status: values.status,
        description: values.description,
      };
      if (editingJob) {
        return apiRequest(`/jobs/${editingJob._id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiRequest('/jobs', { method: 'POST', body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      toast.success(editingJob ? 'Job updated' : 'Job created');
      setModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to save job');
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/jobs/${id}/archive`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Job archived');
      setArchiveTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['candidates'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to archive job');
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">
            Requisitions
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Job Postings</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Create, filter, and monitor open requisitions and candidate pipelines.
          </p>
        </div>
        {canManage && (
          <Button onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            Create Job
          </Button>
        )}
      </div>

      {/* Filter Bar */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <Input
              aria-label="Search jobs"
              placeholder="Search by title, department, or skill..."
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <select
            aria-label="Filter by job status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm"
          >
            <option value="">Active & Open</option>
            <option value="OPEN">Open</option>
            <option value="DRAFT">Draft</option>
            <option value="ON_HOLD">On Hold</option>
            <option value="CLOSED">Closed</option>
            <option value="ARCHIVED">Archived</option>
          </select>
          <select
            aria-label="Sort jobs"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'createdAt' | 'title' | 'status')}
            className="h-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm"
          >
            <option value="createdAt">Newest First</option>
            <option value="title">Title (A-Z)</option>
            <option value="status">Status</option>
          </select>
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : !data?.items.length ? (
        <EmptyState
          icon={<Briefcase className="h-6 w-6" />}
          title="No jobs found"
          description="Create your first job posting or adjust your search filters."
          action={
            canManage ? (
              <Button onClick={openCreateModal}>Create First Job</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {data.items.map((job) => (
            <Card key={job._id} className="transition hover:border-[#D32A43]/40">
              <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/jobs/${job._id}`}
                      className="text-base font-bold text-[var(--text-primary)] hover:text-[#D32A43]"
                    >
                      {job.title}
                    </Link>
                    <Badge variant={job.status === 'OPEN' ? 'success' : 'default'}>
                      {job.status}
                    </Badge>
                    <Badge>{job.department}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {job.location}
                    </span>
                    <span>
                      {job.experienceMin}–{job.experienceMax} yrs exp
                    </span>
                    <span>{job.employmentType.replace('_', ' ')}</span>
                    <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                      {job.candidateCount ?? 0} candidates
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {job.requiredSkills.slice(0, 6).map((skill) => (
                      <span
                        key={skill}
                        className="rounded-full bg-[var(--bg-surface-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Link to={`/jobs/${job._id}`}>
                    <Button variant="outline" size="sm">
                      View Details
                    </Button>
                  </Link>
                  {canManage && (
                    <>
                      <Button variant="ghost" size="sm" onClick={() => openEditModal(job)}>
                        Edit
                      </Button>
                      {job.status !== 'ARCHIVED' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Archive ${job.title}`}
                          onClick={() => setArchiveTarget(job)}
                        >
                          <Archive className="h-4 w-4 text-[var(--text-muted)]" />
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}

          {data.meta.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs text-[var(--text-secondary)]">
              <span>
                Page {data.meta.page} of {data.meta.totalPages} ({data.meta.total} total)
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= data.meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingJob ? 'Edit Job Posting' : 'Create Job Posting'}
        description="Define role expectations, required skills, and hiring manager ownership."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit((v) => saveMutation.mutate(v))} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Job Title</label>
              <Input {...register('title')} placeholder="Senior React Engineer" />
              {errors.title && <p className="mt-1 text-xs text-[#D32A43]">{errors.title.message}</p>}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Department</label>
              <Input {...register('department')} placeholder="Engineering" />
              {errors.department && (
                <p className="mt-1 text-xs text-[#D32A43]">{errors.department.message}</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Location</label>
              <Input {...register('location')} placeholder="Bengaluru / Remote" />
              {errors.location && (
                <p className="mt-1 text-xs text-[#D32A43]">{errors.location.message}</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Employment Type</label>
              <select
                {...register('employmentType')}
                className="h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                <option value="FULL_TIME">Full Time</option>
                <option value="PART_TIME">Part Time</option>
                <option value="CONTRACT">Contract</option>
                <option value="INTERNSHIP">Internship</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Min Experience (yrs)</label>
              <Input type="number" step="0.5" {...register('experienceMin')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Max Experience (yrs)</label>
              <Input type="number" step="0.5" {...register('experienceMax')} />
              {errors.experienceMax && (
                <p className="mt-1 text-xs text-[#D32A43]">{errors.experienceMax.message}</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Hiring Manager</label>
              <select
                {...register('hiringManagerId')}
                className="h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                <option value="">Unassigned</option>
                {managers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.role})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Status</label>
              <select
                {...register('status')}
                className="h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                <option value="OPEN">Open</option>
                <option value="DRAFT">Draft</option>
                <option value="ON_HOLD">On Hold</option>
                <option value="CLOSED">Closed</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Min Salary</label>
              <Input type="number" {...register('salaryMin')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Max Salary</label>
              <Input type="number" {...register('salaryMax')} />
              {errors.salaryMax && (
                <p className="mt-1 text-xs text-[#D32A43]">{errors.salaryMax.message}</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Currency</label>
              <Input {...register('currency')} />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">
              Required Skills (comma-separated)
            </label>
            <Input {...register('requiredSkillsText')} placeholder="React, TypeScript, Node.js" />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Job Description</label>
            <textarea
              rows={4}
              {...register('description')}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-sm focus:border-[#D32A43] focus:outline-none"
              placeholder="Role responsibilities and expectations..."
            />
            {errors.description && (
              <p className="mt-1 text-xs text-[#D32A43]">{errors.description.message}</p>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : editingJob ? 'Save Changes' : 'Create Job'}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => archiveTarget && archiveMutation.mutate(archiveTarget._id)}
        title="Archive Job Posting?"
        description={`Are you sure you want to archive "${archiveTarget?.title}"? Historical candidate records remain preserved.`}
        confirmLabel="Archive Job"
        destructive
        loading={archiveMutation.isPending}
      />
    </div>
  );
}
