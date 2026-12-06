import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { PaginationMeta } from '@/types/domain';

interface AuditItem {
  _id: string;
  action: string;
  entityType: string;
  entityId: string;
  previousState?: Record<string, unknown> | null;
  newState?: Record<string, unknown> | null;
  approvalId?: string | null;
  requestId?: string;
  createdAt: string;
  actorId?: { fullName?: string; email?: string; role?: string };
}

export function AuditLogsPage() {
  const [actionFilter, setActionFilter] = useState('');
  const [entityTypeFilter, setEntityTypeFilter] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['audit-logs', actionFilter, entityTypeFilter, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (actionFilter.trim()) params.set('action', actionFilter.trim());
      if (entityTypeFilter) params.set('entityType', entityTypeFilter);
      const res = await apiRequest<AuditItem[]>(`/audit-logs?${params.toString()}`);
      return { items: res.data, meta: res.meta as PaginationMeta };
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">
          Compliance & Traceability
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Audit Logs</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Append-only record of mutations, imports, document indexing, and AI approval decisions.
        </p>
      </div>

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2">
          <Input
            aria-label="Filter by exact action name"
            placeholder="Action (e.g. STAGE_CHANGED, AI_ACTION_APPROVED)..."
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
          />
          <select
            aria-label="Filter by entity type"
            value={entityTypeFilter}
            onChange={(e) => {
              setEntityTypeFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm"
          >
            <option value="">All Entity Types</option>
            <option value="Candidate">Candidate</option>
            <option value="Job">Job</option>
            <option value="PendingAction">PendingAction</option>
            <option value="Document">Document</option>
            <option value="CsvImportJob">CsvImportJob</option>
            <option value="User">User</option>
          </select>
        </CardContent>
      </Card>

      {isLoading ? (
        <Skeleton className="h-72 w-full" />
      ) : !data?.items.length ? (
        <EmptyState
          icon={<History className="h-6 w-6" />}
          title="No audit events match"
          description="Adjust your filters to view historical activity."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-semibold uppercase text-[var(--text-muted)]">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Timestamp
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Actor
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Action
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Entity
                  </th>
                  <th scope="col" className="px-4 py-3">
                    State Change
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {data.items.map((item) => (
                  <tr key={item._id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-3 text-[var(--text-muted)]">
                      {formatDateTime(item.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-bold">{item.actorId?.fullName ?? 'System'}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {item.actorId?.role ?? ''}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="crimson">{item.action}</Badge>
                      {item.approvalId && (
                        <p className="mt-1 font-mono text-[10px] text-[var(--text-muted)]">
                          Approval: {item.approvalId}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{item.entityType}</p>
                      <p className="font-mono text-[10px] text-[var(--text-muted)]">
                        {item.entityId}
                      </p>
                    </td>
                    <td className="max-w-sm px-4 py-3 font-mono text-[11px] text-[var(--text-secondary)]">
                      {item.previousState && (
                        <p className="truncate">Prev: {JSON.stringify(item.previousState)}</p>
                      )}
                      {item.newState && (
                        <p className="truncate text-[var(--text-primary)]">
                          New: {JSON.stringify(item.newState)}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.meta.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-[var(--border-hairline)] px-4 py-3 text-xs">
              <span>
                Page {data.meta.page} of {data.meta.totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= data.meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
