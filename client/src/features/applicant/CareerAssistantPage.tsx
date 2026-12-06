import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertCircle, Bot, Send, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiRequest, ApiError } from '@/lib/api';
import { StructuredSource } from '@/types/domain';

interface AiChatResponse {
  conversationId: string;
  title: string;
  message: string;
  structuredResponse: {
    answer: string;
    sources: StructuredSource[];
    confidence: 'high' | 'medium' | 'low';
    insufficientEvidence: boolean;
  };
  toolsUsed: string[];
  proposedActions: unknown[];
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  confidence?: 'high' | 'medium' | 'low';
  sources?: StructuredSource[];
}

const STARTER_PROMPTS = [
  'How do I tailor my resume for a senior frontend role?',
  'What should I prepare for a technical interview?',
  'How do I negotiate a salary offer?',
  'What skills are most in demand right now?',
];

export function CareerAssistantPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);

  const sendMutation = useMutation({
    mutationFn: async (message: string) =>
      (
        await apiRequest<AiChatResponse>('/ai/chat', {
          method: 'POST',
          body: JSON.stringify({ conversationId, message }),
        })
      ).data,
    onSuccess: (res) => {
      setConversationId(res.conversationId);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.structuredResponse?.answer ?? res.message,
          confidence: res.structuredResponse?.confidence,
          sources: res.structuredResponse?.sources,
        },
      ]);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'The AI assistant is unavailable');
    },
  });

  const handleSend = (text?: string) => {
    const msg = (text ?? input).trim();
    if (!msg || sendMutation.isPending) return;
    setMessages((prev) => [...prev, { role: 'user', content: msg }]);
    setInput('');
    sendMutation.mutate(msg);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">
          Career Guidance
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">AI Career Assistant</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Get guidance on roles, resumes, and interviews. This assistant is for career and
          application advice only.
        </p>
      </div>

      <Card className="flex h-[calc(100vh-15rem)] flex-col overflow-hidden">
        <div className="flex items-center gap-3 border-b border-[var(--border-hairline)] px-6 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl defitex-gradient-banner text-white">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold">Career Assistant</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Practical advice on applications, resumes, and interviews
            </p>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {messages.length === 0 ? (
            <div className="mx-auto max-w-xl py-8 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-surface-subtle)] text-[#D32A43]">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-extrabold">How can I help your job search?</h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Ask about resume tips, interview preparation, or how to approach a role.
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
            messages.map((msg, idx) => {
              if (msg.role === 'user') {
                return (
                  <div key={idx} className="flex justify-end">
                    <div className="max-w-xl rounded-2xl rounded-br-xs bg-[#280B27] px-4 py-3 text-sm text-white dark:bg-[#D32A43]">
                      {msg.content}
                    </div>
                  </div>
                );
              }
              return (
                <div key={idx} className="max-w-3xl space-y-2">
                  <div className="rounded-2xl rounded-bl-xs border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#D32A43]">
                        Career Guidance
                      </span>
                      {msg.confidence && <Badge variant="info">{msg.confidence} confidence</Badge>}
                    </div>
                    <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--text-primary)]">
                      {msg.content}
                    </p>
                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-3 border-t border-[var(--border-hairline)] pt-3">
                        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                          Sources
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {msg.sources.map((src, sIdx) => (
                            <Badge key={sIdx} variant="default">
                              {src.label}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {sendMutation.isPending && (
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <div className="h-2.5 w-2.5 animate-ping rounded-full bg-[#D32A43]" />
              <span>Thinking...</span>
            </div>
          )}

          {sendMutation.isError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>The AI assistant is currently unavailable. Please try again later.</span>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-3 border-t border-[var(--border-hairline)] p-4"
        >
          <Input
            aria-label="Ask the career assistant"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about resume tips, interviews, or a specific role..."
            disabled={sendMutation.isPending}
          />
          <Button type="submit" disabled={sendMutation.isPending || !input.trim()}>
            <Send className="h-4 w-4" />
            Send
          </Button>
        </form>
      </Card>
    </div>
  );
}
