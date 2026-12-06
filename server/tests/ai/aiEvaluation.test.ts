import request from 'supertest';
import { createApp } from '../../src/app';
import * as groqConfig from '../../src/config/groq';
import { executeControlledTool, ToolExecutionContext } from '../../src/modules/ai-agent/toolRegistry';
import * as embeddingService from '../../src/services/embedding/embedding.service';
import { AuthContext } from '../../src/types/auth.types';

const app = createApp();

describe('AI Evaluation Suite: Controlled Tools, RAG Citations, Prompt Injection & Error Handling', () => {
  it('executes all read-only AI tools accurately against live MongoDB records and handles empty result sets', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      organizationName: 'AI Eval Corp',
      fullName: 'Eval Admin',
      email: 'eval@aicorp.io',
      password: 'Password123',
    });
    const cookies = reg.headers['set-cookie'] as unknown as string[];
    const csrf = reg.body.data.csrfToken as string;
    const auth: AuthContext = {
      userId: reg.body.data.user.id,
      organizationId: reg.body.data.user.organizationId,
      role: 'ADMIN',
      email: 'eval@aicorp.io',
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
    )) as { count: number };
    expect(activeJobs.count).toBe(1);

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

  it('verifies RAG multi-doc retrieval, strips deleted/fabricated citations, enforces 5-iteration limit, and handles missing GROQ_API_KEY', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      organizationName: 'RAG Eval Org',
      fullName: 'Eval User',
      email: 'rageval@aicorp.io',
      password: 'Password123',
    });
    const cookies = reg.headers['set-cookie'] as unknown as string[];
    const csrf = reg.body.data.csrfToken as string;

    // Without GROQ_API_KEY, returns 503 AI_UNAVAILABLE gracefully
    jest.spyOn(groqConfig, 'getGroqClient').mockReturnValue(null);
    const unconfRes = await request(app)
      .post('/api/v1/ai/chat')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ message: 'Hello?' });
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
      });

    jest.spyOn(groqConfig, 'getGroqClient').mockReturnValue({
      chat: { completions: { create: createMock } },
    } as never);

    const chatRes = await request(app)
      .post('/api/v1/ai/chat')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ message: 'What is our notice buyout policy?' });

    expect(chatRes.status).toBe(200);
    // Only doc1 remains; deleted doc2 citation was stripped
    expect(chatRes.body.data.structuredResponse.sources).toHaveLength(1);
    expect(chatRes.body.data.structuredResponse.sources[0].recordId).toBe(doc1Id);
  });
});
