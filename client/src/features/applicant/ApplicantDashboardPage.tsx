import { useQuery } from '@tanstack/react-query';
import {
  Bookmark,
  Briefcase,
  CalendarCheck,
  FileText,
  Inbox,
  ThumbsDown,
  UserCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { useAuth } from '@/hooks/useAuth';
import { apiRequest } from '@/lib/api';
import {
  APPLICATION_STATUS_LABELS,
  Application,
  ApplicantSummary,
  ApplicationStatus,
  SavedJob,
} from '@/types/domain';

function statusVariant(status: ApplicationStatus) {
  switch (status) {
    case 'SELECTED':
      return 'success' as const;
    case 'REJECTED':
    case 'WITHDRAWN':
      return 'danger' as const;
    case 'SHORTLISTED':
    case 'INTERVIEW_SCHEDULED':
    case 'INTERVIEW_COMPLETED':
      return 'info' as const;
    case 'UNDER_REVIEW':
      return 'warning' as const;
    default:
      return 'crimson' as const;
  }
}

function jobRef(app: Application): { id: string; title: string; department?: string } {
  if (typeof app.jobId === 'object' && app.jobId) {
    return { id: app.jobId._id, title: app.jobId.title, department: app.jobId.department };
  }
  return { id: typeof app.jobId === 'string' ? app.jobId : '', title: 'Job' };
}

export function ApplicantDashboardPage() {
  const { user } = useAuth();

  const { data: summary, isLoading, isError } = useQuery({
    queryKey: ['applicant', 'summary'],
    queryFn: async () => (await apiRequest<ApplicantSummary>('/applications/summary')).data,
  });

  const { data: savedJobs = [] } = useQuery({
    queryKey: ['applicant', 'saved-jobs'],
    queryFn: async () => (await apiRequest<SavedJob[]>('/applicant/saved-jobs')).data,
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (isError || !summary) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <p className="text-sm font-semibold text-[#D32A43]">
            Unable to load your dashboard. Please try again later.
          </p>
        </CardContent>
      </Card>
    );
  }

  const kpis = [
    { label: 'Total Applications', value: summary.total, icon: FileText, to: '/my-applications' },
    { label: 'Active', value: summary.active, icon: Inbox, to: '/my-applications' },
    {
      label: 'Interviews',
      value: summary.interviews,
      icon: CalendarCheck,
      to: '/my-applications',
    },
    { label: 'Selected', value: summary.selected, icon: UserCheck, to: '/my-applications' },
    { label: 'Not Selected', value: summary.rejected, icon: ThumbsDown, to: '/my-applications' },
    { label: 'Saved Jobs', value: savedJobs.length, icon: Bookmark, to: '/saved-jobs' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">
            Applicant Overview
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
            Welcome back, {user?.fullName.split(' ')[0]}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Track your applications, interviews, and saved roles in one place.
          </p>
        </div>
        <Link to="/explore-jobs">
          <Button>
            <Briefcase className="h-4 w-4" />
            Explore Jobs
          </Button>
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link key={stat.label} to={stat.to} className="block">
              <Card className="transition-all hover:-translate-y-0.5 hover:border-[#D32A43]/40 hover:shadow-md">
                <CardContent className="flex items-center justify-between p-5">
                  <div>
                    <p className="text-xs font-medium text-[var(--text-secondary)]">{stat.label}</p>
                    <p className="mt-1 text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
                      {stat.value}
                    </p>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] text-[#D32A43]">
                    <Icon className="h-5 w-5" />
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent Applications</CardTitle>
            <CardDescription>Your latest job applications and their current status</CardDescription>
          </div>
          <Link
            to="/my-applications"
            className="text-xs font-semibold text-[#D32A43] hover:underline"
          >
            View all
          </Link>
        </CardHeader>
        <CardContent>
          {summary.total === 0 ? (
            <EmptyState
              icon={<Briefcase className="h-6 w-6" />}
              title="No applications yet"
              description="Start exploring open roles and submit your first application."
              action={
                <Link to="/explore-jobs">
                  <Button>Explore Jobs</Button>
                </Link>
              }
            />
          ) : summary.recentApplications.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">
              No recent applications to show.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {summary.recentApplications.map((app) => {
                const ref = jobRef(app);
                return (
                  <Link
                    key={app._id}
                    to={ref.id ? `/explore-jobs/${ref.id}` : '/explore-jobs'}
                    className="flex items-center justify-between gap-3 py-3 transition hover:opacity-80"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                        {ref.title}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {ref.department ? `${ref.department} • ` : ''}
                        Applied {new Date(app.appliedAt).toLocaleDateString()}
                      </p>
                    </div>
                    <Badge variant={statusVariant(app.status)}>
                      {APPLICATION_STATUS_LABELS[app.status]}
                    </Badge>
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
