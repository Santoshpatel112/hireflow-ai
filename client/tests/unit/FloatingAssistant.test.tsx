import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FloatingAssistant } from '../../src/features/assistant/FloatingAssistant';
import type { StructuredAgentResponse } from '../../src/types/domain';

const mockApiRequest = vi.fn();
const mockUser = {
  id: 'user-1',
  fullName: 'Alex Applicant',
  email: 'alex@example.test',
  role: 'USER' as const,
  status: 'ACTIVE' as const,
  organizationId: 'org-1',
  organizationName: 'HireFlow',
};

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser, isLoading: false }),
}));

vi.mock('@/lib/api', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
  ApiError: class ApiError extends Error {
    status: number;
    code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  },
}));

function renderWidget() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <FloatingAssistant />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function createStructuredResponse(): StructuredAgentResponse {
  return {
    answer: 'There are 2 open jobs.',
    confidence: 'high',
    insufficientEvidence: false,
    sources: [
      {
        type: 'job',
        recordId: 'job-1',
        label: 'Frontend Engineer',
        field: 'status',
        value: 'OPEN',
        retrievedAt: new Date().toISOString(),
      },
    ],
  };
}

function createChatResponse() {
  const structuredResponse = createStructuredResponse();
  return {
    conversationId: 'conversation-1',
    title: 'Open jobs',
    structuredResponse,
    message: {
      role: 'assistant' as const,
      content: structuredResponse.answer,
      structuredResponse,
      createdAt: new Date().toISOString(),
    },
  };
}

describe('FloatingAssistant', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it('sends through the existing AI API and renders its verified response and source', async () => {
    const conversation = {
      _id: 'conversation-1',
      title: 'Assistant chat',
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    mockApiRequest.mockImplementation(async (...args: unknown[]) => {
      const [path, options] = args as [string, RequestInit?];
      if (path === '/ai/conversations' && options?.method === 'POST') {
        return { data: conversation };
      }
      if (path === '/ai/conversations') return { data: [] };
      if (path === '/ai/chat') return { data: createChatResponse() };
      throw new Error(`Unexpected API request: ${path}`);
    });

    const user = userEvent.setup();
    renderWidget();
    await user.click(screen.getByRole('button', { name: 'Open AI Assistant' }));
    await user.type(screen.getByRole('textbox', { name: 'Message the AI assistant' }), 'How many open jobs?');
    await user.keyboard('{Enter}');

    expect(await screen.findByText('There are 2 open jobs.')).toBeInTheDocument();
    expect(screen.getByText('Frontend Engineer')).toBeInTheDocument();
    const chatCall = mockApiRequest.mock.calls.find(([path]) => path === '/ai/chat');
    expect(chatCall).toBeDefined();
    const requestBody = JSON.parse((chatCall?.[1] as RequestInit).body as string) as {
      clientRequestId: string;
      conversationId: string;
      message: string;
    };
    expect(requestBody).toMatchObject({
      conversationId: 'conversation-1',
      message: 'How many open jobs?',
    });
    expect(requestBody.clientRequestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it('closes on Escape and marks unread only when a response arrives while closed', async () => {
    let resolveChat: ((value: { data: ReturnType<typeof createChatResponse> }) => void) | undefined;
    const conversation = {
      _id: 'conversation-1',
      title: 'Assistant chat',
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    mockApiRequest.mockImplementation(async (...args: unknown[]) => {
      const [path, options] = args as [string, RequestInit?];
      if (path === '/ai/conversations' && options?.method === 'POST') {
        return { data: conversation };
      }
      if (path === '/ai/conversations') return { data: [] };
      if (path === '/ai/chat') {
        return new Promise((resolve) => {
          resolveChat = resolve;
        });
      }
      throw new Error(`Unexpected API request: ${path}`);
    });

    const user = userEvent.setup();
    renderWidget();
    await user.click(screen.getByRole('button', { name: 'Open AI Assistant' }));
    await screen.findByRole('dialog');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open AI Assistant' }));
    await user.type(screen.getByRole('textbox', { name: 'Message the AI assistant' }), 'Find a job');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(resolveChat).toBeDefined());
    await user.click(screen.getByRole('button', { name: 'Close AI assistant' }));
    resolveChat?.({ data: createChatResponse() });

    expect(
      await screen.findByRole('button', { name: 'Open AI Assistant, new response' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open AI Assistant, new response' }));
    expect(screen.getByRole('button', { name: 'Close AI assistant' })).toBeInTheDocument();
  });
});
