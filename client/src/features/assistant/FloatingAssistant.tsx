import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Bot, LoaderCircle, Plus, Send, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AssistantAnswer, AssistantEvidence } from '@/features/assistant/AssistantAnswer';
import { useAuth } from '@/hooks/useAuth';
import { apiRequest, ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { StructuredAgentResponse } from '@/types/domain';

interface ConversationSummary {
  _id: string;
  title: string;
  updatedAt: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  clientRequestId?: string;
  structuredResponse?: StructuredAgentResponse;
  proposedActions?: Array<{
    _id: string;
    actionType: string;
    targetLabel: string;
    status: string;
    proposedChanges: Record<string, unknown>;
  }>;
  createdAt: string;
}

interface ConversationFull extends ConversationSummary {
  messages: ChatMessage[];
}

interface ChatResponse {
  conversationId: string;
  title: string;
  message: ChatMessage;
  structuredResponse: StructuredAgentResponse;
}

interface PendingRequest {
  message: string;
  clientRequestId: string;
  conversationId?: string;
}

const EMPTY_MESSAGES: ChatMessage[] = [];

function AssistantChatPanel({
  open,
  onClose,
  onNewResponse,
}: {
  open: boolean;
  onClose: () => void;
  onNewResponse: () => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [pendingRequest, setPendingRequest] = useState<PendingRequest | null>(null);
  const sendingRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const storageKey = `hireflow:assistant-widget:${user?.id ?? 'user'}`;

  const conversationsQuery = useQuery({
    queryKey: ['assistant-widget', 'conversations'],
    queryFn: async () => (await apiRequest<ConversationSummary[]>('/ai/conversations')).data,
  });
  const conversations = useMemo(() => conversationsQuery.data ?? [], [conversationsQuery.data]);

  useEffect(() => {
    if (!conversationsQuery.isSuccess || activeConversationId) return;
    const savedId = sessionStorage.getItem(storageKey);
    const selected =
      conversations.find((conversation) => conversation._id === savedId) ?? conversations[0];
    if (selected) setActiveConversationId(selected._id);
  }, [activeConversationId, conversations, conversationsQuery.isSuccess, storageKey]);

  useEffect(() => {
    if (activeConversationId) sessionStorage.setItem(storageKey, activeConversationId);
  }, [activeConversationId, storageKey]);

  const conversationQuery = useQuery({
    queryKey: ['assistant-widget', 'conversation', activeConversationId],
    queryFn: async () =>
      (await apiRequest<ConversationFull>(`/ai/conversations/${activeConversationId}`)).data,
    enabled: Boolean(activeConversationId),
  });

  const newConversationMutation = useMutation({
    mutationFn: async () =>
      (
        await apiRequest<ConversationFull>('/ai/conversations', {
          method: 'POST',
          body: JSON.stringify({ title: 'Assistant chat' }),
        })
      ).data,
    onSuccess: (conversation) => {
      setActiveConversationId(conversation._id);
      queryClient.setQueryData<ConversationSummary[]>(
        ['assistant-widget', 'conversations'],
        (current = []) => [
          {
            _id: conversation._id,
            title: conversation.title,
            updatedAt: conversation.updatedAt,
          },
          ...current.filter((item) => item._id !== conversation._id),
        ],
      );
      queryClient.setQueryData(
        ['assistant-widget', 'conversation', conversation._id],
        conversation,
      );
      setErrorMessage('');
    },
    onError: (error) => {
      setErrorMessage(
        error instanceof ApiError ? error.message : 'Unable to start a conversation.',
      );
    },
  });

  const sendMutation = useMutation({
    mutationFn: async (request: PendingRequest) =>
      (
        await apiRequest<ChatResponse>('/ai/chat', {
          method: 'POST',
          body: JSON.stringify({
            conversationId: request.conversationId,
            clientRequestId: request.clientRequestId,
            message: request.message,
          }),
        })
      ).data,
    onSuccess: (response, request) => {
      const key = ['assistant-widget', 'conversation', response.conversationId];
      const previous = queryClient.getQueryData<ConversationFull>(key);
      const previousMessages = previous?.messages ?? [];
      const replayIndex = previousMessages.findIndex(
        (message) =>
          message.role === 'user' && message.clientRequestId === request.clientRequestId,
      );
      const withoutReplay =
        replayIndex >= 0
          ? [
              ...previousMessages.slice(0, replayIndex),
              ...previousMessages.slice(replayIndex + 2),
            ]
          : previousMessages;
      const userMessage: ChatMessage = {
        role: 'user',
        content: request.message,
        clientRequestId: request.clientRequestId,
        createdAt: new Date().toISOString(),
      };
      const assistantMessage: ChatMessage = {
        ...response.message,
        content: response.structuredResponse?.answer ?? response.message.content,
        structuredResponse: response.structuredResponse,
      };
      queryClient.setQueryData<ConversationFull>(key, {
        _id: response.conversationId,
        title: response.title,
        updatedAt: new Date().toISOString(),
        messages: [...withoutReplay, userMessage, assistantMessage],
      });
      setActiveConversationId(response.conversationId);
      setPendingRequest(null);
      setInput('');
      setErrorMessage('');
      sendingRef.current = false;
      onNewResponse();
      void queryClient.invalidateQueries({ queryKey: ['assistant-widget', 'conversations'] });
    },
    onError: (error) => {
      setErrorMessage(
        error instanceof ApiError ? error.message : 'The AI assistant is unavailable.',
      );
      sendingRef.current = false;
    },
  });

  const persistedMessages = conversationQuery.data?.messages ?? EMPTY_MESSAGES;
  const showPendingMessage =
    pendingRequest &&
    (!pendingRequest.conversationId || pendingRequest.conversationId === activeConversationId) &&
    !persistedMessages.some(
      (message) => message.clientRequestId === pendingRequest.clientRequestId,
    );
  const messages = useMemo(
    () =>
      showPendingMessage && pendingRequest
        ? [
            ...persistedMessages,
            {
              role: 'user' as const,
              content: pendingRequest.message,
              clientRequestId: pendingRequest.clientRequestId,
              createdAt: new Date().toISOString(),
            },
          ]
        : persistedMessages,
    [pendingRequest, persistedMessages, showPendingMessage],
  );

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [open]);

  useEffect(() => {
    if (open) messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [messages, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  const handleSend = async () => {
    if (sendingRef.current || sendMutation.isPending || newConversationMutation.isPending) return;
    const message = input.trim();
    if (!message || message.length > 2000) return;

    const retrying = sendMutation.isError && pendingRequest?.message === message;
    if (sendMutation.isError && pendingRequest && !retrying) return;

    let request =
      retrying && pendingRequest
        ? pendingRequest
        : {
            message,
            clientRequestId: crypto.randomUUID(),
            conversationId: activeConversationId ?? undefined,
          };
    setPendingRequest(request);
    setInput(message);
    setErrorMessage('');
    sendingRef.current = true;

    try {
      if (!request.conversationId) {
        const conversation = await newConversationMutation.mutateAsync();
        request = { ...request, conversationId: conversation._id };
        setPendingRequest(request);
      }
      const conversationId = request.conversationId;
      if (!conversationId) throw new Error('Conversation could not be created.');
      setActiveConversationId(conversationId);
      sendMutation.mutate(request);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError ? error.message : 'Unable to start a conversation.',
      );
      sendingRef.current = false;
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleSend();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSend();
    }
  };

  const statusText = sendMutation.isPending
    ? 'Retrieving current information'
    : 'Role-scoped assistant';

  return (
    <section
      id="assistant-widget-dialog"
      role="dialog"
      aria-modal="false"
      aria-labelledby="assistant-widget-title"
      aria-hidden={!open}
      className={cn(
        'fixed bottom-[calc(7rem+env(safe-area-inset-bottom))] right-4 z-[70] flex h-[min(550px,calc(100dvh-10rem))] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl sm:bottom-24 sm:right-6 sm:w-[380px]',
        open ? 'ai-assistant-panel-enter' : 'hidden',
      )}
    >
      <header className="flex items-center justify-between gap-3 bg-[#280B27] px-4 py-3 text-white dark:bg-[#32102f]">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10">
            <Bot className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 id="assistant-widget-title" className="truncate text-sm font-bold">
              HireFlow AI Assistant
            </h2>
            <p className="flex items-center gap-1.5 text-[10px] text-white/75">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              {statusText}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => {
              sendMutation.reset();
              setPendingRequest(null);
              setInput('');
              setErrorMessage('');
              newConversationMutation.mutate();
            }}
            aria-label="Start a new assistant conversation"
            disabled={
              newConversationMutation.isPending ||
              sendMutation.isPending ||
              Boolean(pendingRequest)
            }
            className="rounded-lg p-2 text-white/80 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI assistant"
            className="rounded-lg p-2 text-white/80 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="border-b border-[var(--border-hairline)] px-3 py-2">
        {conversations.length > 0 ? (
          <select
            aria-label="Choose assistant conversation"
            value={activeConversationId ?? ''}
            onChange={(event) => {
              sendMutation.reset();
              setPendingRequest(null);
              setErrorMessage('');
              setActiveConversationId(event.target.value || null);
            }}
            disabled={sendMutation.isPending || Boolean(pendingRequest)}
            className="h-8 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs text-[var(--text-primary)] focus:border-[#D32A43] focus:outline-none"
          >
            {conversations.map((conversation) => (
              <option key={conversation._id} value={conversation._id}>
                {conversation.title}
              </option>
            ))}
          </select>
        ) : (
          <p className="px-1 text-[10px] text-[var(--text-muted)]">
            Start a new conversation or ask a question below.
          </p>
        )}
      </div>

      <div
        className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-3"
        aria-live="polite"
        aria-relevant="additions text"
        aria-label="Assistant conversation"
      >
        {conversationQuery.isLoading && activeConversationId ? (
          <p className="py-4 text-center text-xs text-[var(--text-muted)]">
            Restoring conversation...
          </p>
        ) : conversationQuery.isError ? (
          <p role="alert" className="py-4 text-center text-xs text-rose-700">
            Conversation history could not be loaded.
          </p>
        ) : messages.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              How can I help?
            </p>
            <p className="mx-auto mt-1 max-w-[260px] text-xs text-[var(--text-secondary)]">
              Ask about current jobs, your applications, or hiring information you can access.
            </p>
          </div>
        ) : (
          messages.map((message, index) => {
            if (message.role === 'user') {
              return (
                <div
                  key={`${message.clientRequestId ?? 'user'}-${index}`}
                  className="flex justify-end"
                >
                  <p className="max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-[#280B27] px-3 py-2 text-xs text-white dark:bg-[#D32A43]">
                    {message.content}
                  </p>
                </div>
              );
            }

            const structured = message.structuredResponse;
            return (
              <article
                key={`assistant-${index}`}
                className="max-w-[94%] rounded-2xl rounded-bl-sm border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
              >
                {structured && (
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#D32A43]">
                      Verified response
                    </span>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[9px] font-semibold',
                        structured.insufficientEvidence
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
                      )}
                    >
                      {structured.insufficientEvidence
                        ? 'Could not verify'
                        : `${structured.confidence} confidence`}
                    </span>
                  </div>
                )}
                <AssistantAnswer text={structured?.answer ?? message.content} />
                {structured?.sources && user && (
                  <AssistantEvidence sources={structured.sources} role={user.role} />
                )}
                {message.proposedActions && message.proposedActions.length > 0 && (
                  <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
                    <p className="font-semibold">Human approval required</p>
                    {message.proposedActions.map((action) => (
                      <p key={action._id} className="mt-1">
                        {action.actionType.replace(/_/g, ' ')} for {action.targetLabel} —{' '}
                        {action.status}
                      </p>
                    ))}
                    <Link
                      to="/approvals"
                      onClick={onClose}
                      className="mt-2 inline-flex font-semibold underline"
                    >
                      Review proposals
                    </Link>
                  </div>
                )}
              </article>
            );
          })
        )}

        {sendMutation.isPending && (
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <LoaderCircle className="h-3.5 w-3.5 animate-spin text-[#D32A43]" />
            <span>Checking authorized records and documents...</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <form onSubmit={handleSubmit} className="border-t border-[var(--border-hairline)] p-3">
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            aria-label="Message the AI assistant"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask a question..."
            rows={2}
            maxLength={2000}
            disabled={
              sendMutation.isPending ||
              Boolean(sendMutation.isError) ||
              newConversationMutation.isPending
            }
            className="max-h-24 min-h-10 flex-1 resize-none rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#D32A43] focus:outline-none disabled:opacity-60"
          />
          {sendMutation.isError ? (
            <button
              type="button"
              aria-label="Retry failed message"
              onClick={() => {
                if (pendingRequest) {
                  setInput(pendingRequest.message);
                  queueMicrotask(() => void handleSend());
                }
              }}
              disabled={!pendingRequest}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#D32A43] text-white transition hover:bg-[#B82037] disabled:opacity-40"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="submit"
              aria-label="Send message"
              disabled={
                !input.trim() ||
                input.length > 2000 ||
                sendMutation.isPending ||
                newConversationMutation.isPending
              }
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#D32A43] text-white transition hover:bg-[#B82037] disabled:opacity-40"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <p className="mt-1 text-right text-[9px] text-[var(--text-muted)]">
          Enter to send · Shift+Enter for a new line
        </p>
      </form>
    </section>
  );
}

export function FloatingAssistant() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [unread, setUnread] = useState(false);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef(open);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    if (!open) launcherRef.current?.focus();
  }, [open]);

  if (!user) return null;

  const openPanel = () => {
    setHasOpened(true);
    setOpen(true);
    setUnread(false);
  };
  const closePanel = () => setOpen(false);
  const handleNewResponse = () => {
    if (!openRef.current) setUnread(true);
  };

  return (
    <>
      {hasOpened && (
        <AssistantChatPanel
          open={open}
          onClose={closePanel}
          onNewResponse={handleNewResponse}
        />
      )}
      {!open && (
        <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-[70] flex items-center gap-3 sm:bottom-6 sm:right-6">
          <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-lg">
            Need help? Ask AI
          </span>
          <button
            ref={launcherRef}
            type="button"
            onClick={openPanel}
            aria-label={unread ? 'Open AI Assistant, new response' : 'Open AI Assistant'}
            aria-haspopup="dialog"
            aria-controls="assistant-widget-dialog"
            className="ai-assistant-float relative flex h-14 w-14 items-center justify-center rounded-full bg-[#D32A43] text-white shadow-xl shadow-rose-900/20 transition-transform duration-200 hover:scale-105 hover:bg-[#B82037] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D32A43] motion-reduce:transform-none"
          >
            <Bot className="h-6 w-6" aria-hidden="true" />
            {unread && (
              <span
                aria-label="New assistant response"
                className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full border-2 border-[var(--bg-surface)] bg-emerald-400"
              />
            )}
          </button>
        </div>
      )}
    </>
  );
}
