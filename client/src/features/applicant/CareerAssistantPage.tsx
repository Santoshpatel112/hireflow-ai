import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Bot, FileText, Plus, Send, Sparkles, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { apiRequest, ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { StructuredAgentResponse, StructuredSource } from '@/types/domain';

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
  createdAt: string;
}

interface ConversationFull extends ConversationSummary {
  messages: ChatMessage[];
}

interface AiChatResponse {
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

const STARTER_PROMPTS = [
  'How do I tailor my resume for a senior frontend role?',
  'What should I prepare for a technical interview?',
  'How do I negotiate a salary offer?',
  'Find open React jobs in Noida',
];

export function CareerAssistantPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [chatError, setChatError] = useState('');
  const [pendingRequest, setPendingRequest] = useState<PendingRequest | null>(null);
  const sendingRef = useRef(false);
  const activeConversationStorageKey = `hireflow:career-conversation:${user?.id ?? 'user'}`;

  const conversationsQuery = useQuery({
    queryKey: ['career-ai', 'conversations'],
    queryFn: async () =>
      (await apiRequest<ConversationSummary[]>('/ai/conversations')).data,
  });
  const conversations = conversationsQuery.data ?? [];

  useEffect(() => {
    if (!conversationsQuery.isSuccess || activeConvId) return;
    const savedId = sessionStorage.getItem(activeConversationStorageKey);
    const selected =
      conversations.find((conversation) => conversation._id === savedId) ?? conversations[0];
    if (selected) setActiveConvId(selected._id);
  }, [activeConversationStorageKey, activeConvId, conversations, conversationsQuery.isSuccess]);

  useEffect(() => {
    if (activeConvId) {
      sessionStorage.setItem(activeConversationStorageKey, activeConvId);
    }
  }, [activeConvId, activeConversationStorageKey]);

  const activeConversationQuery = useQuery({
    queryKey: ['career-ai', 'conversation', activeConvId],
    queryFn: async () =>
      (await apiRequest<ConversationFull>(`/ai/conversations/${activeConvId}`)).data,
    enabled: Boolean(activeConvId),
  });
  const activeConversation = activeConversationQuery.data;

  const newConversationMutation = useMutation({
    mutationFn: async () =>
      (
        await apiRequest<ConversationFull>('/ai/conversations', {
          method: 'POST',
          body: JSON.stringify({ title: 'Career search' }),
        })
      ).data,
    onSuccess: (conversation) => {
      setActiveConvId(conversation._id);
      setChatError('');
      queryClient.setQueryData<ConversationSummary[]>(
        ['career-ai', 'conversations'],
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
        ['career-ai', 'conversation', conversation._id],
        conversation,
      );
    },
    onError: (error) => {
      setChatError(error instanceof ApiError ? error.message : 'Unable to create a conversation.');
    },
  });

  const deleteConversationMutation = useMutation({
    mutationFn: async (id: string) =>
      apiRequest(`/ai/conversations/${id}`, { method: 'DELETE' }),
    onSuccess: (_response, id) => {
      const remaining = conversations.filter((conversation) => conversation._id !== id);
      queryClient.setQueryData(['career-ai', 'conversations'], remaining);
      queryClient.removeQueries({ queryKey: ['career-ai', 'conversation', id] });
      if (activeConvId === id) setActiveConvId(remaining[0]?._id ?? null);
      if (pendingRequest?.conversationId === id) setPendingRequest(null);
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Unable to delete conversation.');
    },
  });

