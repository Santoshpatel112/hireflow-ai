import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bookmark,
  BookmarkCheck,
  Briefcase,
  CheckCircle2,
  MapPin,
  Search,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { apiRequest, ApiError } from '@/lib/api';
import { Application, Job, PaginationMeta, SavedJob } from '@/types/domain';

function jobIdOf(value: Application['jobId']): string {
  if (typeof value === 'object' && value) return value._id;
  return typeof value === 'string' ? value : '';
}

export function ExploreJobsPage() {
  const queryClient = useQueryClient();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['jobs', q, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '10' });
      if (q.trim()) params.set('q', q.trim());
      const res = await apiRequest<Job[]>(`/jobs?${params.toString()}`);
      return { items: res.data, meta: res.meta as PaginationMeta };
    },
  });

  const { data: myApplications = [] } = useQuery({
    queryKey: ['applicant', 'applications', 'mine'],
    queryFn: async () => (await apiRequest<Application[]>('/applications/mine')).data,
  });

  const { data: savedJobs = [] } = useQuery({
    queryKey: ['applicant', 'saved-jobs'],
    queryFn: async () => (await apiRequest<SavedJob[]>('/applicant/saved-jobs')).data,
  });

  const appliedJobIds = useMemo(
    () => new Set(myApplications.map((a) => jobIdOf(a.jobId)).filter(Boolean)),
    [myApplications],
  );

  const savedJobIds = useMemo(
    () => new Set(savedJobs.map((s) => s.jobId?._id).filter((id): id is string => Boolean(id))),
    [savedJobs],
  );

  const invalidateApplicantData = () => {
    void queryClient.invalidateQueries({ queryKey: ['applicant', 'applications'] });
    void queryClient.invalidateQueries({ queryKey: ['applicant', 'summary'] });
    void queryClient.invalidateQueries({ queryKey: ['applicant', 'saved-jobs'] });
    void queryClient.invalidateQueries({ queryKey: ['jobs'] });
  };

  const applyMutation = useMutation({
    mutationFn: (jobId: string) =>
      apiRequest('/applications', { method: 'POST', body: JSON.stringify({ jobId }) }),
    onSuccess: () => {
      toast.success('Application submitted successfully');
      invalidateApplicantData();
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'DUPLICATE_RECORD') {
        toast.info('You have already applied for this job');
        invalidateApplicantData();
        return;
      }
      if (err instanceof ApiError && err.status === 404) {
        toast.error('This job is no longer open for applications');
        invalidateApplicantData();
        return;
      }
      toast.error(err instanceof ApiError ? err.message : 'Failed to submit application');
    },
  });

  const saveMutation = useMutation({
    mutationFn: ({ jobId, save }: { jobId: string; save: boolean }) =>
      save
        ? apiRequest('/applicant/saved-jobs', {
            method: 'POST',
            body: JSON.stringify({ jobId }),
          })
        : apiRequest(`/applicant/saved-jobs/${jobId}`, { method: 'DELETE' }),
    onSuccess: (_res, variables) => {
      toast.success(variables.save ? 'Job saved' : 'Job removed from saved');
      void queryClient.invalidateQueries({ queryKey: ['applicant', 'saved-jobs'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update saved jobs');
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">Open Roles</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Explore Jobs</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Browse open positions and apply to the roles that fit your experience.
        </p>
      </div>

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
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : isError ? (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-sm font-semibold text-[#D32A43]">
              Unable to load open jobs. Please try again later.
            </p>
          </CardContent>
        </Card>
      ) : !data?.items.length ? (
        <EmptyState
          icon={<Briefcase className="h-6 w-6" />}
          title="No open jobs found"
          description="There are no open positions matching your search right now."
        />
      ) : (
        <div className="space-y-3">
          {data.items.map((job) => {
            const applied = appliedJobIds.has(job._id);
            const saved = savedJobIds.has(job._id);
            return (
              <Card key={job._id} className="transition hover:border-[#D32A43]/40">
                <CardContent className="flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-start">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/explore-jobs/${job._id}`}
                        className="text-base font-bold text-[var(--text-primary)] hover:text-[#D32A43]"
                      >
                        {job.title}
                      </Link>
                      <Badge>{job.department}</Badge>
                      {job.status === 'OPEN' && <Badge variant="success">Open</Badge>}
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
                      {job.salaryRange?.max > 0 && (
                        <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                          {job.salaryRange.currency} {job.salaryRange.min.toLocaleString()}–
                          {job.salaryRange.max.toLocaleString()}
                        </span>
                      )}
                    </div>
                    {job.requiredSkills.length > 0 && (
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
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Link to={`/explore-jobs/${job._id}`}>
                      <Button variant="outline" size="sm">
                        View Details
                      </Button>
                    </Link>
                    {applied ? (
                      <Button variant="outline" size="sm" disabled>
                        <CheckCircle2 className="h-4 w-4" />
                        Already Applied
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => applyMutation.mutate(job._id)}
                        disabled={applyMutation.isPending}
                      >
                        Apply Now
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={saved ? `Unsave ${job.title}` : `Save ${job.title}`}
                      onClick={() => saveMutation.mutate({ jobId: job._id, save: !saved })}
                      disabled={saveMutation.isPending}
                    >
                      {saved ? (
                        <BookmarkCheck className="h-4 w-4 text-[#D32A43]" />
                      ) : (
                        <Bookmark className="h-4 w-4 text-[var(--text-muted)]" />
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}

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
    </div>
  );
}
