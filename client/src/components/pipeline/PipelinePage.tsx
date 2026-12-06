import { useState } from 'react';
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, GripVertical, Search, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { apiRequest, ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  CANDIDATE_STAGES,
  Candidate,
  CandidateStage,
  Job,
  STAGE_LABELS,
} from '@/types/domain';

interface PipelineColumn {
  stage: CandidateStage;
  count: number;
  candidates: Candidate[];
}

interface PipelineBoardData {
  stages: CandidateStage[];
  allowedTransitions: Record<CandidateStage, CandidateStage[]>;
  columns: PipelineColumn[];
  totalCandidates: number;
}

function CandidateCard({
  candidate,
  canDrag,
  onSelect,
}: {
  candidate: Candidate;
  canDrag: boolean;
  onSelect: (c: Candidate) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: candidate._id,
    data: { stage: candidate.stage, candidate },
    disabled: !canDrag,
  });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  const jobTitle =
    typeof candidate.assignedJobId === 'object' && candidate.assignedJobId
      ? candidate.assignedJobId.title
      : null;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 shadow-xs transition',
        isDragging && 'opacity-70 shadow-lg ring-2 ring-[#D32A43]',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => onSelect(candidate)}
          className="text-left text-xs font-bold text-[var(--text-primary)] hover:text-[#D32A43]"
        >
          {candidate.fullName}
        </button>
        {canDrag && (
          <button
            type="button"
            aria-label={`Drag ${candidate.fullName}`}
            className="cursor-grab text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            {...listeners}
            {...attributes}
          >
            <GripVertical className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <p className="mt-1 truncate text-[11px] text-[var(--text-muted)]">
        {jobTitle ?? 'Unassigned Job'}
      </p>
      <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
        <span>{candidate.experienceYears} yrs</span>
        <span>
          {candidate.noticePeriodDays === 0 ? 'Immediate' : `${candidate.noticePeriodDays}d notice`}
        </span>
      </div>
    </div>
  );
}

function StageColumn({
  column,
  canDrag,
  onSelectCandidate,
}: {
  column: PipelineColumn;
  canDrag: boolean;
  onSelectCandidate: (c: Candidate) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.stage });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'flex w-64 shrink-0 flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/60 p-3 transition',
        isOver && 'border-[#D32A43] bg-rose-50/40 dark:bg-rose-950/20',
      )}
    >
      <div className="mb-3 flex items-center justify-between px-1">
        <span className="text-xs font-bold text-[var(--text-primary)]">
          {STAGE_LABELS[column.stage]}
        </span>
        <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-bold text-[#D32A43] tabular-nums">
          {column.count}
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-2.5 min-h-40">
        {column.candidates.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--border-hairline)] p-4 text-[11px] text-[var(--text-muted)]">
            Drop candidate here
          </div>
        ) : (
          column.candidates.map((c) => (
            <CandidateCard
              key={c._id}
              candidate={c}
              canDrag={canDrag}
              onSelect={onSelectCandidate}
            />
          ))
        )}
      </div>
    </div>
  );
}

