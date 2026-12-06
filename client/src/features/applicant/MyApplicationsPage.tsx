import { useQuery } from '@tanstack/react-query';
import { Copy, FileText, MapPin, Video } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { apiRequest, getApiUrl } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/utils';
import {
  APPLICATION_STATUS_LABELS,
  Application,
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

function copyId(id: string) {
  void navigator.clipboard
    .writeText(id)
    .then(() => toast.success('Application ID copied'))
    .catch(() => toast.error('Unable to copy application ID'));
}

async function downloadApplicationResume(applicationId: string, fileName: string) {
  const res = await fetch(getApiUrl(`/applications/${applicationId}/resume`), {
    credentials: 'include',
  });
  if (!res.ok) throw new Error('Resume download failed');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function MyApplicationsPage() {
  const { data: applications = [], isLoading, isError } = useQuery({
    queryKey: ['applicant', 'applications', 'mine'],
    queryFn: async () => (await apiRequest<Application[]>('/applications/mine')).data,
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <p className="text-sm font-semibold text-[#D32A43]">
            Unable to load your applications. Please try again later.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">
          Application Tracker
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">My Applications</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Track the status of every role you have applied for.
        </p>
      </div>

      {applications.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title="No applications yet"
          description="Explore open roles and submit your first application to see it here."
          action={
            <Link to="/explore-jobs">
              <Button>Explore Jobs</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {applications.map((app) => {
            const ref = jobRef(app);
            const interview = app.interviewSchedule;
            return (
              <Card key={app._id} className="transition hover:border-[#D32A43]/40">
                <CardContent className="space-y-4 p-5">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="min-w-0">
                      {ref.id ? (
                        <Link
                          to={`/explore-jobs/${ref.id}`}
                          className="text-base font-bold text-[var(--text-primary)] hover:text-[#D32A43]"
                        >
                          {ref.title}
                        </Link>
                      ) : (
                        <p className="text-base font-bold text-[var(--text-primary)]">
                          {ref.title}
                        </p>
                      )}
                      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                        {ref.department ?? 'Application details'}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                        <span>Applied {formatDate(app.appliedAt)}</span>
                        <span className="inline-flex items-center gap-1">
                          <span className="font-mono">
                            {app._id.slice(0, 10)}…{app._id.slice(-4)}
                          </span>
                          <button
                            type="button"
                            aria-label="Copy application ID"
                            onClick={() => copyId(app._id)}
                            className="text-[var(--text-muted)] hover:text-[#D32A43]"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {app.resume && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            void downloadApplicationResume(app._id, app.resume!.fileName).catch(() =>
                              toast.error('Unable to download resume'),
                            )
                          }
                        >
                          <FileText className="h-4 w-4" />
                          Resume
                        </Button>
                      )}
                      <Badge variant={statusVariant(app.status)}>
                        {APPLICATION_STATUS_LABELS[app.status]}
                      </Badge>
                    </div>
                  </div>

                  {interview && (
                    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-xs">
                      <p className="mb-1.5 font-bold uppercase tracking-wider text-[#D32A43]">
                        Interview Scheduled
                      </p>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        <span>
                          <span className="text-[var(--text-muted)]">Date:</span>{' '}
                          <strong>{formatDateTime(interview.date)}</strong>
                        </span>
                        <span>
                          <span className="text-[var(--text-muted)]">Duration:</span>{' '}
                          <strong>{interview.duration} mins</strong>
                        </span>
                        {interview.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-[#D32A43]" />
                            {interview.location}
                          </span>
                        )}
                        {interview.meetingLink && (
                          <a
                            href={interview.meetingLink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#D32A43] hover:underline"
                          >
                            <Video className="h-3.5 w-3.5" />
                            Join meeting
                          </a>
                        )}
                      </div>
                      {interview.notes && (
                        <p className="mt-1.5 text-[var(--text-secondary)]">{interview.notes}</p>
                      )}
                    </div>
                  )}

                  {app.statusHistory.length > 0 && (
                    <div className="space-y-2 border-t border-[var(--border-hairline)] pt-3">
                      {[...app.statusHistory].reverse().map((h, idx) => (
                        <div key={idx} className="relative border-l-2 border-[#D32A43]/40 pl-4">
                          <div className="absolute -left-[5px] top-1 h-2 w-2 rounded-full bg-[#D32A43]" />
                          <p className="text-xs font-bold">
                            {h.fromStatus
                              ? `${APPLICATION_STATUS_LABELS[h.fromStatus]} → `
                              : ''}
                            {APPLICATION_STATUS_LABELS[h.toStatus]}
                          </p>
                          {h.reason && (
                            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{h.reason}</p>
                          )}
                          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                            {formatDateTime(h.changedAt)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
