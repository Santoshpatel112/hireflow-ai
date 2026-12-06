import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { apiRequest, ApiError } from '@/lib/api';
import { Application, Job, SavedJob } from '@/types/domain';

function jobIdOf(value: Application['jobId']): string {
  if (typeof value === 'object' && value) return value._id;
  return typeof value === 'string' ? value : '';
}

export function ExploreJobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();

  const { data: job, isLoading, isError } = useQuery({
    queryKey: ['job', id],
    queryFn: async () => (await apiRequest<Job>(`/jobs/${id}`)).data,
    enabled: Boolean(id),
    retry: false,
  });

  const { data: myApplications = [] } = useQuery({
    queryKey: ['applicant', 'applications', 'mine'],
    queryFn: async () => (await apiRequest<Application[]>('/applications/mine')).data,
  });

  const { data: savedJobs = [] } = useQuery({
    queryKey: ['applicant', 'saved-jobs'],
    queryFn: async () => (await apiRequest<SavedJob[]>('/applicant/saved-jobs')).data,
  });

  const applied = useMemo(
    () => myApplications.some((a) => jobIdOf(a.jobId) === id),
    [myApplications, id],
  );

  const saved = useMemo(
    () => savedJobs.some((s) => s.jobId?._id === id),
    [savedJobs, id],
  );

  const invalidateApplicantData = () => {
    void queryClient.invalidateQueries({ queryKey: ['applicant', 'applications'] });
    void queryClient.invalidateQueries({ queryKey: ['applicant', 'summary'] });
    void queryClient.invalidateQueries({ queryKey: ['applicant', 'saved-jobs'] });
    void queryClient.invalidateQueries({ queryKey: ['jobs'] });
  };

  const applyMutation = useMutation({
    mutationFn: () =>
      apiRequest('/applications', { method: 'POST', body: JSON.stringify({ jobId: id }) }),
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
    mutationFn: (nextSaved: boolean) =>
      nextSaved
        ? apiRequest('/applicant/saved-jobs', {
            method: 'POST',
            body: JSON.stringify({ jobId: id }),
          })
        : apiRequest(`/applicant/saved-jobs/${id}`, { method: 'DELETE' }),
    onSuccess: (_res, nextSaved) => {
      toast.success(nextSaved ? 'Job saved' : 'Job removed from saved');
      void queryClient.invalidateQueries({ queryKey: ['applicant', 'saved-jobs'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update saved jobs');
    },
  });

  if (isLoading) {
    return <Skeleton className="h-96 w-full" />;
  }

  if (isError || !job) {
    return (
      <EmptyState
        icon={<Briefcase className="h-6 w-6" />}
        title="Job not available"
        description="This job is no longer open or may have been closed by the employer."
        action={
          <Link to="/explore-jobs">
            <Button variant="outline">Back to Explore Jobs</Button>
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link to="/explore-jobs">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4" />
            Back to Explore Jobs
          </Button>
        </Link>
      </div>

      <Card>
        <CardContent className="p-6">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-extrabold">{job.title}</h1>
            {job.status === 'OPEN' && <Badge variant="success">Open</Badge>}
            <Badge>{job.department}</Badge>
          </div>
          <div className="mt-2 flex flex-wrap gap-4 text-sm text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-[#D32A43]" />
              {job.location}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Briefcase className="h-4 w-4 text-[#D32A43]" />
              {job.experienceMin}–{job.experienceMax} years • {job.employmentType.replace('_', ' ')}
            </span>
            {job.salaryRange?.max > 0 && (
              <span>
                {job.salaryRange.currency} {job.salaryRange.min.toLocaleString()} –{' '}
                {job.salaryRange.max.toLocaleString()}
              </span>
            )}
            {job.closesAt && (
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="h-4 w-4 text-[#D32A43]" />
                Closes {new Date(job.closesAt).toLocaleDateString()}
              </span>
            )}
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {job.requiredSkills.map((skill) => (
              <Badge key={skill} variant="crimson">
                {skill}
              </Badge>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            {applied ? (
              <Button variant="outline" disabled>
                <CheckCircle2 className="h-4 w-4" />
                Already Applied
              </Button>
            ) : (
              <Button onClick={() => applyMutation.mutate()} disabled={applyMutation.isPending}>
                Apply Now
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => saveMutation.mutate(!saved)}
              disabled={saveMutation.isPending}
            >
              {saved ? (
                <>
                  <BookmarkCheck className="h-4 w-4 text-[#D32A43]" />
                  Saved
                </>
              ) : (
                <>
                  <Bookmark className="h-4 w-4" />
                  Save Job
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <h2 className="text-base font-bold">Job Description</h2>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[var(--text-secondary)]">
            {job.description}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
