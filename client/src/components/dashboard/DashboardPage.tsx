import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Bot,
  Briefcase,
  Check,
  Clock,
  FileSpreadsheet,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/feedback';
import { useAuth } from '@/hooks/useAuth';
import { apiRequest, ApiError } from '@/lib/api';
import { Candidate, Job, PendingAction, STAGE_LABELS } from '@/types/domain';

interface DashboardOverview {
  kpis: {
    totalJobs: number;
    activeJobs: number;
    totalCandidates: number;
    shortlistedCandidates: number;
    candidatesInInterviews: number;
    offersReleased: number;
    hiredCandidates: number;
    rejectedCandidates: number;
  };
  charts: {
    stageDistribution: Array<{ stage: string; count: number }>;
    pipelineFunnel: Array<{ stage: string; count: number }>;
    applicationsOverTime: Array<{ date: string; count: number }>;
    jobDistribution: Array<{ jobId: string; title: string; count: number }>;
  };
  lists: {
    recentCandidates: Candidate[];
    openJobs: Job[];
    pendingApprovals: PendingAction[];
    recentActivity: Array<{
      _id: string;
      action: string;
      entityType: string;
      createdAt: string;
      actorId?: { fullName?: string; role?: string };
    }>;
    recentImports: Array<{
      _id: string;
      fileName: string;
      status: string;
      summary: { totalRows: number; importedRows: number };
      createdAt: string;
    }>;
  };
}

