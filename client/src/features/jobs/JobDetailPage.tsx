import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Briefcase, MapPin } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { apiRequest } from '@/lib/api';
import { Candidate, Job, STAGE_LABELS } from '@/types/domain';

interface JobDetailsResponse extends Job {
  analytics: {
    totalCandidates: number;
    stageBreakdown: Array<{ stage: string; count: number }>;
  };
}

export function JobDetailPage() {
  const { id } = useParams<{ id: string }>();

  const { data: job, isLoading, isError } = useQuery({
    queryKey: ['jobs', id],
    queryFn: async () => {
      const res = await apiRequest<JobDetailsResponse>(`/jobs/${id}`);
      return res.data;
    },
    enabled: Boolean(id),
    retry: false,
  });

  const { data: candidates = [] } = useQuery({
    queryKey: ['candidates', 'for-job', id],
    queryFn: async () => {
      const res = await apiRequest<Candidate[]>(`/candidates?jobId=${id}&limit=50`);
      return res.data;
    },
    enabled: Boolean(id),
  });

  if (isLoading) {
    return <Skeleton className="h-96 w-full" />;
  }

  if (isError || !job) {
    return (
      <EmptyState
        icon={<Briefcase className="h-6 w-6" />}
        title="Job posting not found"
        description="This requisition does not exist or belongs to another workspace."
        action={
          <Link to="/jobs">
            <Button variant="outline">Back to Jobs</Button>
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link to="/jobs">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4" />
            Back to Jobs
          </Button>
        </Link>
        <Link to={`/pipeline?jobId=${job._id}`}>
          <Button size="sm">Open Pipeline Board</Button>
        </Link>
      </div>

      <Card>
        <CardContent className="p-6">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-extrabold">{job.title}</h1>
            <Badge variant={job.status === 'OPEN' ? 'success' : 'default'}>{job.status}</Badge>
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
          </div>
          <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-[var(--text-secondary)]">
            {job.description}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {job.requiredSkills.map((skill) => (
              <Badge key={skill} variant="crimson">
                {skill}
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Stage Breakdown ({job.analytics.totalCandidates})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {job.analytics.stageBreakdown.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No candidates assigned yet.</p>
            ) : (
              job.analytics.stageBreakdown.map((item) => (
                <div key={item.stage} className="flex items-center justify-between text-sm">
                  <span>{STAGE_LABELS[item.stage as keyof typeof STAGE_LABELS] ?? item.stage}</span>
                  <span className="font-bold tabular-nums">{item.count}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Associated Candidates</CardTitle>
          </CardHeader>
          <CardContent>
            {candidates.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No candidates assigned to this job.</p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {candidates.map((c) => (
                  <Link
                    key={c._id}
                    to={`/candidates/${c._id}`}
                    className="flex items-center justify-between py-3 hover:opacity-80"
                  >
                    <div>
                      <p className="text-sm font-bold">{c.fullName}</p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {c.email} • {c.experienceYears} yrs • {c.noticePeriodDays}d notice
                      </p>
                    </div>
                    <Badge variant="crimson">{STAGE_LABELS[c.stage]}</Badge>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
