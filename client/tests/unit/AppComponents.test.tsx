import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../src/hooks/useTheme';
import { ApprovalsPage } from '../../src/components/approvals/ApprovalsPage';
import { PipelinePage } from '../../src/components/pipeline/PipelinePage';
import { AiAssistantPage } from '../../src/features/ai-assistant/AiAssistantPage';
import { AuditLogsPage } from '../../src/features/audit/AuditLogsPage';
import { LoginPage } from '../../src/features/auth/LoginPage';
import { RegisterPage } from '../../src/features/auth/RegisterPage';
import { CandidateDetailPage } from '../../src/features/candidates/CandidateDetailPage';
import { CandidatesPage } from '../../src/features/candidates/CandidatesPage';
import { CsvImportPage } from '../../src/features/csv-import/CsvImportPage';
import { DocumentsPage } from '../../src/features/documents/DocumentsPage';
import { JobDetailPage } from '../../src/features/jobs/JobDetailPage';
import { JobsPage } from '../../src/features/jobs/JobsPage';
import { SettingsPage } from '../../src/features/settings/SettingsPage';
import { JobApplicationModal } from '../../src/features/applicant/JobApplicationModal';
import { ApplicantDashboardPage } from '../../src/features/applicant/ApplicantDashboardPage';
import { formatDate, formatDateTime } from '../../src/lib/utils';

const mockLogin = vi.fn();
const mockUser = {
  id: 'u1',
  fullName: 'Priya Nair',
  email: 'priya@hireflow.test',
  role: 'ADMIN' as const,
  status: 'ACTIVE' as const,
  organizationId: 'org1',
  organizationName: 'HireFlow Org',
};

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mockUser,
    isLoading: false,
    login: mockLogin,
    register: vi.fn(),
    logout: vi.fn(),
  }),
}));