  const sendMutation = useMutation({
    mutationFn: async (request: PendingRequest) =>
      (
        await apiRequest<AiChatResponse>('/ai/chat', {
          method: 'POST',
          body: JSON.stringify({
            conversationId: request.conversationId,
            clientRequestId: request.clientRequestId,
            message: request.message,
          }),
        })
      ).data,
    onSuccess: (response, request) => {
      const conversationKey = ['career-ai', 'conversation', response.conversationId];
      const existing = queryClient.getQueryData<ConversationFull>(conversationKey);
      const messages = existing?.messages ?? [];
      const replayIndex = messages.findIndex(
        (message) =>
          message.role === 'user' && message.clientRequestId === request.clientRequestId,
      );
      const withoutReplay =
        replayIndex >= 0
          ? [...messages.slice(0, replayIndex), ...messages.slice(replayIndex + 2)]
          : messages;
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

      queryClient.setQueryData<ConversationFull>(conversationKey, {
        _id: response.conversationId,
        title: response.title,
        updatedAt: new Date().toISOString(),
        messages: [...withoutReplay, userMessage, assistantMessage],
      });
      setActiveConvId(response.conversationId);
      setPendingRequest(null);
      setInput('');
      setChatError('');
      sendingRef.current = false;
      void queryClient.invalidateQueries({ queryKey: ['career-ai', 'conversations'] });
    },
    onError: (error) => {
      const message =
        error instanceof ApiError ? error.message : 'The AI assistant is unavailable.';
      setChatError(message);
      toast.error(message);
      sendingRef.current = false;
    },
  });

  const handleSend = async (text?: string) => {
    if (sendMutation.isPending || sendingRef.current) return;
    const message = (text ?? input).trim();
    if (!message) return;

    const retrying = sendMutation.isError && pendingRequest?.message === message;
    if (sendMutation.isError && pendingRequest && !retrying) return;

    let request =
      retrying && pendingRequest
        ? pendingRequest
        : {
            message,
            clientRequestId: crypto.randomUUID(),
            conversationId: activeConvId ?? undefined,
          };
    setPendingRequest(request);
    setInput(message);
    setChatError('');
    sendingRef.current = true;

    try {
      if (!request.conversationId) {
        const conversation = await newConversationMutation.mutateAsync();
        request = { ...request, conversationId: conversation._id };
        setPendingRequest(request);
      }
      sendMutation.mutate(request);
    } catch (error) {
      setChatError(
        error instanceof ApiError ? error.message : 'Unable to start a conversation.',
      );
      sendingRef.current = false;
    }
  };

  const persistedMessages = activeConversation?.messages ?? [];
  const showPendingMessage =
    pendingRequest &&
    (!pendingRequest.conversationId || pendingRequest.conversationId === activeConvId) &&
    !persistedMessages.some(
      (message) => message.clientRequestId === pendingRequest.clientRequestId,
    );
  const messages = showPendingMessage
    ? [
        ...persistedMessages,
        {
          role: 'user' as const,
          content: pendingRequest.message,
          clientRequestId: pendingRequest.clientRequestId,
          createdAt: new Date().toISOString(),
        },
      ]
    : persistedMessages;