export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isLoading, isError } = useQuery({
    queryKey: ['dashboard', 'overview'],
    queryFn: async () => {
      const res = await apiRequest<DashboardOverview>('/dashboard/overview');
      return res.data;
    },
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/approvals/${id}/approve`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => {
      toast.success('Action approved and executed');
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      void queryClient.invalidateQueries({ queryKey: ['candidates'] });
      void queryClient.invalidateQueries({ queryKey: ['pipeline'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Approval failed');
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/approvals/${id}/reject`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => {
      toast.success('Proposal rejected');
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Rejection failed');
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-28 w-full" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <p className="text-sm font-semibold text-[#D32A43]">
            Unable to load dashboard metrics. Please verify the backend connection.
          </p>
        </CardContent>
      </Card>
    );
  }

  const { kpis, charts, lists } = data;
  const canApprove = user && user.role !== 'VIEWER';

  const primaryKpis = [
    { label: 'Total Jobs', value: kpis.totalJobs, sub: `${kpis.activeJobs} active`, to: '/jobs' },
    { label: 'Total Candidates', value: kpis.totalCandidates, sub: 'In organization', to: '/candidates' },
    { label: 'Shortlisted', value: kpis.shortlistedCandidates, sub: 'Ready for interviews', to: '/candidates?stage=SHORTLISTED' },
    { label: 'In Interviews', value: kpis.candidatesInInterviews, sub: 'Screening to HR', to: '/pipeline' },
  ];

  const secondaryKpis = [
    { label: 'Active Jobs', value: kpis.activeJobs, icon: Briefcase, to: '/jobs' },
    { label: 'Offers Released', value: kpis.offersReleased, icon: ShieldCheck, to: '/candidates?stage=OFFERED' },
    { label: 'Hired Candidates', value: kpis.hiredCandidates, icon: Users, to: '/candidates?stage=HIRED' },
    { label: 'Rejected', value: kpis.rejectedCandidates, icon: Clock, to: '/candidates?stage=REJECTED' },
  ];

  const quickAiPrompts = [
    'Who can join within 15 days?',
    'Find candidates with React and Node.js',
    'Summarize our hiring pipeline',
    'What does our recruitment policy say about interviews?',
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">
            Recruitment Overview
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Welcome back, {user?.fullName.split(' ')[0]}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Live recruitment metrics, pipeline velocity, and pending AI governance approvals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/ai-assistant">
            <Button variant="plum" size="sm">
              <Bot className="h-4 w-4" />
              Ask AI Assistant
            </Button>
          </Link>
          {user && ['ADMIN', 'RECRUITER'].includes(user.role) && (
            <Link to="/jobs">
              <Button size="sm">
                Manage Jobs
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Defitex Signature Interactive 4-Column Metric Strip */}
      <Card className="overflow-hidden">
        <div className="grid grid-cols-2 divide-y sm:grid-cols-4 sm:divide-x sm:divide-y-0 divide-[var(--border-hairline)]">
          {primaryKpis.map((item) => (
            <Link
              key={item.label}
              to={item.to}
              className="group p-6 transition-colors hover:bg-[var(--bg-surface-subtle)]/50"
            >
              <p className="text-3xl font-extrabold tracking-tight text-[var(--brand-plum)] tabular-nums sm:text-4xl group-hover:text-[#D32A43] transition-colors">
                {item.value}
              </p>
              <p className="mt-1.5 text-sm font-semibold text-[var(--text-primary)]">{item.label}</p>
              <p className="text-xs text-[var(--text-muted)]">{item.sub}</p>
            </Link>
          ))}
        </div>
      </Card>

      {/* Defitex Plum-to-Crimson Interactive AI Command Banner */}
      <div className="defitex-gradient-banner rounded-2xl p-6 text-white shadow-sm">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-rose-200">
              <Sparkles className="h-3.5 w-3.5" />
              Agentic Recruitment Intelligence
            </p>
            <h2 className="mt-1 text-lg font-extrabold tracking-tight">
              Query live candidates, policies, or propose safe stage transitions
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {quickAiPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => navigate(`/ai-assistant?prompt=${encodeURIComponent(prompt)}`)}
                className="rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#F3ECF5] hover:text-[#280B27]"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Secondary KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {secondaryKpis.map((stat) => {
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

      {/* Charts Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Candidate Stage Distribution</CardTitle>
            <CardDescription>Active candidates across all 9 recruitment stages</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={charts.stageDistribution.map((s) => ({
                  name: STAGE_LABELS[s.stage as keyof typeof STAGE_LABELS] ?? s.stage,
                  count: s.count,
                }))}
                margin={{ top: 10, right: 10, left: -15, bottom: 25 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: 'var(--text-secondary)' }}
                  angle={-25}
                  textAnchor="end"
                  height={55}
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
                <Tooltip />
                <Bar isAnimationActive={false} dataKey="count" fill="#D32A43" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Hiring Pipeline Funnel</CardTitle>
            <CardDescription>Progression from Applied to Hired</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={charts.pipelineFunnel.map((s) => ({
                  name: STAGE_LABELS[s.stage as keyof typeof STAGE_LABELS] ?? s.stage,
                  count: s.count,
                }))}
                margin={{ top: 5, right: 20, left: 30, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis
                  dataKey="name"
                  type="category"
                  width={105}
                  tick={{ fontSize: 11, fill: 'var(--text-secondary)' }}
                />
                <Tooltip />
                <Bar isAnimationActive={false} dataKey="count" fill="#280B27" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Applications Over Time (Last 30 Days)</CardTitle>
            <CardDescription>Daily candidate intake trend</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.applicationsOverTime} margin={{ top: 10, right: 15, left: -15, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area
                  isAnimationActive={false}
                  type="monotone"
                  dataKey="count"
                  stroke="#D32A43"
                  fill="#D32A43"
                  fillOpacity={0.16}
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Job-Wise Candidate Distribution</CardTitle>
            <CardDescription>Active candidates grouped by assigned requisition</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.jobDistribution} margin={{ top: 10, right: 15, left: -15, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="title" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar isAnimationActive={false} dataKey="count" fill="#8C1637" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Operational Panels */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Pending AI Approvals */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Pending AI Approvals</CardTitle>
              <CardDescription>Proposals awaiting human review</CardDescription>
            </div>
            <Link to="/approvals" className="text-xs font-semibold text-[#D32A43] hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {lists.pendingApprovals.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                No pending AI action proposals.
              </p>
            ) : (
              lists.pendingApprovals.map((action) => (
                <div
                  key={action._id}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[var(--text-primary)]">
                      {action.targetLabel}
                    </p>
                    <Badge variant="warning">{action.actionType}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">{action.reason}</p>
                  {canApprove && (
                    <div className="mt-3 flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="success"
                        onClick={() => approveMutation.mutate(action._id)}
                        disabled={approveMutation.isPending}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => rejectMutation.mutate(action._id)}
                        disabled={rejectMutation.isPending}
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Recent Candidates & Open Jobs */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Candidates</CardTitle>
              <CardDescription>Latest applicants in pipeline</CardDescription>
            </div>
            <Link to="/candidates" className="text-xs font-semibold text-[#D32A43] hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {lists.recentCandidates.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                No candidates added yet.
              </p>
            ) : (
              lists.recentCandidates.map((c) => (
                <Link
                  key={c._id}
                  to={`/candidates/${c._id}`}
                  className="flex items-center justify-between rounded-xl border border-transparent px-3 py-2 transition hover:border-[var(--border-hairline)] hover:bg-[var(--bg-canvas)]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                      {c.fullName}
                    </p>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                      {c.experienceYears} yrs • {c.noticePeriodDays}d notice
                    </p>
                  </div>
                  <Badge variant="crimson">{STAGE_LABELS[c.stage]}</Badge>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        {/* Recent Activity & Imports */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Activity & Imports</CardTitle>
              <CardDescription>Audit events & CSV batches</CardDescription>
            </div>
            {user && ['ADMIN', 'RECRUITER'].includes(user.role) && (
              <Link to="/audit-logs" className="text-xs font-semibold text-[#D32A43] hover:underline">
                Audit logs
              </Link>
            )}
          </CardHeader>
          <CardContent className="space-y-3">
            {lists.recentImports.slice(0, 2).map((imp) => (
              <div
                key={imp._id}
                className="flex items-center justify-between rounded-xl bg-[var(--bg-surface-subtle)] px-3 py-2 text-xs"
              >
                <span className="flex items-center gap-2 font-medium truncate">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#D32A43] shrink-0" />
                  <span className="truncate">{imp.fileName}</span>
                </span>
                <Badge variant="success">
                  {imp.summary.importedRows}/{imp.summary.totalRows}
                </Badge>
              </div>
            ))}
            <div className="space-y-2 pt-1">
              {lists.recentActivity.slice(0, 5).map((act) => (
                <div key={act._id} className="flex items-center justify-between text-xs">
                  <span className="truncate text-[var(--text-secondary)]">
                    <strong className="text-[var(--text-primary)]">
                      {act.actorId?.fullName ?? 'System'}
                    </strong>{' '}
                    • {act.action.replace(/_/g, ' ').toLowerCase()}
                  </span>
                  <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                    {new Date(act.createdAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
