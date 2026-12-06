import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Bot,
  Check,
  Database,
  FileText,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { apiRequest, ApiError } from '@/lib/api';
import { cn, formatTime } from '@/lib/utils';
import { PendingAction, StructuredAgentResponse } from '@/types/domain';

interface ConversationSummary {
  _id: string;
  title: string;
  updatedAt: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  structuredResponse?: StructuredAgentResponse;
  toolsUsed?: string[];
  proposedActions?: PendingAction[];
  createdAt: string;
}

interface ConversationFull extends ConversationSummary {
  messages: ChatMessage[];
}

const STARTER_PROMPTS = [
  'Who can join within 15 days?',
  'Find candidates with React and Node.js',
  'What does our recruitment policy say about interviews?',
  'Summarize our hiring pipeline',
  'Move Rahul Sharma to the Shortlisted stage',
];

export function AiAssistantPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [inputMessage, setInputMessage] = useState('');
  const [chatError, setChatError] = useState('');
  const [resolvedActions, setResolvedActions] = useState<Record<string, string>>({});
  const pendingRequestRef = useRef<{
    message: string;
    clientRequestId: string;
    conversationId?: string;
  } | null>(null);
  const sendingRef = useRef(false);

  useEffect(() => {
    const promptParam = searchParams.get('prompt');
    if (promptParam) {
      setInputMessage(promptParam);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const canApprove = user && user.role === 'ADMIN';

  const { data: conversations = [] } = useQuery({
    queryKey: ['ai', 'conversations'],
    queryFn: async () => (await apiRequest<ConversationSummary[]>('/ai/conversations')).data,
  });

  const { data: activeConversation } = useQuery({
    queryKey: ['ai', 'conversation', activeConvId],
    queryFn: async () =>
      (await apiRequest<ConversationFull>(`/ai/conversations/${activeConvId}`)).data,
    enabled: Boolean(activeConvId),
  });

  const newConvMutation = useMutation({
    mutationFn: async () =>
      (await apiRequest<ConversationFull>('/ai/conversations', { method: 'POST', body: '{}' })).data,
    onSuccess: (conv) => {
      setActiveConvId(conv._id);
      setChatError('');
      void queryClient.invalidateQueries({ queryKey: ['ai', 'conversations'] });
    },
  });

  const deleteConvMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/ai/conversations/${id}`, { method: 'DELETE' }),
    onSuccess: (_res, id) => {
      if (activeConvId === id) setActiveConvId(null);
      void queryClient.invalidateQueries({ queryKey: ['ai', 'conversations'] });
    },
  });

  const sendMutation = useMutation({
    mutationFn: async (request: {
      message: string;
      clientRequestId: string;
      conversationId: string;
    }) =>
      (
        await apiRequest<{
          conversationId: string;
          structuredResponse: StructuredAgentResponse;
          toolsUsed: string[];
          proposedActions: PendingAction[];
        }>('/ai/chat', {
          method: 'POST',
          body: JSON.stringify({
            conversationId: request.conversationId,
            clientRequestId: request.clientRequestId,
            message: request.message,
          }),
        })
      ).data,
    onMutate: () => {
      setChatError('');
    },
    onSuccess: (res) => {
      setInputMessage('');
      pendingRequestRef.current = null;
      sendingRef.current = false;
      setActiveConvId(res.conversationId);
      void queryClient.invalidateQueries({ queryKey: ['ai', 'conversations'] });
      void queryClient.invalidateQueries({ queryKey: ['ai', 'conversation', res.conversationId] });
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'AI service error';
      setChatError(msg);
      toast.error(msg);
      sendingRef.current = false;
    },
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/approvals/${id}/approve`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: (_res, id) => {
      setResolvedActions((prev) => ({ ...prev, [id]: 'APPROVED' }));
      toast.success('Proposal approved and applied to database');
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      void queryClient.invalidateQueries({ queryKey: ['candidates'] });
      void queryClient.invalidateQueries({ queryKey: ['pipeline'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Unable to approve');
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/approvals/${id}/reject`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: (_res, id) => {
      setResolvedActions((prev) => ({ ...prev, [id]: 'REJECTED' }));
      toast.success('Proposal rejected — no database changes made');
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Unable to reject');
    },
  });

  const handleSend = async (text?: string) => {
    const msg = (text ?? inputMessage).trim();
    if (!msg || sendMutation.isPending || sendingRef.current) return;
    const retrying =
      sendMutation.isError && pendingRequestRef.current?.message === msg;
    if (sendMutation.isError && pendingRequestRef.current && !retrying) return;

    let pending =
      retrying && pendingRequestRef.current
        ? pendingRequestRef.current
        : {
            message: msg,
            clientRequestId: crypto.randomUUID(),
            conversationId: activeConvId ?? undefined,
          };
    pendingRequestRef.current = pending;
    setInputMessage(msg);
    setChatError('');
    sendingRef.current = true;

    try {
      if (!pending.conversationId) {
        const conversation = await newConvMutation.mutateAsync();
        pending = { ...pending, conversationId: conversation._id };
        pendingRequestRef.current = pending;
      }
      const conversationId = pending.conversationId;
      if (!conversationId) throw new Error('Conversation could not be created.');
      setActiveConvId(conversationId);
      sendMutation.mutate({
        ...pending,
        conversationId,
      });
    } catch (error) {
      setChatError(error instanceof ApiError ? error.message : 'Unable to start a conversation.');
      sendingRef.current = false;
    }
  };

  return (
    <div className="grid h-[calc(100vh-8.5rem)] gap-5 lg:grid-cols-4">
      {/* Conversation Sidebar */}
      <Card className="flex flex-col overflow-hidden lg:col-span-1">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] p-4">
          <h2 className="text-sm font-bold">Conversations</h2>
          <Button
            size="sm"
            onClick={() => newConvMutation.mutate()}
            disabled={newConvMutation.isPending}
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </Button>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto p-2.5">
          {conversations.length === 0 ? (
            <p className="p-4 text-center text-xs text-[var(--text-muted)]">
              Start a conversation to ask about candidates or policies.
            </p>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv._id}
                className={cn(
                  'group flex items-center justify-between rounded-xl px-3 py-2 text-xs transition',
                  activeConvId === conv._id
                    ? 'bg-[#280B27] text-white dark:bg-[#D32A43]'
                    : 'hover:bg-[var(--bg-surface-subtle)]',
                )}
              >
                <button
                  type="button"
                  onClick={() => setActiveConvId(conv._id)}
                  className="flex-1 truncate text-left font-medium"
                >
                  {conv.title}
                </button>
                <button
                  type="button"
                  aria-label={`Delete conversation ${conv.title}`}
                  onClick={() => deleteConvMutation.mutate(conv._id)}
                  className="ml-2 opacity-60 hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Main Chat Canvas */}
      <Card className="flex flex-col overflow-hidden lg:col-span-3">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl defitex-gradient-banner text-white">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold">HireFlow Agentic Assistant</h1>
              <p className="text-xs text-[var(--text-muted)]">
                Grounded in live ATS records & RAG document chunks • Human-approved mutations
              </p>
            </div>
          </div>
          {activeConvId && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => deleteConvMutation.mutate(activeConvId)}
            >
              Clear Chat
            </Button>
          )}
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {!activeConversation?.messages?.length ? (
            <div className="mx-auto max-w-xl py-8 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-surface-subtle)] text-[#D32A43]">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-extrabold">Ask anything about your recruitment data</h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Answers include verified record IDs or document page citations. Action proposals
                require explicit approval.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handleSend(prompt)}
                    className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:border-[#D32A43] hover:text-[#D32A43]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            activeConversation.messages.map((msg, idx) => {
              if (msg.role === 'user') {
                return (
                  <div key={idx} className="flex justify-end">
                    <div className="max-w-xl rounded-2xl rounded-br-xs bg-[#280B27] px-4 py-3 text-sm text-white dark:bg-[#D32A43]">
                      {msg.content}
                    </div>
                  </div>
                );
              }

              const structured = msg.structuredResponse;
              const dbSources =
                structured?.sources.filter((s) => s.type !== 'document') ?? [];
              const docSources =
                structured?.sources.filter((s) => s.type === 'document') ?? [];

              return (
                <div key={idx} className="space-y-3 max-w-3xl">
                  {/* Tool Activity Indicator */}
                  {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                      <span>Tools executed:</span>
                      {msg.toolsUsed.map((tool) => (
                        <Badge key={tool} variant="default">
                          {tool}
                        </Badge>
                      ))}
                    </div>
                  )}

                  {/* AI Explanation */}
                  <div className="rounded-2xl rounded-bl-xs border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#D32A43]">
                        AI Grounded Answer
                      </span>
                      {structured && (
                        <Badge
                          variant={
                            structured.insufficientEvidence
                              ? 'warning'
                              : structured.confidence === 'high'
                                ? 'success'
                                : 'info'
                          }
                        >
                          {structured.insufficientEvidence
                            ? 'Insufficient Evidence'
                            : `${structured.confidence} confidence`}
                        </Badge>
                      )}
                    </div>
                    <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--text-primary)]">
                      {msg.content}
                    </p>

                    {/* Live Database Sources */}
                    {dbSources.length > 0 && (
                      <div className="mt-4 border-t border-[var(--border-hairline)] pt-3">
                        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                          <Database className="h-3.5 w-3.5 text-[#D32A43]" />
                          Live Database Records
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {dbSources.map((src, sIdx) => {
                            const href =
                              src.type === 'candidate'
                                ? `/candidates/${src.recordId}`
                                : src.type === 'job'
                                  ? `/jobs/${src.recordId}`
                                  : '/pipeline';
                            return (
                              <Link
                                key={sIdx}
                                to={href}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold hover:border-[#D32A43] hover:text-[#D32A43]"
                              >
                                <span>{src.label}</span>
                                {src.field && src.value !== undefined && (
                                  <span className="text-[var(--text-muted)]">
                                    ({src.field}: {String(src.value)})
                                  </span>
                                )}
                              </Link>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Uploaded Document Evidence */}
                    {docSources.length > 0 && (
                      <div className="mt-4 border-t border-[var(--border-hairline)] pt-3">
                        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                          <FileText className="h-3.5 w-3.5 text-[#D32A43]" />
                          Uploaded Document Evidence
                        </p>
                        <div className="space-y-2">
                          {docSources.map((src, dIdx) => (
                            <Link
                              key={dIdx}
                              to="/documents"
                              className="block rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 text-xs hover:border-[#D32A43]"
                            >
                              <p className="font-bold text-[#D32A43]">
                                {src.label}
                                {src.pageNumber ? ` • Page ${src.pageNumber}` : ''}
                                {src.chunkId ? ` • ${src.chunkId}` : ''}
                              </p>
                              {src.excerpt && (
                                <p className="mt-1 italic text-[var(--text-secondary)]">
                                  &ldquo;{src.excerpt}&rdquo;
                                </p>
                              )}
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Inline Human-in-the-Loop Action Proposal Cards */}
                  {msg.proposedActions?.map((action) => {
                    const currentStatus = resolvedActions[action._id] ?? action.status;
                    return (
                      <div
                        key={action._id}
                        className="rounded-2xl border-2 border-amber-300/80 bg-amber-50/50 p-4 dark:border-amber-800 dark:bg-amber-950/20"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                            <ShieldAlert className="h-4 w-4" />
                            Human Approval Required — {action.actionType}
                          </span>
                          <Badge
                            variant={
                              currentStatus === 'APPROVED'
                                ? 'success'
                                : currentStatus === 'REJECTED'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {currentStatus}
                          </Badge>
                        </div>

                        <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                          <div>
                            <span className="text-[var(--text-muted)]">Candidate:</span>{' '}
                            <strong>{action.targetLabel}</strong>{' '}
                            <span className="font-mono text-[10px] text-[var(--text-muted)]">
                              ({action.targetEntityId})
                            </span>
                          </div>
                          <div>
                            <span className="text-[var(--text-muted)]">Expires:</span>{' '}
                            <strong>{formatTime(action.expiresAt)}</strong>
                          </div>
                          {action.actionType === 'CHANGE_STAGE' ? (
                            <div className="sm:col-span-2">
                              <span className="text-[var(--text-muted)]">Stage Transition:</span>{' '}
                              <strong>
                                {String(action.expectedCurrentState.stage)} →{' '}
                                {String(action.proposedChanges.stage)}
                              </strong>
                            </div>
                          ) : (
                            <div className="sm:col-span-2">
                              <span className="text-[var(--text-muted)]">Proposed Updates:</span>{' '}
                              <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5">
                                {JSON.stringify(action.proposedChanges)}
                              </code>
                            </div>
                          )}
                          <div className="sm:col-span-2">
                            <span className="text-[var(--text-muted)]">Reason:</span>{' '}
                            {action.reason}
                          </div>
                        </div>

                        {currentStatus === 'PENDING' && canApprove && (
                          <div className="mt-4 flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              variant="success"
                              onClick={() => approveMutation.mutate(action._id)}
                              disabled={approveMutation.isPending}
                            >
                              <Check className="h-3.5 w-3.5" />
                              Approve & Execute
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
                    );
                  })}
                </div>
              );
            })
          )}

          {sendMutation.isPending && (
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <div className="h-2.5 w-2.5 animate-ping rounded-full bg-[#D32A43]" />
              <span>Querying recruitment tools & grounding citations...</span>
            </div>
          )}

          {chatError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{chatError}</span>
            </div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-3 border-t border-[var(--border-hairline)] p-4"
        >
          <Input
            aria-label="Ask HireFlow AI Assistant"
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            placeholder="Ask about candidate notice periods, skills, policies, or propose a stage move..."
            disabled={sendMutation.isPending || Boolean(sendMutation.isError)}
          />
          {sendMutation.isError ? (
            <Button
              type="button"
              onClick={() => void handleSend(pendingRequestRef.current?.message)}
              disabled={!pendingRequestRef.current}
            >
              <Send className="h-4 w-4" />
              Retry
            </Button>
          ) : (
            <Button type="submit" disabled={sendMutation.isPending || !inputMessage.trim()}>
              <Send className="h-4 w-4" />
              Send
            </Button>
          )}
        </form>
      </Card>
    </div>
  );
}