export function PipelinePage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const [jobId, setJobId] = useState(searchParams.get('jobId') ?? '');
  const [hiringManagerId, setHiringManagerId] = useState('');
  const [q, setQ] = useState('');
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null);

  const canMove = Boolean(user && user.role !== 'VIEWER');
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const queryKey = ['pipeline', jobId, hiringManagerId, q];

  const { data: board, isLoading } = useQuery({
    queryKey,
    queryFn: async () => {
      const params = new URLSearchParams();
      if (jobId) params.set('jobId', jobId);
      if (hiringManagerId) params.set('hiringManagerId', hiringManagerId);
      if (q.trim()) params.set('q', q.trim());
      const res = await apiRequest<PipelineBoardData>(`/pipeline?${params.toString()}`);
      return res.data;
    },
  });

  const { data: jobs = [] } = useQuery({
    queryKey: ['jobs', 'dropdown'],
    queryFn: async () => (await apiRequest<Job[]>('/jobs?limit=100')).data,
  });

  const { data: managers = [] } = useQuery({
    queryKey: ['hiring-managers'],
    queryFn: async () =>
      (await apiRequest<Array<{ id: string; fullName: string }>>('/users/hiring-managers')).data,
  });

  const transitionMutation = useMutation({
    mutationFn: async ({
      candidateId,
      toStage,
    }: {
      candidateId: string;
      toStage: CandidateStage;
    }) => {
      const res = await apiRequest<Candidate>(`/pipeline/candidates/${candidateId}/stage`, {
        method: 'PATCH',
        body: JSON.stringify({ toStage }),
      });
      return res.data;
    },
    onMutate: async ({ candidateId, toStage }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<PipelineBoardData>(queryKey);
      if (previous) {
        let moved: Candidate | null = null;
        const nextCols = previous.columns.map((col) => {
          const remaining = col.candidates.filter((c) => {
            if (c._id === candidateId) {
              moved = { ...c, stage: toStage };
              return false;
            }
            return true;
          });
          return { ...col, candidates: remaining, count: remaining.length };
        });
        if (moved) {
          const targetCol = nextCols.find((col) => col.stage === toStage);
          if (targetCol) {
            targetCol.candidates = [moved, ...targetCol.candidates];
            targetCol.count = targetCol.candidates.length;
          }
        }
        queryClient.setQueryData<PipelineBoardData>(queryKey, {
          ...previous,
          columns: nextCols,
        });
      }
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous);
      }
      toast.error(err instanceof ApiError ? err.message : 'Stage transition rejected');
    },
    onSuccess: (updated) => {
      toast.success(`Moved ${updated.fullName} to ${STAGE_LABELS[updated.stage]}`);
      if (selectedCandidate?._id === updated._id) {
        setSelectedCandidate(updated);
      }
      void queryClient.invalidateQueries({ queryKey: ['pipeline'] });
      void queryClient.invalidateQueries({ queryKey: ['candidates'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const handleDragEnd = (event: DragEndEvent) => {
    if (!canMove) return;
    const { active, over } = event;
    if (!over) return;
    const candidateId = String(active.id);
    const fromStage = active.data.current?.stage as CandidateStage | undefined;
    const toStage = String(over.id) as CandidateStage;
    if (!fromStage || fromStage === toStage || !CANDIDATE_STAGES.includes(toStage)) return;

    const allowed = board?.allowedTransitions[fromStage] ?? [];
    if (!allowed.includes(toStage)) {
      toast.error(
        `Cannot move directly from ${STAGE_LABELS[fromStage]} to ${STAGE_LABELS[toStage]}`,
      );
      return;
    }

    transitionMutation.mutate({ candidateId, toStage });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">
            Workflow
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Recruitment Pipeline</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Drag candidates across validated stages with full stage history and audit logging.
          </p>
        </div>
        {board && (
          <Badge variant="crimson">{board.totalCandidates} candidates in view</Badge>
        )}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <Input
              aria-label="Filter pipeline candidates"
              placeholder="Search candidate or skill..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="pl-9"
            />
          </div>
          <select
            aria-label="Filter pipeline by job"
            value={jobId}
            onChange={(e) => setJobId(e.target.value)}
            className="h-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm"
          >
            <option value="">All Requisitions</option>
            {jobs.map((j) => (
              <option key={j._id} value={j._id}>
                {j.title}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter pipeline by hiring manager"
            value={hiringManagerId}
            onChange={(e) => setHiringManagerId(e.target.value)}
            className="h-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm"
          >
            <option value="">All Recruiters / Hiring Managers</option>
            {managers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.fullName}
              </option>
            ))}
          </select>
        </CardContent>
      </Card>

      {isLoading || !board ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
          <div className="flex gap-4 overflow-x-auto pb-4">
            {board.columns.map((col) => (
              <StageColumn
                key={col.stage}
                column={col}
                canDrag={canMove}
                onSelectCandidate={setSelectedCandidate}
              />
            ))}
          </div>
        </DndContext>
      )}

      {/* Candidate Side Drawer */}
      {selectedCandidate && (
        <aside
          aria-label="Candidate quick view"
          className="fixed inset-y-0 right-0 z-50 w-full max-w-md border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-2xl overflow-y-auto"
        >
          <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">
                Candidate Snapshot
              </p>
              <h2 className="mt-1 text-lg font-extrabold">{selectedCandidate.fullName}</h2>
              <p className="text-xs text-[var(--text-muted)]">{selectedCandidate.email}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedCandidate(null)}
              aria-label="Close candidate snapshot"
              className="rounded-xl p-1.5 hover:bg-[var(--bg-surface-subtle)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Current Stage
              </span>
              <Badge variant="crimson">{STAGE_LABELS[selectedCandidate.stage]}</Badge>
            </div>

            {canMove && (
              <div>
                <p className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                  Move Stage (Validated Transitions)
                </p>
                <div className="flex flex-wrap gap-2">
                  {(board?.allowedTransitions[selectedCandidate.stage] ?? []).map((nextStage) => (
                    <Button
                      key={nextStage}
                      size="sm"
                      variant="outline"
                      disabled={transitionMutation.isPending}
                      onClick={() =>
                        transitionMutation.mutate({
                          candidateId: selectedCandidate._id,
                          toStage: nextStage,
                        })
                      }
                    >
                      Move to {STAGE_LABELS[nextStage]}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <p className="mb-1.5 text-xs font-semibold text-[var(--text-secondary)]">Skills</p>
              <div className="flex flex-wrap gap-1.5">
                {selectedCandidate.skills.map((s) => (
                  <Badge key={s}>{s}</Badge>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl bg-[var(--bg-canvas)] p-3.5 text-xs">
              <div>
                <p className="text-[var(--text-muted)]">Experience</p>
                <p className="font-bold">{selectedCandidate.experienceYears} years</p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Notice Period</p>
                <p className="font-bold">
                  {selectedCandidate.noticePeriodDays === 0
                    ? 'Immediate'
                    : `${selectedCandidate.noticePeriodDays} days`}
                </p>
              </div>
            </div>

            <Link to={`/candidates/${selectedCandidate._id}`} className="block pt-2">
              <Button className="w-full" variant="plum">
                Open Full Candidate Profile
                <ExternalLink className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </aside>
      )}
    </div>
  );
}
