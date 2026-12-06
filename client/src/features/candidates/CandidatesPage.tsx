import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Plus, Search, Users } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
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
import {
  CANDIDATE_STAGES,
  Candidate,
  Job,
  PaginationMeta,
  STAGE_LABELS,
} from '@/types/domain';

const candidateFormSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required'),
  email: z.string().trim().email('Valid email is required'),
  phone: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => {
        if (!val) return true;
        const cleaned = val.replace(/[\s()-]/g, '');
        return /^\+?\d{7,15}$/.test(cleaned);
      },
      { message: 'Phone number must contain 7 to 15 digits' },
    ),
  skillsText: z.string().trim().default(''),
  experienceYears: z.coerce.number().min(0).max(60),
  currentCompany: z.string().trim().optional(),
  currentSalary: z.coerce.number().min(0).optional(),
  expectedSalary: z.coerce.number().min(0).optional(),
  noticePeriodDays: z.coerce.number().int().min(0).max(365),
  assignedJobId: z.string().optional(),
  source: z.enum(['MANUAL', 'CSV_IMPORT', 'REFERRAL', 'CAREER_PAGE', 'AGENCY']),
  initialNote: z.string().trim().optional(),
});

type CandidateFormValues = z.infer<typeof candidateFormSchema>;

export function CandidatesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const canManage = user && ['ADMIN', 'RECRUITER'].includes(user.role);

  const [q, setQ] = useState('');
  const urlStage = searchParams.get('stage') ?? '';
  const [stageFilter, setStageFilter] = useState(urlStage);
  useEffect(() => {
    setStageFilter(urlStage);
    setPage(1);
  }, [urlStage]);
  const [jobFilter, setJobFilter] = useState('');
  const [skillsFilter, setSkillsFilter] = useState('');
  const [minExp, setMinExp] = useState('');
  const [maxNotice, setMaxNotice] = useState('');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Candidate | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Candidate | null>(null);

  const { data: jobs = [] } = useQuery({
    queryKey: ['jobs', 'dropdown'],
    queryFn: async () => {
      const res = await apiRequest<Job[]>('/jobs?limit=100');
      return res.data;
    },
  });

  const { data, isLoading } = useQuery({
    queryKey: ['candidates', q, stageFilter, jobFilter, skillsFilter, minExp, maxNotice, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '15' });
      if (q.trim()) params.set('q', q.trim());
      if (stageFilter) params.set('stage', stageFilter);
      if (jobFilter) params.set('jobId', jobFilter);
      if (skillsFilter.trim()) params.set('skills', skillsFilter.trim());
      if (minExp) params.set('minExp', minExp);
      if (maxNotice) params.set('maxNoticeDays', maxNotice);
      const res = await apiRequest<Candidate[]>(`/candidates?${params.toString()}`);
      return { items: res.data, meta: res.meta as PaginationMeta };
    },
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CandidateFormValues>({
    resolver: zodResolver(candidateFormSchema),
    defaultValues: { experienceYears: 2, noticePeriodDays: 30, source: 'MANUAL' },
  });

  const openCreate = () => {
    setEditing(null);
    reset({
      fullName: '',
      email: '',
      phone: '',
      skillsText: '',
      experienceYears: 2,
      currentCompany: '',
      expectedSalary: undefined,
      noticePeriodDays: 15,
      assignedJobId: '',
      source: 'MANUAL',
      initialNote: '',
    });
    setModalOpen(true);
  };

  const openEdit = (c: Candidate) => {
    setEditing(c);
    const jId =
      typeof c.assignedJobId === 'object' && c.assignedJobId
        ? c.assignedJobId._id
        : (c.assignedJobId ?? '');
    reset({
      fullName: c.fullName,
      email: c.email,
      phone: c.phone ?? '',
      skillsText: c.skills.join(', '),
      experienceYears: c.experienceYears,
      currentCompany: c.currentCompany ?? '',
      currentSalary: c.currentSalary,
      expectedSalary: c.expectedSalary,
      noticePeriodDays: c.noticePeriodDays,
      assignedJobId: jId,
      source: c.source,
    });
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (values: CandidateFormValues) => {
      const payload = {
        fullName: values.fullName,
        email: values.email,
        phone: values.phone || '',
        skills: values.skillsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        experienceYears: values.experienceYears,
        currentCompany: values.currentCompany || '',
        currentSalary: values.currentSalary || undefined,
        expectedSalary: values.expectedSalary || undefined,
        noticePeriodDays: values.noticePeriodDays,
        assignedJobId: values.assignedJobId || null,
        source: values.source,
        ...(editing ? {} : { initialNote: values.initialNote || undefined }),
      };

      if (editing) {
        return apiRequest(`/candidates/${editing._id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiRequest('/candidates', { method: 'POST', body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      toast.success(editing ? 'Candidate updated' : 'Candidate added');
      setModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['candidates'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to save candidate');
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/candidates/${id}/archive`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Candidate archived');
      setArchiveTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['candidates'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['pipeline'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to archive candidate');
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">
            Talent Directory
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Candidates</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Search, filter, and manage candidate profiles across requisitions.
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Link to="/csv-imports">
              <Button variant="outline" size="sm">
                Import CSV
              </Button>
            </Link>
            <Button onClick={openCreate} size="sm">
              <Plus className="h-4 w-4" />
              Add Candidate
            </Button>
          </div>
        )}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <Input
              aria-label="Search candidates"
              placeholder="Name, email, or company..."
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <select
            aria-label="Filter by stage"
            value={stageFilter}
            onChange={(e) => {
              const next = e.target.value;
              setStageFilter(next);
              setPage(1);
              if (searchParams.has('stage')) {
                setSearchParams(next ? { stage: next } : {}, { replace: true });
              }
            }}
            className="h-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm"
          >
            <option value="">All Stages</option>
            {CANDIDATE_STAGES.map((st) => (
              <option key={st} value={st}>
                {STAGE_LABELS[st]}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by job"
            value={jobFilter}
            onChange={(e) => {
              setJobFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm"
          >
            <option value="">All Jobs</option>
            {jobs.map((j) => (
              <option key={j._id} value={j._id}>
                {j.title}
              </option>
            ))}
          </select>
          <Input
            aria-label="Filter by skills"
            placeholder="Skills (e.g. React, Node.js)"
            value={skillsFilter}
            onChange={(e) => {
              setSkillsFilter(e.target.value);
              setPage(1);
            }}
          />
          <div className="grid grid-cols-2 gap-2">
            <Input
              type="number"
              min="0"
              aria-label="Minimum years of experience"
              placeholder="Min yrs"
              value={minExp}
              onChange={(e) => {
                setMinExp(e.target.value);
                setPage(1);
              }}
            />
            <Input
              type="number"
              min="0"
              aria-label="Maximum notice days"
              placeholder="Max notice"
              value={maxNotice}
              onChange={(e) => {
                setMaxNotice(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </CardContent>
      </Card>

      {isLoading ? (
        <Skeleton className="h-72 w-full" />
      ) : !data?.items.length ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No candidates found"
          description="Add a candidate manually, import a CSV batch, or widen your filters."
          action={canManage ? <Button onClick={openCreate}>Add Candidate</Button> : undefined}
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Organization candidates list</caption>
              <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <tr>
                  <th scope="col" className="px-5 py-3.5">
                    Candidate
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Skills
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Experience
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Notice
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Assigned Job
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Stage
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {data.items.map((c) => {
                  const jobTitle =
                    typeof c.assignedJobId === 'object' && c.assignedJobId
                      ? c.assignedJobId.title
                      : 'Unassigned';
                  return (
                    <tr
                      key={c._id}
                      className="transition hover:bg-[var(--bg-surface-subtle)]/50"
                    >
                      <td className="px-5 py-4">
                        <Link
                          to={`/candidates/${c._id}`}
                          className="font-bold text-[var(--text-primary)] hover:text-[#D32A43]"
                        >
                          {c.fullName}
                        </Link>
                        <p className="text-xs text-[var(--text-muted)]">{c.email}</p>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex max-w-xs flex-wrap gap-1">
                          {c.skills.slice(0, 3).map((s) => (
                            <span
                              key={s}
                              className="rounded-full bg-[var(--bg-surface-subtle)] px-2 py-0.5 text-[11px] font-medium"
                            >
                              {s}
                            </span>
                          ))}
                          {c.skills.length > 3 && (
                            <span className="text-[11px] text-[var(--text-muted)]">
                              +{c.skills.length - 3}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-4 tabular-nums">{c.experienceYears} yrs</td>
                      <td className="px-5 py-4 tabular-nums">
                        {c.noticePeriodDays === 0 ? (
                          <Badge variant="success">Immediate</Badge>
                        ) : (
                          `${c.noticePeriodDays} days`
                        )}
                      </td>
                      <td className="px-5 py-4 text-xs text-[var(--text-secondary)]">{jobTitle}</td>
                      <td className="px-5 py-4">
                        <Badge variant="crimson">{STAGE_LABELS[c.stage]}</Badge>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link to={`/candidates/${c._id}`}>
                            <Button variant="outline" size="sm">
                              Profile
                            </Button>
                          </Link>
                          {canManage && (
                            <>
                              <Button variant="ghost" size="sm" onClick={() => openEdit(c)}>
                                Edit
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`Archive ${c.fullName}`}
                                onClick={() => setArchiveTarget(c)}
                              >
                                <Archive className="h-4 w-4 text-[var(--text-muted)]" />
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {data.meta.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-[var(--border-hairline)] px-5 py-3 text-xs text-[var(--text-secondary)]">
              <span>
                Page {data.meta.page} of {data.meta.totalPages} ({data.meta.total} candidates)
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
        </Card>
      )}

      {/* Add / Edit Candidate Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Candidate' : 'Add Candidate'}
        description="Candidate email addresses are normalized and duplicate records are blocked."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit((v) => saveMutation.mutate(v))} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Full Name</label>
              <Input {...register('fullName')} placeholder="Rahul Sharma" />
              {errors.fullName && (
                <p className="mt-1 text-xs text-[#D32A43]">{errors.fullName.message}</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Email</label>
              <Input type="email" {...register('email')} placeholder="rahul@example.com" />
              {errors.email && (
                <p className="mt-1 text-xs text-[#D32A43]">{errors.email.message}</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Phone</label>
              <Input {...register('phone')} placeholder="+91-9876543210" />
              {errors.phone && (
                <p className="mt-1 text-xs text-[#D32A43]">{errors.phone.message}</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Current Company</label>
              <Input {...register('currentCompany')} placeholder="TechNova" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Experience (years)</label>
              <Input type="number" step="0.5" {...register('experienceYears')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Notice Period (days, 0 = Immediate)
              </label>
              <Input type="number" {...register('noticePeriodDays')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Assigned Job</label>
              <select
                {...register('assignedJobId')}
                className="h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                <option value="">Unassigned</option>
                {jobs.map((j) => (
                  <option key={j._id} value={j._id}>
                    {j.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Source</label>
              <select
                {...register('source')}
                className="h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                <option value="MANUAL">Manual</option>
                <option value="REFERRAL">Referral</option>
                <option value="CAREER_PAGE">Career Page</option>
                <option value="AGENCY">Agency</option>
                <option value="CSV_IMPORT">CSV Import</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Current Salary</label>
              <Input type="number" {...register('currentSalary')} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Expected Salary</label>
              <Input type="number" {...register('expectedSalary')} />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Skills (comma-separated)</label>
            <Input {...register('skillsText')} placeholder="React, TypeScript, Node.js" />
          </div>

          {!editing && (
            <div>
              <label className="mb-1 block text-xs font-semibold">Initial Recruiter Note</label>
              <textarea
                rows={2}
                {...register('initialNote')}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-sm focus:border-[#D32A43] focus:outline-none"
                placeholder="Screening impressions..."
              />
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Add Candidate'}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => archiveTarget && archiveMutation.mutate(archiveTarget._id)}
        title="Archive Candidate?"
        description={`Archive "${archiveTarget?.fullName}"? Their profile and audit history remain preserved.`}
        confirmLabel="Archive Candidate"
        destructive
        loading={archiveMutation.isPending}
      />
    </div>
  );
}
