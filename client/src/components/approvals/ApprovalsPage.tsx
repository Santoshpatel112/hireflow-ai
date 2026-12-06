import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ShieldCheck, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { apiRequest, ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { PendingAction } from '@/types/domain';

const STATUS_TABS = [
  { value: '', label: 'All' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'FAILED_CONFLICT', label: 'Conflicts' },
];

export function ApprovalsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [notes, setNotes] = useState<Record<string, string>>({});

  const canReview = user && user.role === 'ADMIN';

  const { data: actions = [], isLoading } = useQuery({
    queryKey: ['approvals', statusFilter],
    queryFn: async () => {
      const qs = statusFilter ? `?status=${statusFilter}` : '';
      return (await apiRequest<PendingAction[]>(`/approvals${qs}`)).data;
    },
  });

  const approveMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      apiRequest(`/approvals/${id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    onSuccess: () => {
      toast.success('Action approved and executed');
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      void queryClient.invalidateQueries({ queryKey: ['candidates'] });
      void queryClient.invalidateQueries({ queryKey: ['pipeline'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Approval failed');
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      apiRequest(`/approvals/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    onSuccess: () => {
      toast.success('Action rejected');
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Rejection failed');
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">
          Governance
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Action Approval Center</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Every AI-proposed candidate or stage mutation requires explicit human verification and
          passes server-side stale-state and RBAC checks.
        </p>
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => (
          <Button
            key={tab.label}
            size="sm"
            variant={statusFilter === tab.value ? 'default' : 'outline'}
            onClick={() => setStatusFilter(tab.value)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : actions.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-6 w-6" />}
          title="No proposals in this view"
          description="AI-generated stage or candidate update proposals appear here for review."
        />
      ) : (
        <div className="space-y-4">
          {actions.map((action) => {
            const requesterName =
              typeof action.requestedBy === 'object' && action.requestedBy
                ? action.requestedBy.fullName
                : 'User';
            const reviewerName =
              typeof action.reviewedBy === 'object' && action.reviewedBy
                ? action.reviewedBy.fullName
                : null;

            return (
              <Card key={action._id}>
                <CardContent className="p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/candidates/${action.targetEntityId}`}
                          className="text-base font-extrabold hover:text-[#D32A43]"
                        >
                          {action.targetLabel}
                        </Link>
                        <Badge variant="crimson">{action.actionType}</Badge>
                        <Badge
                          variant={
                            action.status === 'APPROVED'
                              ? 'success'
                              : action.status === 'PENDING'
                                ? 'warning'
                                : 'danger'
                          }
                        >
                          {action.status}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        Candidate ID: <span className="font-mono">{action.targetEntityId}</span> •
                        Requested by <strong>{requesterName}</strong> • Created{' '}
                        {formatDateTime(action.createdAt)} • Expires{' '}
                        {formatDateTime(action.expiresAt)}
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-xs sm:grid-cols-2">
                    <div>
                      <p className="font-semibold text-[var(--text-muted)]">
                        Expected Current State
                      </p>
                      <pre className="mt-1 overflow-x-auto font-mono text-[11px]">
                        {JSON.stringify(action.expectedCurrentState, null, 2)}
                      </pre>
                    </div>
                    <div>
                      <p className="font-semibold text-[var(--text-muted)]">Proposed Changes</p>
                      <pre className="mt-1 overflow-x-auto font-mono text-[11px] text-[#D32A43]">
                        {JSON.stringify(action.proposedChanges, null, 2)}
                      </pre>
                    </div>
                  </div>

                  <p className="text-sm text-[var(--text-secondary)]">
                    <strong>Rationale:</strong> {action.reason}
                  </p>

                  {action.status === 'PENDING' && canReview && (
                    <div className="flex flex-col gap-3 border-t border-[var(--border-hairline)] pt-4 sm:flex-row sm:items-center">
                      <Input
                        aria-label={`Review note for ${action.targetLabel}`}
                        placeholder="Optional approval/rejection note..."
                        value={notes[action._id] ?? ''}
                        onChange={(e) =>
                          setNotes((prev) => ({ ...prev, [action._id]: e.target.value }))
                        }
                        className="flex-1"
                      />
                      <div className="flex gap-2">
                        <Button
                          variant="success"
                          size="sm"
                          disabled={approveMutation.isPending}
                          onClick={() =>
                            approveMutation.mutate({
                              id: action._id,
                              reason: notes[action._id],
                            })
                          }
                        >
                          <Check className="h-4 w-4" />
                          Approve & Execute
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={rejectMutation.isPending}
                          onClick={() =>
                            rejectMutation.mutate({
                              id: action._id,
                              reason: notes[action._id],
                            })
                          }
                        >
                          <X className="h-4 w-4" />
                          Reject
                        </Button>
                      </div>
                    </div>
                  )}

                  {action.status !== 'PENDING' && (
                    <p className="text-xs text-[var(--text-muted)]">
                      {reviewerName ? `Reviewed by ${reviewerName}` : 'System status update'}
                      {action.reviewedAt
                        ? ` at ${formatDateTime(action.reviewedAt)}`
                        : ''}
                      {action.reviewNote ? ` — "${action.reviewNote}"` : ''}
                    </p>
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
