import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Briefcase,
  CalendarCheck,
  FileText,
  Inbox,
  MapPin,
  ThumbsDown,
  UserCheck,
  RefreshCw,
  Video,
} from 'lucide-react';
import {
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { apiRequest } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/utils';
import {
  APPLICATION_STATUS_LABELS,
  Application,
  ApplicantSummary,
  ApplicationStatus,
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
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus | ''>('');
  const [search, setSearch] = useState('');
  const [rangeDays, setRangeDays] = useState(30);
  const [chartMode, setChartMode] = useState<'activity' | 'status'>('activity');

  const {
    data: summary,
    isLoading,
    isError,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: ['applicant', 'summary', rangeDays],
    queryFn: async () =>
      (await apiRequest<ApplicantSummary>(`/applications/summary?rangeDays=${rangeDays}`)).data,
    refetchInterval: 30_000,
  });

  const {
    data: applications = [],
    isLoading: isApplicationsLoading,
    isError: isApplicationsError,
    refetch: refetchApplications,
  } = useQuery({
    queryKey: ['applicant', 'applications', 'mine'],
    queryFn: async () => (await apiRequest<Application[]>('/applications/mine')).data,
    refetchInterval: 30_000,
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
    { label: 'Total Applications', value: summary.total, icon: FileText, status: '' as const },
    {
      label: 'Under Review',
      value: summary.byStatus.UNDER_REVIEW ?? 0,
      icon: Inbox,
      status: 'UNDER_REVIEW' as const,
    },
    {
      label: 'Shortlisted',
      value: summary.byStatus.SHORTLISTED ?? 0,
      icon: UserCheck,
      status: 'SHORTLISTED' as const,
    },
    {
      label: 'Interview Scheduled',
      value: summary.byStatus.INTERVIEW_SCHEDULED ?? 0,
      icon: CalendarCheck,
      status: 'INTERVIEW_SCHEDULED' as const,
    },
    { label: 'Selected', value: summary.selected, icon: UserCheck, status: 'SELECTED' as const },
    { label: 'Rejected', value: summary.rejected, icon: ThumbsDown, status: 'REJECTED' as const },
  ];

  const visibleApplications = applications.filter((application) => {
    const job = jobRef(application);
    const matchesStatus = !statusFilter || application.status === statusFilter;
    const searchText = `${job.title} ${job.department ?? ''} ${application.status}`.toLowerCase();
    return matchesStatus && searchText.includes(search.trim().toLowerCase());
  });
  const statusChartData = Object.entries(summary.byStatus).map(([status, count]) => ({
    status: status as ApplicationStatus,
    count,
  })).filter((item) => item.count > 0);
  const chartColors = ['#D32A43', '#8C1637', '#F29E4C', '#286F8E', '#6E5B8E', '#3B8A68', '#6B7280', '#A855F7'];
  const upcomingInterviews = applications
    .flatMap((application) => {
      const interview = application.interviewSchedule;
      const timestamp = interview ? Date.parse(interview.date) : Number.NaN;
      if (!interview || !Number.isFinite(timestamp) || timestamp < Date.now()) return [];
      return [{ application, interview, timestamp }];
    })
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(0, 4);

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
            Track every submission, status change, and upcoming interview in one place.
          </p>
        </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => {
                void refetchSummary();
                void refetchApplications();
              }}
            >
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <Link to="/explore-jobs">
              <Button>
                <Briefcase className="h-4 w-4" />
                Explore Jobs
              </Button>
            </Link>
          </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map((stat) => {
          const Icon = stat.icon;
          return (
            <button
              key={stat.label}
              type="button"
              onClick={() => setStatusFilter(stat.status)}
              className="block w-full text-left"
            >
              <Card className="transition-all hover:-translate-y-0.5 hover:border-[#D32A43]/40 hover:shadow-md">
                <CardContent className={`flex items-center justify-between p-5 ${statusFilter === stat.status ? 'ring-2 ring-[#D32A43]/50' : ''}`}>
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
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div>
              <CardTitle>
                {chartMode === 'activity' ? 'Application Activity' : 'Application Status'}
              </CardTitle>
              <CardDescription>
                {chartMode === 'activity'
                  ? 'Your submissions over time'
                  : 'Choose a segment to filter your application list'}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg border border-[var(--border-hairline)] p-1" role="group" aria-label="Application chart type">
                <Button
                  type="button"
                  size="sm"
                  variant={chartMode === 'activity' ? 'default' : 'ghost'}
                  aria-pressed={chartMode === 'activity'}
                  onClick={() => setChartMode('activity')}
                >
                  Activity
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={chartMode === 'status' ? 'default' : 'ghost'}
                  aria-pressed={chartMode === 'status'}
                  onClick={() => setChartMode('status')}
                >
                  Status
                </Button>
              </div>
              {chartMode === 'activity' && (
                <select
                  aria-label="Application activity range"
                  value={rangeDays}
                  onChange={(event) => setRangeDays(Number(event.target.value))}
                  className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs"
                >
                  <option value={7}>7 days</option>
                  <option value={30}>30 days</option>
                  <option value={90}>90 days</option>
                </select>
              )}
            </div>
          </CardHeader>
          <CardContent className="h-80">
            {chartMode === 'activity' ? (
              summary.trend.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={summary.trend} margin={{ top: 12, right: 18, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: 'var(--text-secondary)' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(value: number) => [value, 'Applications']} />
                    <Line
                      type="monotone"
                      dataKey="count"
                      stroke="#D32A43"
                      strokeWidth={3}
                      dot={{ r: 3 }}
                      activeDot={{ r: 6 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-[var(--text-muted)]">
                  Your application activity will appear here.
                </div>
              )
            ) : statusChartData.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusChartData}
                    dataKey="count"
                    nameKey="status"
                    innerRadius={64}
                    outerRadius={108}
                    paddingAngle={3}
                    cursor="pointer"
                    onClick={(entry: { status?: ApplicationStatus; payload?: { status?: ApplicationStatus } }) => {
                      const status = entry.status ?? entry.payload?.status;
                      if (status) {
                        setStatusFilter((current) => (current === status ? '' : status));
                      }
                    }}
                  >
                    {statusChartData.map((item, index) => (
                      <Cell key={item.status} fill={chartColors[index % chartColors.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: number, status: ApplicationStatus) => [
                      value,
                      APPLICATION_STATUS_LABELS[status] ?? status,
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-[var(--text-muted)]">
                Status analytics will appear after your first application.
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Upcoming Interviews</CardTitle>
            <CardDescription>Your next scheduled conversations</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {upcomingInterviews.length ? (
              upcomingInterviews.map(({ application, interview }) => {
                const job = jobRef(application);
                return (
                  <div
                    key={application._id}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
                  >
                    <p className="text-sm font-bold">{job.title}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                      <CalendarCheck className="h-3.5 w-3.5 text-[#D32A43]" />
                      {formatDateTime(interview.date)}
                    </p>
                    <p className="mt-1 flex items-center gap-1 text-xs text-[var(--text-muted)]">
                      {interview.duration} minutes
                      {interview.location && (
                        <>
                          · <MapPin className="h-3 w-3" /> {interview.location}
                        </>
                      )}
                    </p>
                    {interview.meetingLink && (
                      <a
                        href={interview.meetingLink}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#D32A43] hover:underline"
                      >
                        <Video className="h-3.5 w-3.5" />
                        Join interview
                      </a>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="flex min-h-48 flex-col items-center justify-center text-center">
                <CalendarCheck className="mb-2 h-6 w-6 text-[var(--text-muted)]" />
                <p className="text-sm font-semibold">No upcoming interviews</p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Scheduled interviews will appear here.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent Applications</CardTitle>
            <CardDescription>
              {statusFilter ? `Filtered by ${APPLICATION_STATUS_LABELS[statusFilter]}` : 'Search and track every application'}
            </CardDescription>
          </div>
          <Link to="/my-applications" className="text-xs font-semibold text-[#D32A43] hover:underline">View all</Link>
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex flex-col gap-2 sm:flex-row">
            <Input
              aria-label="Search applications"
              placeholder="Search by job title or status..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {statusFilter && (
              <Button variant="outline" onClick={() => setStatusFilter('')}>Clear status filter</Button>
            )}
          </div>
          {isApplicationsLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : isApplicationsError ? (
            <div className="py-8 text-center text-sm font-semibold text-[#D32A43]">
              Unable to load your applications. Refresh to try again.
            </div>
          ) : applications.length === 0 ? (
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
          ) : visibleApplications.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--text-muted)]">No applications match these filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] text-xs text-[var(--text-muted)]">
                    <th className="px-3 py-3 font-semibold">Job</th>
                    <th className="px-3 py-3 font-semibold">Department</th>
                    <th className="px-3 py-3 font-semibold">Applied</th>
                    <th className="px-3 py-3 font-semibold">Status</th>
                    <th className="px-3 py-3 font-semibold">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {visibleApplications.map((app) => {
                    const ref = jobRef(app);
                    return (
                      <tr key={app._id} className="hover:bg-[var(--bg-canvas)]">
                        <td className="px-3 py-3 font-semibold">
                          {ref.id ? <Link className="hover:text-[#D32A43]" to={`/explore-jobs/${ref.id}`}>{ref.title}</Link> : ref.title}
                        </td>
                        <td className="px-3 py-3 text-[var(--text-secondary)]">{ref.department ?? '—'}</td>
                        <td className="px-3 py-3 text-[var(--text-secondary)]">{formatDate(app.appliedAt)}</td>
                        <td className="px-3 py-3"><Badge variant={statusVariant(app.status)}>{APPLICATION_STATUS_LABELS[app.status]}</Badge></td>
                        <td className="px-3 py-3">
                          {app.interviewSchedule ? (
                            <span className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)]">
                              <CalendarCheck className="h-3.5 w-3.5 text-[#D32A43]" />
                              {formatDate(app.interviewSchedule.date)}
                            </span>
                          ) : (
                            <Link to="/my-applications" className="text-xs font-semibold text-[#D32A43] hover:underline">View details</Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
