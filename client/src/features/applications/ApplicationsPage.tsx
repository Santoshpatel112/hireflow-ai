import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiRequest, getApiUrl, ApiError } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/utils';
import { Application, APPLICATION_STATUS_LABELS, PaginationMeta } from '@/types/domain';
import { useSearchParams } from 'react-router-dom';

function toLocalDateTimeValue(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

export function ApplicationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [q, setQ] = useState('');
  const status = searchParams.get('status') ?? '';
  const jobId = searchParams.get('jobId') ?? '';
  const [selected, setSelected] = useState<Application | null>(null);
  const [adminNotes, setAdminNotes] = useState('');
  const [interviewDate, setInterviewDate] = useState('');
  const [interviewDuration, setInterviewDuration] = useState(30);
  const [interviewLocation, setInterviewLocation] = useState('');
  const [meetingLink, setMeetingLink] = useState('');
  const [interviewNotes, setInterviewNotes] = useState('');
  const queryClient = useQueryClient();
  const closeDetails = () => {
    setSelected(null);
    if (searchParams.has('applicationId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('applicationId');
      setSearchParams(next);
    }
  };

  const { data, isLoading, isError } = useQuery({
    queryKey: ['applications', q, status, jobId],
    queryFn: async () => {
      const params = new URLSearchParams({ limit: '50' });
      if (q) params.set('q', q);
      if (status) params.set('status', status);
      if (jobId) params.set('jobId', jobId);
      const res = await apiRequest<Application[]>(`/applications?${params}`);
      return { items: res.data, meta: res.meta as PaginationMeta };
    },
  });

  useEffect(() => {
    const applicationId = searchParams.get('applicationId');
    if (applicationId && data?.items) {
      setSelected(data.items.find((application) => application._id === applicationId) ?? null);
    }
  }, [data?.items, searchParams]);

  useEffect(() => {
    if (!selected) return;
    setAdminNotes(selected.adminNotes ?? '');
    setInterviewDate(toLocalDateTimeValue(selected.interviewSchedule?.date));
    setInterviewDuration(selected.interviewSchedule?.duration ?? 30);
    setInterviewLocation(selected.interviewSchedule?.location ?? '');
    setMeetingLink(selected.interviewSchedule?.meetingLink ?? '');
    setInterviewNotes(selected.interviewSchedule?.notes ?? '');
  }, [selected]);

  const statusMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: Application['status'] }) =>
      apiRequest(`/applications/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      }),
    onSuccess: () => {
      toast.success('Application status updated');
      void queryClient.invalidateQueries({ queryKey: ['applications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      closeDetails();
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : 'Unable to update status'),
  });

  const reviewMutation = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error('Select an application to update');
      const interviewSchedule = interviewDate
        ? {
            date: new Date(interviewDate).toISOString(),
            duration: interviewDuration,
            location: interviewLocation,
            meetingLink,
            notes: interviewNotes,
          }
        : null;
      const response = await apiRequest<Application>(`/applications/${selected._id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ adminNotes, interviewSchedule }),
      });
      return response.data;
    },
    onSuccess: (updated) => {
      toast.success('Application review saved');
      setSelected(updated);
      void queryClient.invalidateQueries({ queryKey: ['applications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : 'Unable to save application review'),
  });

  const downloadResume = async (application: Application) => {
    const res = await fetch(getApiUrl(`/applications/${application._id}/resume`), {
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Download failed');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = application.resume?.fileName ?? 'resume';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">Recruitment</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Applications</h1>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search applicants..." />
          </div>
          <select
            aria-label="Filter status"
            value={status}
            onChange={(e) => {
              const next = new URLSearchParams(searchParams);
              if (e.target.value) next.set('status', e.target.value);
              else next.delete('status');
              setSearchParams(next);
            }}
            className="h-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm"
          >
            <option value="">All statuses</option>
            {Object.entries(APPLICATION_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          {(jobId || status) && (
            <Button
              variant="outline"
              onClick={() => {
                const next = new URLSearchParams(searchParams);
                next.delete('jobId');
                next.delete('status');
                next.delete('applicationId');
                setSearchParams(next);
              }}
            >
              Clear filters
            </Button>
          )}
        </CardContent>
      </Card>

      {isLoading ? (
        <Card><CardContent className="py-12 text-center">Loading applications...</CardContent></Card>
      ) : isError ? (
        <Card><CardContent className="py-12 text-center text-[#D32A43]">Unable to load applications.</CardContent></Card>
      ) : (
        <div className="space-y-3">
          {data?.items.map((application) => {
            const candidate =
              typeof application.candidateId === 'object' ? application.candidateId : null;
            const job =
              typeof application.jobId === 'object' ? application.jobId : null;
            return (
              <Card key={application._id}>
                <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                  <div>
                    <p className="font-bold">{candidate?.fullName ?? application.fullName ?? 'Applicant'}</p>
                    <p className="text-xs text-[var(--text-secondary)]">{candidate?.email ?? application.email}</p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {job?.title ?? 'Job'} • Applied {formatDate(application.appliedAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge>{APPLICATION_STATUS_LABELS[application.status]}</Badge>
                    {application.resume && (
                      <Button variant="outline" size="sm" onClick={() => void downloadResume(application).catch(() => toast.error('Unable to download resume'))}>
                        <Download className="h-4 w-4" /> Resume
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => setSelected(application)}>View & Update</Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
          {data?.items.length === 0 && (
            <Card><CardContent className="py-12 text-center text-sm text-[var(--text-muted)]">No applications found.</CardContent></Card>
          )}
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#1D0B1D]/60 p-4">
          <Card className="max-h-[90vh] w-full max-w-2xl overflow-y-auto">
            <CardContent className="space-y-4 p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-semibold text-[#D32A43]">Application Details</p>
                  <h2 className="text-lg font-extrabold">{selected.fullName ?? 'Applicant'}</h2>
                </div>
                <Button variant="outline" size="sm" onClick={closeDetails}>Close</Button>
              </div>
              <div className="grid gap-3 text-sm sm:grid-cols-2">
                <p><strong>Email:</strong> {selected.email}</p>
                <p><strong>Phone:</strong> {selected.phone}</p>
                <p><strong>Location:</strong> {selected.currentLocation}</p>
                <p><strong>Education:</strong> {selected.highestEducation} · {selected.graduationYear}</p>
                <p><strong>College:</strong> {selected.college}</p>
                <p><strong>Experience:</strong> {selected.experienceYears} years</p>
                <p><strong>Employment:</strong> {selected.employmentStatus}</p>
                <p><strong>Notice period:</strong> {selected.noticePeriodDays} days</p>
                <p><strong>Expected salary:</strong> {selected.expectedSalary?.toLocaleString()}</p>
                <p className="sm:col-span-2"><strong>Skills:</strong> {selected.skills?.join(', ')}</p>
                <p><strong>LinkedIn:</strong> {selected.linkedInUrl || 'Not provided'}</p>
                <p><strong>GitHub:</strong> {selected.githubUrl || 'Not provided'}</p>
                <p className="sm:col-span-2"><strong>Portfolio:</strong> {selected.portfolioUrl || 'Not provided'}</p>
                <p className="sm:col-span-2"><strong>Cover Letter:</strong><br />{selected.coverLetter || 'Not provided'}</p>
                <p className="sm:col-span-2"><strong>Why interested:</strong><br />{selected.whyInterested}</p>
              </div>
              <section className="space-y-3 rounded-xl border border-[var(--border-hairline)] p-4">
                <h3 className="text-sm font-bold">Internal review and interview</h3>
                <label className="block text-xs font-semibold">
                  Internal notes
                  <textarea
                    value={adminNotes}
                    onChange={(event) => setAdminNotes(event.target.value)}
                    maxLength={2000}
                    className="mt-1 min-h-20 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold">
                    Interview date and time
                    <input
                      type="datetime-local"
                      value={interviewDate}
                      onChange={(event) => setInterviewDate(event.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3"
                    />
                  </label>
                  <label className="text-xs font-semibold">
                    Duration (minutes)
                    <input
                      type="number"
                      min={15}
                      max={480}
                      value={interviewDuration}
                      onChange={(event) => setInterviewDuration(Number(event.target.value))}
                      className="mt-1 h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3"
                    />
                  </label>
                  <label className="text-xs font-semibold">
                    Location
                    <Input value={interviewLocation} onChange={(event) => setInterviewLocation(event.target.value)} />
                  </label>
                  <label className="text-xs font-semibold">
                    Meeting link
                    <Input type="url" value={meetingLink} onChange={(event) => setMeetingLink(event.target.value)} />
                  </label>
                  <label className="text-xs font-semibold sm:col-span-2">
                    Interview notes
                    <textarea
                      value={interviewNotes}
                      onChange={(event) => setInterviewNotes(event.target.value)}
                      maxLength={1000}
                      className="mt-1 min-h-16 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
                    />
                  </label>
                </div>
                <div className="flex justify-end">
                  <Button onClick={() => reviewMutation.mutate()} disabled={reviewMutation.isPending}>
                    {reviewMutation.isPending ? 'Saving...' : 'Save review'}
                  </Button>
                </div>
              </section>
              <label className="block text-xs font-semibold">
                Application status
                <select
                  className="mt-1 h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3"
                  value={selected.status}
                  onChange={(e) =>
                    statusMutation.mutate({
                      id: selected._id,
                      nextStatus: e.target.value as Application['status'],
                    })
                  }
                  disabled={statusMutation.isPending}
                >
                  {Object.entries(APPLICATION_STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
              <section>
                <h3 className="mb-2 text-sm font-bold">Application history</h3>
                <div className="space-y-2">
                  {[...selected.statusHistory].reverse().map((entry, index) => (
                    <div key={`${entry.changedAt}-${index}`} className="border-l-2 border-[#D32A43]/40 pl-3">
                      <p className="text-xs font-semibold">
                        {entry.fromStatus ? `${APPLICATION_STATUS_LABELS[entry.fromStatus]} → ` : ''}
                        {APPLICATION_STATUS_LABELS[entry.toStatus]}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {formatDateTime(entry.changedAt)} {entry.reason ? `· ${entry.reason}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
