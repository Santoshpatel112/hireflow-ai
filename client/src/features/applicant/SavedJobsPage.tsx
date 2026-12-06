import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, CheckCircle2, MapPin, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { apiRequest, ApiError } from '@/lib/api';
import { Application, SavedJob } from '@/types/domain';

function jobIdOf(value: Application['jobId']): string {
  if (typeof value === 'object' && value) return value._id;
  return typeof value === 'string' ? value : '';
}

export function SavedJobsPage() {
  const queryClient = useQueryClient();

  const { data: savedJobs = [], isLoading, isError } = useQuery({
    queryKey: ['applicant', 'saved-jobs'],
    queryFn: async () => (await apiRequest<SavedJob[]>('/applicant/saved-jobs')).data,
  });

  const { data: myApplications = [] } = useQuery({
    queryKey: ['applicant', 'applications', 'mine'],
    queryFn: async () => (await apiRequest<Application[]>('/applications/mine')).data,
  });

  const appliedJobIds = useMemo(
    () => new Set(myApplications.map((a) => jobIdOf(a.jobId)).filter(Boolean)),
    [myApplications],
  );

  const removeMutation = useMutation({
    mutationFn: (jobId: string) =>
      apiRequest(`/applicant/saved-jobs/${jobId}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Job removed from saved');
      void queryClient.invalidateQueries({ queryKey: ['applicant', 'saved-jobs'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to remove saved job');
    },
  });

  const applyMutation = useMutation({
    mutationFn: (jobId: string) =>
      apiRequest('/applications', { method: 'POST', body: JSON.stringify({ jobId }) }),
    onSuccess: () => {
      toast.success('Application submitted successfully');
      void queryClient.invalidateQueries({ queryKey: ['applicant', 'applications'] });
      void queryClient.invalidateQueries({ queryKey: ['applicant', 'summary'] });
      void queryClient.invalidateQueries({ queryKey: ['applicant', 'saved-jobs'] });
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'DUPLICATE_RECORD') {
        toast.info('You have already applied for this job');
        void queryClient.invalidateQueries({ queryKey: ['applicant', 'applications'] });
        return;
      }
      if (err instanceof ApiError && err.status === 404) {
        toast.error('This job is no longer open for applications');
        return;
      }
      toast.error(err instanceof ApiError ? err.message : 'Failed to submit application');
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <p className="text-sm font-semibold text-[#D32A43]">
            Unable to load your saved jobs. Please try again later.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">
          Your Shortlist
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Saved Jobs</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Roles you bookmarked to review or apply to later.
        </p>
      </div>

      {savedJobs.length === 0 ? (
        <EmptyState
          icon={<Bookmark className="h-6 w-6" />}
          title="No saved jobs"
          description="Save interesting roles while exploring so you can revisit them anytime."
          action={
            <Link to="/explore-jobs">
              <Button>Explore Jobs</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {savedJobs.map((item) => {
            const job = item.jobId;
            if (!job) {
              return (
                <Card key={item._id}>
                  <CardContent className="flex items-center justify-between gap-4 p-5">
                    <p className="text-sm text-[var(--text-muted)]">
                      This saved job is no longer available.
                    </p>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removeMutation.mutate(item._id)}
                      disabled={removeMutation.isPending}
                    >
                      <Trash2 className="h-4 w-4 text-[#D32A43]" />
                      Remove
                    </Button>
                  </CardContent>
                </Card>
              );
            }
            const applied = appliedJobIds.has(job._id);
            return (
              <Card key={item._id} className="transition hover:border-[#D32A43]/40">
                <CardContent className="flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/explore-jobs/${job._id}`}
                        className="text-base font-bold text-[var(--text-primary)] hover:text-[#D32A43]"
                      >
                        {job.title}
                      </Link>
                      {job.status === 'OPEN' && <Badge variant="success">Open</Badge>}
                      {job.department && <Badge>{job.department}</Badge>}
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {job.location}
                      </span>
                      {job.employmentType && (
                        <span>{job.employmentType.replace('_', ' ')}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Link to={`/explore-jobs/${job._id}`}>
                      <Button variant="outline" size="sm">
                        View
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
                        Apply
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${job.title}`}
                      onClick={() => removeMutation.mutate(job._id)}
                      disabled={removeMutation.isPending}
                    >
                      <Trash2 className="h-4 w-4 text-[#D32A43]" />
                      Remove
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