  return (
    <div className="grid h-[calc(100vh-8.5rem)] gap-5 lg:grid-cols-4">
      <Card className="flex flex-col overflow-hidden lg:col-span-1">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] p-4">
          <h2 className="text-sm font-bold">Conversations</h2>
          <Button
            size="sm"
            onClick={() => newConversationMutation.mutate()}
            disabled={newConversationMutation.isPending || sendMutation.isPending}
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </Button>
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto p-2.5">
          {conversationsQuery.isLoading ? (
            <p className="p-4 text-center text-xs text-[var(--text-muted)]">
              Loading conversations...
            </p>
          ) : conversationsQuery.isError ? (
            <p role="alert" className="p-4 text-center text-xs text-rose-700">
              Conversations could not be loaded.
            </p>
          ) : conversations.length === 0 ? (
            <p className="p-4 text-center text-xs text-[var(--text-muted)]">
              Start a conversation to get career guidance or find open jobs.
            </p>
          ) : (
            conversations.map((conversation) => (
              <div
                key={conversation._id}
                className={cn(
                  'group flex items-center justify-between rounded-xl px-3 py-2 text-xs transition',
                  activeConvId === conversation._id
                    ? 'bg-[#280B27] text-white dark:bg-[#D32A43]'
                    : 'hover:bg-[var(--bg-surface-subtle)]',
                )}
              >
                <button
                  type="button"
                  onClick={() => setActiveConvId(conversation._id)}
                  className="flex-1 truncate text-left font-medium"
                >
                  {conversation.title}
                </button>
                <button
                  type="button"
                  aria-label={`Delete conversation ${conversation.title}`}
                  onClick={() => deleteConversationMutation.mutate(conversation._id)}
                  disabled={deleteConversationMutation.isPending || sendMutation.isPending}
                  className="ml-2 opacity-60 hover:opacity-100 disabled:opacity-30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </Card>

      <Card className="flex flex-col overflow-hidden lg:col-span-3">
        <div className="flex items-center gap-3 border-b border-[var(--border-hairline)] px-6 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl defitex-gradient-banner text-white">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-extrabold">AI Career Assistant</h1>
            <p className="text-xs text-[var(--text-muted)]">
              Career guidance and verified open jobs from your listings
            </p>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {activeConversationQuery.isLoading && activeConvId ? (
            <p className="text-center text-sm text-[var(--text-secondary)]">
              Restoring conversation...
            </p>
          ) : activeConversationQuery.isError ? (
            <div role="alert" className="text-center text-sm text-rose-700">
              This conversation could not be loaded. Choose another or start a new one.
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto max-w-xl py-8 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-surface-subtle)] text-[#D32A43]">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-extrabold">How can I help your job search?</h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Ask about resumes, interviews, or available jobs. Job details are checked against
                current open listings.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void handleSend(prompt)}
                    disabled={sendMutation.isPending || Boolean(sendMutation.isError)}
                    className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:border-[#D32A43] hover:text-[#D32A43] disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message, index) => {
              if (message.role === 'user') {
                return (
                  <div key={`${message.clientRequestId ?? 'user'}-${index}`} className="flex justify-end">
                    <div className="max-w-xl rounded-2xl rounded-br-xs bg-[#280B27] px-4 py-3 text-sm text-white dark:bg-[#D32A43]">
                      {message.content}
                    </div>
                  </div>
                );
              }

              const structured = message.structuredResponse;
              return (
                <div key={`assistant-${index}`} className="max-w-3xl space-y-2">
                  <div className="rounded-2xl rounded-bl-xs border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#D32A43]">
                        Career Guidance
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
                            ? 'Could not verify'
                            : `${structured.confidence} confidence`}
                        </Badge>
                      )}
                    </div>
                    <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--text-primary)]">
                      {message.content}
                    </p>
                    {structured?.sources?.length ? (
                      <div className="mt-3 border-t border-[var(--border-hairline)] pt-3">
                        <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                          <FileText className="h-3.5 w-3.5" />
                          Verified job listings
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {structured.sources.map((source: StructuredSource) => (
                            <Link
                              key={`${source.type}:${source.recordId}:${source.field ?? ''}`}
                              to={
                                source.type === 'application'
                                  ? '/my-applications'
                                  : `/explore-jobs/${source.recordId}`
                              }
                              className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold hover:border-[#D32A43] hover:text-[#D32A43]"
                            >
                              {source.label}
                              {source.field && source.value !== undefined
                                ? ` (${source.field}: ${Array.isArray(source.value) ? source.value.join(', ') : source.value})`
                                : ''}
                            </Link>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}

          {sendMutation.isPending && (
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <div className="h-2.5 w-2.5 animate-ping rounded-full bg-[#D32A43]" />
              <span>Checking guidance and current job listings...</span>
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

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void handleSend();
          }}
          className="flex items-center gap-3 border-t border-[var(--border-hairline)] p-4"
        >
          <Input
            aria-label="Ask the career assistant"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Ask about resume tips, interviews, or open jobs..."
            disabled={sendMutation.isPending || Boolean(sendMutation.isError)}
          />
          {sendMutation.isError ? (
            <Button
              type="button"
              onClick={() => void handleSend(pendingRequest?.message)}
              disabled={!pendingRequest}
            >
              <Send className="h-4 w-4" />
              Retry
            </Button>
          ) : (
            <Button type="submit" disabled={sendMutation.isPending || !input.trim()}>
              <Send className="h-4 w-4" />
              Send
            </Button>
          )}
        </form>
      </Card>
    </div>
  );
}
