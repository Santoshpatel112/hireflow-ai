import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Download, FileUp, Mail, Phone, Send } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { apiRequest, ApiError, getApiUrl } from '@/lib/api';
import { Candidate, STAGE_LABELS } from '@/types/domain';

export function CandidateDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [noteText, setNoteText] = useState('');

  const canEdit = user && ['ADMIN', 'RECRUITER'].includes(user.role);
  const canNote = user && user.role !== 'VIEWER';

  const { data: candidate, isLoading, isError } = useQuery({
    queryKey: ['candidates', id],
    queryFn: async () => {
      const res = await apiRequest<Candidate>(`/candidates/${id}`);
      return res.data;
    },
    enabled: Boolean(id),
    retry: false,
  });

  const addNoteMutation = useMutation({
    mutationFn: (note: string) =>
      apiRequest(`/candidates/${id}/notes`, {
        method: 'POST',
        body: JSON.stringify({ note }),
      }),
    onSuccess: () => {
      setNoteText('');
      toast.success('Note added');
      void queryClient.invalidateQueries({ queryKey: ['candidates', id] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to add note');
    },
  });

  const resumeMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      return apiRequest(`/candidates/${id}/resume`, { method: 'POST', body: fd });
    },
    onSuccess: () => {
      toast.success('Resume uploaded privately');
      void queryClient.invalidateQueries({ queryKey: ['candidates', id] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Resume upload failed');
    },
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      resumeMutation.mutate(file);
      e.target.value = '';
    }
  };

  if (isLoading) {
    return <Skeleton className="h-96 w-full" />;
  }

  if (isError || !candidate) {
    return (
      <EmptyState
        icon={<FileUp className="h-6 w-6" />}
        title="Candidate profile not found"
        description="This candidate record could not be loaded or does not belong to your organization."
        action={
          <Link to="/candidates">
            <Button variant="outline">Back to Candidates</Button>
          </Link>
        }
      />
    );
  }

  const jobInfo =
    typeof candidate.assignedJobId === 'object' && candidate.assignedJobId
      ? candidate.assignedJobId
      : null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link to="/candidates">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4" />
            Back to Candidates
          </Button>
        </Link>
        <Badge variant="crimson">{STAGE_LABELS[candidate.stage]}</Badge>
      </div>

      {/* Header Card */}
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div>
              <h1 className="text-2xl font-extrabold">{candidate.fullName}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-4 text-sm text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-4 w-4 text-[#D32A43]" />
                  {candidate.email}
                </span>
                {candidate.phone && (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="h-4 w-4 text-[#D32A43]" />
                    {candidate.phone}
                  </span>
                )}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {candidate.skills.map((skill) => (
                  <Badge key={skill}>{skill}</Badge>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-xs sm:min-w-64">
              <div>
                <p className="text-[var(--text-muted)]">Experience</p>
                <p className="mt-0.5 text-sm font-bold tabular-nums">
                  {candidate.experienceYears} years
                </p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Notice Period</p>
                <p className="mt-0.5 text-sm font-bold tabular-nums">
                  {candidate.noticePeriodDays === 0
                    ? 'Immediate'
                    : `${candidate.noticePeriodDays} days`}
                </p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Current Company</p>
                <p className="mt-0.5 text-sm font-bold">{candidate.currentCompany || '—'}</p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Assigned Job</p>
                <p className="mt-0.5 text-sm font-bold">{jobInfo?.title ?? 'Unassigned'}</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Resume & Notes */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Resume</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-4">
              {candidate.resume?.fileName ? (
                <div className="flex items-center gap-3">
                  <div>
                    <p className="text-sm font-bold">{candidate.resume.fileName}</p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {(candidate.resume.sizeBytes / 1024).toFixed(1)} KB • Private storage
                    </p>
                  </div>
                  <a
                    href={getApiUrl(`/candidates/${candidate._id}/resume`)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Button variant="outline" size="sm">
                      <Download className="h-4 w-4" />
                      Download
                    </Button>
                  </a>
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">No resume uploaded yet.</p>
              )}

              {canEdit && (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold hover:bg-[var(--bg-surface-subtle)]">
                  <FileUp className="h-4 w-4 text-[#D32A43]" />
                  <span>{resumeMutation.isPending ? 'Uploading...' : 'Upload PDF / DOCX'}</span>
                  <input
                    type="file"
                    accept=".pdf,.docx"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recruiter & Interviewer Notes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {canNote && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (noteText.trim()) addNoteMutation.mutate(noteText.trim());
                  }}
                  className="flex gap-2"
                >
                  <Input
                    aria-label="Add recruiter note"
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Add feedback or interview observation..."
                  />
                  <Button type="submit" size="sm" disabled={addNoteMutation.isPending}>
                    <Send className="h-3.5 w-3.5" />
                    Add
                  </Button>
                </form>
              )}
              <div className="space-y-2.5">
                {candidate.recruiterNotes.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No notes recorded yet.</p>
                ) : (
                  [...candidate.recruiterNotes].reverse().map((n, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
                    >
                      <p className="text-sm">{n.note}</p>
                      <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                        {typeof n.authorId === 'object' && n.authorId?.fullName
                          ? n.authorId.fullName
                          : 'Team Member'}{' '}
                        • {new Date(n.createdAt).toLocaleString()}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Stage History Timeline */}
        <Card>
          <CardHeader>
            <CardTitle>Stage History</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {[...candidate.stageHistory].reverse().map((h, idx) => (
              <div key={idx} className="relative border-l-2 border-[#D32A43]/40 pl-4">
                <div className="absolute -left-[5px] top-1 h-2 w-2 rounded-full bg-[#D32A43]" />
                <p className="text-xs font-bold">
                  {h.fromStage ? `${STAGE_LABELS[h.fromStage]} → ` : ''}
                  {STAGE_LABELS[h.toStage]}
                </p>
                {h.reason && (
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{h.reason}</p>
                )}
                <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  {typeof h.changedBy === 'object' && h.changedBy?.fullName
                    ? h.changedBy.fullName
                    : 'System'}{' '}
                  • {new Date(h.changedAt).toLocaleString()}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