const mockApiRequest = vi.fn();
vi.mock('@/lib/api', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
  getApiUrl: (p: string) => `/api/v1${p}`,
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

function renderWithProviders(ui: React.ReactElement, initialEntries = ['/']) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

describe('HireFlow AI Frontend Unit & Component Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.open = false;
    });
  });

  it('formats valid dates and safely handles missing or invalid values', () => {
    const isoDate = '2026-12-01T10:00:00.000Z';

    expect(formatDate(isoDate)).toBe(new Date(isoDate).toLocaleDateString());
    expect(formatDateTime(isoDate)).toBe(new Date(isoDate).toLocaleString());
    expect(formatDate(null)).toBe('Date unavailable');
    expect(formatDateTime(undefined)).toBe('Date unavailable');
    expect(formatDate('not-a-date')).toBe('Date unavailable');
  });

  it('does not submit a job application until all required fields and a resume are provided', async () => {
    mockApiRequest.mockResolvedValue({ data: {} });
    const user = userEvent.setup();
    renderWithProviders(
      <JobApplicationModal
        job={{
          _id: 'job-1',
          title: 'Product Engineer',
          department: 'Engineering',
          description: 'Build product features.',
          requiredSkills: ['React'],
          experienceMin: 1,
          experienceMax: 5,
          employmentType: 'FULL_TIME',
          location: 'Remote',
          salaryRange: { min: 70_000, max: 110_000, currency: 'USD' },
          status: 'OPEN',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }}
        open
        onClose={vi.fn()}
        onSubmitted={vi.fn()}
      />,
    );

    expect(mockApiRequest).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Submit Application' }));

    expect(await screen.findByText('Enter a valid phone number')).toBeInTheDocument();
    expect(screen.getByText('Resume is mandatory')).toBeInTheDocument();
    expect(mockApiRequest).not.toHaveBeenCalled();
  });

  it('filters applicant dashboard applications interactively using real summary and application responses', async () => {
    mockApiRequest.mockImplementation(async (path: string) => {
      if (path.startsWith('/applications/summary')) {
        return {
          data: {
            total: 2,
            byStatus: { APPLIED: 1, SHORTLISTED: 1 },
            active: 2,
            interviews: 0,
            selected: 0,
            rejected: 0,
            trend: [{ date: '2026-12-01', count: 2 }],
            trendRangeDays: 30,
            recentApplications: [],
          },
        };
      }
      if (path === '/applications/mine') {
        return {
          data: [
            {
              _id: 'app-1',
              status: 'APPLIED',
              appliedAt: '2026-12-01T10:00:00.000Z',
              statusHistory: [],
              jobId: { _id: 'job-1', title: 'Applied Engineer' },
            },
            {
              _id: 'app-2',
              status: 'SHORTLISTED',
              appliedAt: '2026-12-02T10:00:00.000Z',
              statusHistory: [],
              interviewSchedule: { date: 'invalid-date', duration: 30 },
              jobId: { _id: 'job-2', title: 'Shortlisted Engineer' },
            },
          ],
        };
      }
      return { data: [] };
    });

    const user = userEvent.setup();
    renderWithProviders(<ApplicantDashboardPage />);
    expect(await screen.findByText('Applied Engineer')).toBeInTheDocument();
    expect(screen.getByText('No upcoming interviews')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Activity' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Status' }));
    expect(screen.getByRole('button', { name: 'Status' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: /Shortlisted/ }));
    expect(await screen.findByText('Shortlisted Engineer')).toBeInTheDocument();
    expect(screen.queryByText('Applied Engineer')).not.toBeInTheDocument();
  });

  it('renders LoginPage and validates/submits credentials', async () => {
    const user = userEvent.setup();
    renderWithProviders(<LoginPage />);
    await user.type(screen.getByLabelText(/Work Email/i), 'admin@hireflow.demo');
    await user.type(screen.getByLabelText(/Password/i), 'DemoPass123!');
    await user.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith({
        email: 'admin@hireflow.demo',
        password: 'DemoPass123!',
      });
    });
  });

  it('renders JobsPage with live jobs and opens create job dialog', async () => {
    mockApiRequest.mockImplementation(async (path: string) => {
      if (path.startsWith('/jobs')) {
        return {
          data: [
            {
              _id: 'j1',
              title: 'Principal TypeScript Engineer',
              department: 'Engineering',
              description: 'Lead architecture',
              requiredSkills: ['TypeScript', 'React'],
              experienceMin: 5,
              experienceMax: 8,
              employmentType: 'FULL_TIME',
              location: 'Remote',
              salaryRange: { min: 140000, max: 180000, currency: 'USD' },
              status: 'OPEN',
              candidateCount: 4,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
          meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
        };
      }
      return { data: [] };
    });

    const user = userEvent.setup();
    renderWithProviders(<JobsPage />);
    expect(await screen.findByText('Principal TypeScript Engineer')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Create Job/i }));
    expect(screen.getByText('Create Job Posting')).toBeInTheDocument();
  });

  it('renders CandidatesPage table with candidate records', async () => {
    mockApiRequest.mockImplementation(async (path: string) => {
      if (path.startsWith('/candidates')) {
        return {
          data: [
            {
              _id: 'c1',
              fullName: 'Rahul Sharma',
              email: 'rahul@example.com',
              skills: ['React', 'Node.js'],
              experienceYears: 4,
              noticePeriodDays: 7,
              stage: 'SCREENING',
              stageHistory: [],
              source: 'MANUAL',
              recruiterNotes: [],
              isArchived: false,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
          meta: { page: 1, limit: 15, total: 1, totalPages: 1 },
        };
      }
      return { data: [] };
    });

    renderWithProviders(<CandidatesPage />);
    expect(await screen.findByText('Rahul Sharma')).toBeInTheDocument();
    expect(screen.getByText('7 days')).toBeInTheDocument();
  });

  it('renders PipelinePage and transitions candidate stage via side drawer', async () => {
    mockApiRequest.mockImplementation(async (path: string, opts?: RequestInit) => {
      if (path.startsWith('/pipeline/candidates/') && opts?.method === 'PATCH') {
        return {
          data: {
            _id: 'c1',
            fullName: 'Rahul Sharma',
            email: 'rahul@example.com',
            skills: ['React'],
            experienceYears: 4,
            noticePeriodDays: 7,
            stage: 'SHORTLISTED',
            stageHistory: [],
            source: 'MANUAL',
            recruiterNotes: [],
            isArchived: false,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        };
      }
      if (path.startsWith('/pipeline')) {
        return {
          data: {
            stages: ['APPLIED', 'SCREENING', 'SHORTLISTED'],
            allowedTransitions: { APPLIED: ['SCREENING'], SCREENING: ['SHORTLISTED'], SHORTLISTED: [] },
            totalCandidates: 1,
            columns: [
              { stage: 'APPLIED', count: 0, candidates: [] },
              {
                stage: 'SCREENING',
                count: 1,
                candidates: [
                  {
                    _id: 'c1',
                    fullName: 'Rahul Sharma',
                    email: 'rahul@example.com',
                    skills: ['React'],
                    experienceYears: 4,
                    noticePeriodDays: 7,
                    stage: 'SCREENING',
                    stageHistory: [],
                    source: 'MANUAL',
                    recruiterNotes: [],
                    isArchived: false,
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                  },
                ],
              },
              { stage: 'SHORTLISTED', count: 0, candidates: [] },
            ],
          },
        };
      }
      return { data: [] };
    });

    const user = userEvent.setup();
    renderWithProviders(<PipelinePage />);
    const candidateBtn = await screen.findByRole('button', { name: 'Rahul Sharma' });
    await user.click(candidateBtn);
    const moveBtn = await screen.findByRole('button', { name: /Move to Shortlisted/i });
    await user.click(moveBtn);

    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledWith(
        '/pipeline/candidates/c1/stage',
        expect.objectContaining({ method: 'PATCH' }),
      );
    });
  });

  it('renders CsvImportPage stepper and DocumentsPage semantic search', async () => {
    mockApiRequest.mockResolvedValue({ data: [] });
    renderWithProviders(<CsvImportPage />);
    expect(screen.getByText('CSV Import & Cleaning')).toBeInTheDocument();
    expect(screen.getByText('Upload Candidate CSV File')).toBeInTheDocument();

    renderWithProviders(<DocumentsPage />);
    expect(screen.getByText('Recruitment Documents & Vector Search')).toBeInTheDocument();
  });

  it('renders AiAssistantPage starter prompts and ApprovalsPage confirmation cards', async () => {
    mockApiRequest.mockImplementation(async (path: string) => {
      if (path.startsWith('/approvals')) {
        return {
          data: [
            {
              _id: 'pa1',
              actionType: 'CHANGE_STAGE',
              targetEntityType: 'Candidate',
              targetEntityId: 'c1',
              targetLabel: 'Rahul Sharma',
              requestedBy: { fullName: 'Arjun Kapoor' },
              reason: 'Strong technical skills',
              expectedCurrentState: { stage: 'SCREENING' },
              proposedChanges: { stage: 'SHORTLISTED' },
              status: 'PENDING',
              expiresAt: new Date(Date.now() + 600_000).toISOString(),
              createdAt: new Date().toISOString(),
            },
          ],
        };
      }
      return { data: [] };
    });

    const user = userEvent.setup();
    renderWithProviders(<AiAssistantPage />);
    expect(screen.getByText('Who can join within 15 days?')).toBeInTheDocument();

    renderWithProviders(<ApprovalsPage />);
    expect(await screen.findByText('Rahul Sharma')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Approve & Execute/i }));

    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledWith(
        '/approvals/pa1/approve',
        expect.objectContaining({ method: 'POST' }),
      );
    });
  });

  it('switches capability pills on RegisterPage and validates applicant signup inputs', async () => {
    const user = userEvent.setup();
    renderWithProviders(<RegisterPage />, ['/register']);

    expect(screen.getByText('Create your HireFlow AI applicant account')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'CSV Data Cleaning' }));
    expect(
      screen.getByText(/Normalize messy candidate spreadsheets in four steps/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Create Account/i }));
    expect(await screen.findByText(/Full name is required/i)).toBeInTheDocument();
    expect(screen.getByText(/Password must be at least 8 characters/i)).toBeInTheDocument();
  });

  it('validates salary bounds in JobsPage modal and phone format in CandidatesPage modal', async () => {
    mockApiRequest.mockResolvedValue({
      data: [],
      meta: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });

    const user = userEvent.setup();
    renderWithProviders(<JobsPage />);
    await user.click(await screen.findByRole('button', { name: /Create Job/i }));
    await user.type(screen.getByPlaceholderText('Senior React Engineer'), 'Platform Engineer');
    await user.type(screen.getByPlaceholderText('Engineering'), 'Platform');
    await user.type(screen.getByPlaceholderText('Bengaluru / Remote'), 'Remote');
    await user.type(screen.getByPlaceholderText('Role responsibilities and expectations...'), 'Build reliable systems.');
    const numberInputs = screen.getAllByRole('spinbutton');
    // salaryMin is index 2, salaryMax is index 3
    await user.clear(numberInputs[2]);
    await user.type(numberInputs[2], '150000');
    await user.clear(numberInputs[3]);
    await user.type(numberInputs[3], '90000');
    await user.click(screen.getAllByRole('button', { name: /Create Job/i }).at(-1)!);
    expect(await screen.findByText(/Max salary must be >= min salary/i)).toBeInTheDocument();

    renderWithProviders(<CandidatesPage />, ['/candidates?stage=SHORTLISTED']);
    expect(await screen.findByDisplayValue('Shortlisted')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Add Candidate/i }));
    await user.type(screen.getByPlaceholderText('Rahul Sharma'), 'Test Candidate');
    await user.type(screen.getByPlaceholderText('rahul@example.com'), 'test@example.com');
    await user.type(screen.getByPlaceholderText('+91-9876543210'), '123');
    await user.click(screen.getAllByRole('button', { name: /Add Candidate/i }).at(-1)!);
    expect(await screen.findByText(/Phone number must contain 7 to 15 digits/i)).toBeInTheDocument();
  });

  it('renders graceful empty states on JobDetailPage and CandidateDetailPage fetch errors', async () => {
    mockApiRequest.mockRejectedValue(new Error('Not found'));

    renderWithProviders(<JobDetailPage />, ['/jobs/missing-id']);
    expect(await screen.findByText('Job posting not found')).toBeInTheDocument();

    renderWithProviders(<CandidateDetailPage />, ['/candidates/missing-id']);
    expect(await screen.findByText('Candidate profile not found')).toBeInTheDocument();
  });

  it('executes semantic document search, pre-fills AI prompt query params, and renders Audit & Settings', async () => {
    mockApiRequest.mockImplementation(async (path: string, opts?: RequestInit) => {
      if (path === '/documents/search' && opts?.method === 'POST') {
        return {
          data: {
            retrievalMode: 'local_cosine_fallback',
            results: [
              {
                chunkId: 'chk-1',
                documentId: 'doc-1',
                documentTitle: 'Interview Policy',
                pageNumber: 2,
                text: 'All technical rounds require two reviewers.',
                score: 0.91,
                retrievalMode: 'local_cosine_fallback',
              },
            ],
          },
        };
      }
      if (path === '/ai/chat' && opts?.method === 'POST') {
        return {
          data: {
            conversationId: 'conv-1',
            toolsUsed: ['get_pipeline_summary'],
            proposedActions: [],
            structuredResponse: {
              answer: 'Pipeline has 3 candidates.',
              insufficientEvidence: false,
              confidence: 'high',
              sources: [{ type: 'candidate', recordId: 'c1', label: 'Rahul Sharma', field: 'stage', value: 'SCREENING' }],
              proposedActions: [],
            },
          },
        };
      }
      if (path === '/ai/conversations' && opts?.method === 'POST') {
        return {
          data: {
            _id: 'conv-1',
            title: 'Pipeline summary',
            updatedAt: new Date().toISOString(),
            messages: [],
          },
        };
      }
      if (path === '/ai/conversations/conv-1') {
        return {
          data: {
            _id: 'conv-1',
            title: 'Pipeline summary',
            updatedAt: new Date().toISOString(),
            messages: [
              { role: 'user', content: 'Summarize our hiring pipeline', createdAt: new Date().toISOString() },
              {
                role: 'assistant',
                content: 'Pipeline has 3 candidates.',
                toolsUsed: ['get_pipeline_summary'],
                structuredResponse: {
                  answer: 'Pipeline has 3 candidates.',
                  insufficientEvidence: false,
                  confidence: 'high',
                  sources: [{ type: 'candidate', recordId: 'c1', label: 'Rahul Sharma', field: 'stage', value: 'SCREENING' }],
                  proposedActions: [],
                },
                createdAt: new Date().toISOString(),
              },
            ],
          },
        };
      }
      if (path.startsWith('/audit-logs')) {
        return {
          data: [
            {
              _id: 'aud-1',
              action: 'STAGE_CHANGED',
              entityType: 'Candidate',
              entityId: 'c1',
              createdAt: new Date().toISOString(),
              actorId: { fullName: 'Priya Nair', role: 'ADMIN' },
            },
          ],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        };
      }
      if (path.startsWith('/users')) {
        return {
          data: [
            {
              id: 'u2',
              fullName: 'Arjun Applicant',
              email: 'arjun@hireflow.test',
              role: 'USER',
              status: 'ACTIVE',
              createdAt: new Date().toISOString(),
            },
          ],
        };
      }
      return { data: [] };
    });

    const user = userEvent.setup();

    renderWithProviders(<DocumentsPage />);
    await user.type(screen.getByLabelText(/Semantic document query/i), 'technical rounds');
    await user.click(screen.getByRole('button', { name: /^Search$/i }));
    expect(await screen.findByText('Interview Policy • Page 2')).toBeInTheDocument();
    expect(screen.getByText(/All technical rounds require two reviewers/i)).toBeInTheDocument();

    renderWithProviders(
      <AiAssistantPage />,
      ['/ai-assistant?prompt=Summarize%20our%20hiring%20pipeline'],
    );
    const aiInput = screen.getByLabelText('Ask HireFlow AI Assistant') as HTMLInputElement;
    expect(aiInput.value).toBe('Summarize our hiring pipeline');
    await user.click(screen.getByRole('button', { name: /^Send$/i }));
    expect(await screen.findByText('Pipeline has 3 candidates.')).toBeInTheDocument();

    renderWithProviders(<AuditLogsPage />);
    expect(await screen.findByText('STAGE_CHANGED')).toBeInTheDocument();

    renderWithProviders(<SettingsPage />);
    expect(await screen.findByText('Arjun Applicant')).toBeInTheDocument();
  });
});
