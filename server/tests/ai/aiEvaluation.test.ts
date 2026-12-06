import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../../src/app';
import { addUserAndLogin, loginAsAdmin } from '../helpers/testAuth';
import * as groqConfig from '../../src/config/groq';
import {
  executeControlledTool,
  getGroqToolsForRole,
  ToolExecutionContext,
} from '../../src/modules/ai-agent/toolRegistry';
import * as embeddingService from '../../src/services/embedding/embedding.service';
import { AuthContext } from '../../src/types/auth.types';
import { JobModel } from '../../src/modules/jobs/job.model';
import { ApplicationModel } from '../../src/modules/applications/application.model';

const app = createApp();

describe('AI Evaluation Suite: Controlled Tools, RAG Citations, Prompt Injection & Error Handling', () => {
  it('executes all read-only AI tools accurately against live MongoDB records and handles empty result sets', async () => {
    // Administrative accounts are provisioned directly (public registration only creates USER).
    const admin = await loginAsAdmin(app, 'AI Eval Corp');
    const cookies = admin.cookies;
    const csrf = admin.csrfToken;
    const auth: AuthContext = {
      userId: admin.userId,
      organizationId: admin.organizationId,
      role: 'ADMIN',
      email: admin.email,
      fullName: 'Eval Admin',
    };

    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        title: 'Senior React + Node Developer',
        department: 'Engineering',
        description: 'Build web apps.',
        requiredSkills: ['React', 'Node.js'],
        experienceMin: 3,
        experienceMax: 7,
        location: 'Remote',
        status: 'OPEN',
        hiringManagerId: admin.userId,
      });
    const jobId = jobRes.body.data._id as string;

    await request(app)
      .post('/api/v1/candidates')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Immediate React Dev',
        email: 'imm@aicorp.io',
        skills: ['React', 'Node.js'],
        experienceYears: 4,
        noticePeriodDays: 0,
        stage: 'TECHNICAL_ROUND',
        assignedJobId: jobId,
      });

    await request(app)
      .post('/api/v1/candidates')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Shortlisted Python Dev',
        email: 'short@aicorp.io',
        skills: ['Python'],
        experienceYears: 2,
        noticePeriodDays: 14,
        stage: 'SHORTLISTED',
        assignedJobId: jobId,
      });

    const ctx: ToolExecutionContext = {
      auth,
      conversationId: 'conv_eval',
      verifiedEvidence: new Map(),
      createdProposals: [],
    };

    // 1. Join within 15 days
    const within15 = (await executeControlledTool(
      'search_candidates',
      JSON.stringify({ maxNoticePeriodDays: 15 }),
      ctx,
    )) as { count: number };
    expect(within15.count).toBe(2);

    // 2. React and Node.js
    const reactNode = (await executeControlledTool(
      'search_candidates',
      JSON.stringify({ skills: ['React', 'Node.js'] }),
      ctx,
    )) as { count: number; candidates: Array<{ fullName: string }> };
    expect(reactNode.count).toBe(1);
    expect(reactNode.candidates[0]?.fullName).toBe('Immediate React Dev');

    // 3. > 3 years experience
    const expGt3 = (await executeControlledTool(
      'search_candidates',
      JSON.stringify({ minExperience: 3.1 }),
      ctx,
    )) as { count: number };
    expect(expGt3.count).toBe(1);

    // 4. Currently in technical round
    const techRound = (await executeControlledTool(
      'search_candidates',
      JSON.stringify({ stage: 'TECHNICAL_ROUND' }),
      ctx,
    )) as { count: number };
    expect(techRound.count).toBe(1);

    // 5. Immediate availability
    const immediate = (await executeControlledTool(
      'search_candidates',
      JSON.stringify({ maxNoticePeriodDays: 0 }),
      ctx,
    )) as { count: number };
    expect(immediate.count).toBe(1);

    // 6. Active jobs
    const activeJobs = (await executeControlledTool(
      'search_jobs',
      JSON.stringify({ status: 'OPEN' }),
      ctx,
    )) as { count: number; total: number };
    expect(activeJobs.count).toBe(1);
    expect(activeJobs.total).toBe(1);

    // 7. Pipeline summary (shortlisted count = 1)
    const pipeSummary = (await executeControlledTool(
      'get_pipeline_summary',
      JSON.stringify({}),
      ctx,
    )) as { stageCounts: Array<{ stage: string; count: number }> };
    const shortlisted = pipeSummary.stageCounts.find((s) => s.stage === 'SHORTLISTED');
    expect(shortlisted?.count).toBe(1);

    // 8. Empty result set (no fabricated candidates)
    const emptySearch = (await executeControlledTool(
      'search_candidates',
      JSON.stringify({ skills: ['Haskell', 'Rust'] }),
      ctx,
    )) as { count: number; candidates: unknown[] };
    expect(emptySearch.count).toBe(0);
    expect(emptySearch.candidates).toEqual([]);
  });

  it('denies USER access to every internal AI tool', async () => {
    const admin = await loginAsAdmin(app, 'AI Role Guard Org');
    const applicant = await addUserAndLogin(app, admin.organizationId, 'USER', 'Applicant');
    const ctx: ToolExecutionContext = {
      auth: {
        userId: applicant.userId,
        organizationId: applicant.organizationId,
        role: 'USER',
        email: applicant.email,
        fullName: 'Applicant',
      },
      conversationId: 'user_tool_guard',
      verifiedEvidence: new Map(),
      createdProposals: [],
    };
    const toolNames = [
      'search_candidates',
      'get_candidate_details',
      'search_jobs',
      'get_pipeline_summary',
      'search_documents',
      'propose_stage_change',
      'propose_candidate_update',
    ];

    expect(getGroqToolsForRole('USER').map((tool) => tool.function.name)).toEqual([
      'search_public_jobs',
      'get_job_details',
      'get_my_applications',
      'get_application_status',
    ]);
    await Promise.all(
      toolNames.map((toolName) =>
        expect(executeControlledTool(toolName, '{}', ctx)).rejects.toMatchObject({
          statusCode: 403,
          code: 'PERMISSION_DENIED',
        }),
      ),
    );
  });

  it('returns only matching public open jobs to applicants and excludes expired, closed, and cross-organization jobs', async () => {
    const admin = await loginAsAdmin(app, 'Applicant Job Search Org');
    const applicant = await addUserAndLogin(app, admin.organizationId, 'USER', 'Job Search User');
    const otherOrganizationId = new mongoose.Types.ObjectId().toString();
    const ctx: ToolExecutionContext = {
      auth: {
        userId: applicant.userId,
        organizationId: applicant.organizationId,
        role: 'USER',
        email: applicant.email,
        fullName: 'Job Search User',
      },
      conversationId: 'public_job_search_test',
      verifiedEvidence: new Map(),
      createdProposals: [],
    };
    const baseJob = {
      organizationId: applicant.organizationId,
      department: 'Engineering',
      description: 'Build accessible web applications.',
      requiredSkills: ['React', 'TypeScript'],
      experienceMin: 0,
      experienceMax: 2,
      employmentType: 'FULL_TIME' as const,
      location: 'Noida',
      salaryRange: { min: 100000, max: 150000, currency: 'INR' },
      hiringManagerId: admin.userId,
      status: 'OPEN' as const,
      closesAt: new Date(Date.now() + 86_400_000),
      createdBy: admin.userId,
    };

    await JobModel.create({ ...baseJob, title: 'Frontend React Engineer' });
    await JobModel.create({
      ...baseJob,
      title: 'Senior React Engineer',
      experienceMax: 5,
    });
    await JobModel.create({ ...baseJob, title: 'Remote React Engineer', location: 'Remote' });
    await JobModel.create({
      ...baseJob,
      title: 'Closed React Engineer',
      status: 'CLOSED',
    });
    await JobModel.create({
      ...baseJob,
      title: 'Expired React Engineer',
      closesAt: new Date(Date.now() - 60_000),
    });
    await JobModel.create({
      ...baseJob,
      title: 'Other Organization React Engineer',
      organizationId: otherOrganizationId,
    });

    const matches = (await executeControlledTool(
      'search_public_jobs',
      JSON.stringify({
        query: 'Noida',
        skills: ['React'],
        location: 'Noida',
        minExperience: 0,
        maxExperience: 2,
        employmentType: 'FULL_TIME',
      }),
      ctx,
    )) as { jobs: Array<Record<string, unknown>>; count: number; total: number };

    expect(matches.count).toBe(1);
    expect(matches.total).toBe(1);
    expect(matches.jobs[0]).toMatchObject({
      title: 'Frontend React Engineer',
      location: 'Noida',
      experienceMin: 0,
      experienceMax: 2,
    });
    expect(matches.jobs[0]).not.toHaveProperty('salaryRange');
    expect(matches.jobs[0]).not.toHaveProperty('hiringManagerId');
    expect(matches.jobs[0]).not.toHaveProperty('organizationId');

    const closedSearch = (await executeControlledTool(
      'search_public_jobs',
      JSON.stringify({ query: 'Closed React Engineer' }),
      ctx,
    )) as { jobs: unknown[]; count: number };
    expect(closedSearch.count).toBe(0);
    expect(closedSearch.jobs).toEqual([]);

    await expect(
      executeControlledTool(
        'search_public_jobs',
        JSON.stringify({ minExperience: 4, maxExperience: 1 }),
        ctx,
      ),
    ).rejects.toMatchObject({ name: 'ZodError' });
    await expect(
      executeControlledTool('search_public_jobs', JSON.stringify({ extraField: true }), ctx),
    ).rejects.toMatchObject({ name: 'ZodError' });
  });

  it('retrieves only the signed-in applicant’s safe application facts', async () => {
    const admin = await loginAsAdmin(app, 'Applicant Application AI Org');
    const applicant = await addUserAndLogin(app, admin.organizationId, 'USER', 'Application Owner');
    const otherApplicant = await addUserAndLogin(app, admin.organizationId, 'USER', 'Other Applicant');
    const job = await JobModel.create({
      organizationId: applicant.organizationId,
      title: 'Application Test Engineer',
      department: 'Engineering',
      description: 'Build reliable services.',
      requiredSkills: ['TypeScript'],
      experienceMin: 1,
      experienceMax: 4,
      employmentType: 'FULL_TIME',
      location: 'Remote',
      salaryRange: { min: 90000, max: 120000, currency: 'USD' },
      hiringManagerId: admin.userId,
      status: 'OPEN',
      createdBy: admin.userId,
    });
    const makeApplication = async (userId: string, fullName: string, status: 'INTERVIEW_SCHEDULED' | 'SELECTED') =>
      ApplicationModel.create({
        organizationId: applicant.organizationId,
        userId,
        candidateId: new mongoose.Types.ObjectId(),
        jobId: job._id,
        status,
        statusHistory: [{ fromStatus: null, toStatus: status, changedBy: userId }],
        fullName,
        email: `${fullName.toLowerCase().replaceAll(' ', '.')}@hireflow.test`,
        phone: '+1-555-0101',
        currentLocation: 'Remote',
        highestEducation: 'BSc',
        college: 'Test University',
        graduationYear: 2022,
        experienceYears: 3,
        employmentStatus: 'Employed',
        skills: ['TypeScript'],
        whyInterested: 'Interested in the role.',
        noticePeriodDays: 30,
        expectedSalary: 110000,
        resume: {
          fileName: 'resume.pdf',
          storageKey: 'private/resume.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 120,
        },
        interviewSchedule: {
          date: new Date(Date.now() + 86_400_000),
          duration: 45,
          location: 'Video call',
          meetingLink: 'https://meet.example.test/private',
          notes: 'Internal recruiter note',
        },
        adminNotes: 'Private review note',
      });

    const ownApplication = await makeApplication(
      applicant.userId,
      'Application Owner',
      'INTERVIEW_SCHEDULED',
    );
    await makeApplication(otherApplicant.userId, 'Other Applicant', 'SELECTED');
    const ctx: ToolExecutionContext = {
      auth: {
        userId: applicant.userId,
        organizationId: applicant.organizationId,
        role: 'USER',
        email: applicant.email,
        fullName: 'Application Owner',
      },
      conversationId: 'application_ai_scope_test',
      verifiedEvidence: new Map(),
      createdProposals: [],
    };

    const listed = (await executeControlledTool(
      'get_my_applications',
      '{}',
      ctx,
    )) as { applications: Array<Record<string, unknown>>; count: number };
    expect(listed.count).toBe(1);
    expect(listed.applications[0]).toMatchObject({
      recordId: ownApplication._id.toString(),
      jobTitle: 'Application Test Engineer',
      status: 'INTERVIEW_SCHEDULED',
    });
    for (const privateField of [
      'fullName',
      'email',
      'phone',
      'expectedSalary',
      'adminNotes',
      'resume',
      'candidateId',
    ]) {
      expect(listed.applications[0]).not.toHaveProperty(privateField);
    }

    const status = (await executeControlledTool(
      'get_application_status',
      JSON.stringify({ applicationId: ownApplication._id.toString() }),
      ctx,
    )) as { application: Record<string, unknown> };
    expect(status.application.status).toBe('INTERVIEW_SCHEDULED');
    expect(status.application.interviewDate).toBeDefined();
    expect(status.application).not.toHaveProperty('interviewNotes');

    const otherApplication = await ApplicationModel.findOne({
      userId: otherApplicant.userId,
    }).lean();
    await expect(
      executeControlledTool(
        'get_application_status',
        JSON.stringify({ applicationId: otherApplication?._id.toString() }),
        ctx,
      ),
    ).rejects.toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });
  });

  it('fails closed when factual answers have malformed output or no verifiable citations', async () => {
    const admin = await loginAsAdmin(app, 'AI Citation Guard Org');
    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        title: 'Citation Test Job',
        department: 'Engineering',
        description: 'Test job description.',
        experienceMin: 1,
        experienceMax: 3,
        location: 'Remote',
      });
    expect(jobRes.status).toBe(201);

    const searchJobsCall = (id: string) => ({
      choices: [
        {
          message: {
            content: '',
            tool_calls: [
              {
                id,
                type: 'function',
                function: { name: 'search_jobs', arguments: '{}' },
              },
            ],
          },
        },
      ],
    });
    const createMock = jest
      .fn()
      .mockResolvedValueOnce(searchJobsCall('search-1'))
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                answer: 'A fabricated candidate detail.',
                sources: [
                  {
                    type: 'job',
                    recordId: jobRes.body.data._id,
                    label: 'Citation Test Job',
                    field: 'title',
                    value: 'Fabricated Job Title',
                  },
                ],
                confidence: 'high',
                insufficientEvidence: false,
              }),
            },
          },
        ],
      })
      .mockResolvedValueOnce(searchJobsCall('search-2'))
      .mockResolvedValueOnce({
        choices: [{ message: { content: 'This is not valid structured output.' } }],
      });
    jest.spyOn(groqConfig, 'getGroqClient').mockReturnValue({
      chat: { completions: { create: createMock } },
    } as never);

    for (const [index, message] of ['Find the job details.', 'Summarize the job.'].entries()) {
      const response = await request(app)
        .post('/api/v1/ai/chat')
        .set('Cookie', admin.cookies)
        .set('X-CSRF-Token', admin.csrfToken)
        .send({
          message,
          clientRequestId: `00000000-0000-4000-8000-00000000000${index + 5}`,
        });

      expect(response.status).toBe(200);
      expect(response.body.data.structuredResponse).toMatchObject({
        answer: "I don't know based on the available recruitment records and uploaded documents.",
        sources: [],
        confidence: 'low',
        insufficientEvidence: true,
      });
    }
  });

  it('fails closed on deleted or fabricated RAG citations and accepts exact retrieved chunks', async () => {
    // Documents and the grounded agent are ADMIN-only; provision an ADMIN session directly.
    const admin = await loginAsAdmin(app, 'RAG Eval Org');
    const cookies = admin.cookies;
    const csrf = admin.csrfToken;

    // Without GROQ_API_KEY, returns 503 AI_UNAVAILABLE gracefully
    jest.spyOn(groqConfig, 'getGroqClient').mockReturnValue(null);
    const unconfRes = await request(app)
      .post('/api/v1/ai/chat')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        message: 'Hello?',
        clientRequestId: '00000000-0000-4000-8000-000000000007',
      });
    expect(unconfRes.status).toBe(503);
    expect(unconfRes.body.code).toBe('AI_UNAVAILABLE');

    jest.spyOn(embeddingService, 'embedBatch').mockResolvedValue([[0.95, 0.05, 0]]);
    jest.spyOn(embeddingService, 'embedText').mockResolvedValue([0.95, 0.05, 0]);

    const doc1 = await request(app)
      .post('/api/v1/documents')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .field('title', 'Interview Policy A')
      .attach('file', Buffer.from('Notice buyout is allowed up to 30 days.', 'utf8'), 'pol-a.txt');
    const doc1Id = doc1.body.data._id as string;

    const doc2 = await request(app)
      .post('/api/v1/documents')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .field('title', 'Leave Policy B')
      .attach('file', Buffer.from('Annual leave is 24 days per year.', 'utf8'), 'pol-b.txt');
    const doc2Id = doc2.body.data._id as string;

    // Delete doc2 -> verify deleted doc citation is rejected if LLM tries to cite it
    await request(app)
      .delete(`/api/v1/documents/${doc2Id}`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf);

    // Loop exceeding 5 iterations forces final synthesis on step 5 without tool calls
    const createMock = jest
      .fn()
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: '',
              tool_calls: [
                {
                  id: 'c1',
                  type: 'function',
                  function: { name: 'search_documents', arguments: JSON.stringify({ query: 'notice buyout' }) },
                },
              ],
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                answer: 'Notice buyout is allowed up to 30 days.',
                sources: [
                  {
                    type: 'document',
                    recordId: doc1Id,
                    label: 'Interview Policy A',
                    chunkId: `${doc1Id}:0`,
                    excerpt: 'A fabricated policy excerpt.',
                  },
                  {
                    type: 'document',
                    recordId: doc1Id,
                    label: 'Interview Policy A',
                    chunkId: `${doc1Id}:0`,
                    excerpt: 'Notice buyout is allowed up to 30 days.',
                  },
                  {
                    type: 'document',
                    recordId: doc2Id,
                    label: 'Deleted Doc',
                    chunkId: `${doc2Id}:0`,
                    excerpt: 'Deleted content',
                  },
                ],
                confidence: 'high',
                insufficientEvidence: false,
              }),
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: '',
              tool_calls: [
                {
                  id: 'c2',
                  type: 'function',
                  function: {
                    name: 'search_documents',
                    arguments: JSON.stringify({ query: 'notice buyout' }),
                  },
                },
              ],
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                answer: 'Notice buyout is allowed up to 30 days.',
                sources: [
                  {
                    type: 'document',
                    recordId: doc1Id,
                    label: 'Interview Policy A',
                    chunkId: `${doc1Id}:0`,
                    excerpt: 'Notice buyout is allowed up to 30 days.',
                  },
                ],
                confidence: 'high',
                insufficientEvidence: false,
              }),
            },
          },
        ],
      });

    jest.spyOn(groqConfig, 'getGroqClient').mockReturnValue({
      chat: { completions: { create: createMock } },
    } as never);

    const chatRes = await request(app)
      .post('/api/v1/ai/chat')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        message: 'What is our notice buyout policy?',
        clientRequestId: '00000000-0000-4000-8000-000000000008',
      });

    expect(chatRes.status).toBe(200);
    expect(chatRes.body.data.structuredResponse).toMatchObject({
      answer: "I couldn't find sufficient information in the available documents to answer that accurately.",
      sources: [],
      insufficientEvidence: true,
    });

    const verifiedChatRes = await request(app)
      .post('/api/v1/ai/chat')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        message: 'What does the notice buyout policy say?',
        clientRequestId: '00000000-0000-4000-8000-000000000009',
      });
    expect(verifiedChatRes.status).toBe(200);
    expect(verifiedChatRes.body.data.structuredResponse.sources).toHaveLength(1);
    expect(verifiedChatRes.body.data.structuredResponse.sources[0].recordId).toBe(doc1Id);
    expect(verifiedChatRes.body.data.structuredResponse.sources[0].excerpt).toBe(
      'Notice buyout is allowed up to 30 days.',
    );
  });
});
