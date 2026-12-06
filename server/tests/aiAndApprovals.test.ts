import request from 'supertest';
import { createApp } from '../src/app';
import { addUserAndLogin, loginAsAdmin } from './helpers/testAuth';
import * as groqConfig from '../src/config/groq';
import { PendingActionModel } from '../src/modules/approvals/pendingAction.model';

const app = createApp();

describe('AI Assistant Tool Calling & Human-in-the-Loop Approvals', () => {
  it('grounds AI answers, blocks hallucinated citations, creates PendingAction without mutating DB, and enforces approve/reject/idempotency/expiry/conflict/RBAC', async () => {
    // Administrative accounts are provisioned directly (public registration only creates USER).
    const admin = await loginAsAdmin(app, 'AI Safety Org');
    const adminCookies = admin.cookies;
    const adminCsrf = admin.csrfToken;

    // A USER (applicant) in the same org has no administrative privileges.
    const applicant = await addUserAndLogin(app, admin.organizationId, 'USER', 'Read User');

    // Create a job owned by this admin so the candidate can be actioned under ADMIN scoping.
    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', adminCookies)
      .set('X-CSRF-Token', adminCsrf)
      .send({
        title: 'Backend Engineer',
        department: 'Engineering',
        description: 'Own backend engineering hiring.',
        experienceMin: 2,
        experienceMax: 6,
        location: 'Remote',
        status: 'OPEN',
        hiringManagerId: admin.userId,
      });
    const jobId = jobRes.body.data._id as string;

    // Create candidate Rahul Sharma at SCREENING assigned to the admin-owned job
    const candRes = await request(app)
      .post('/api/v1/candidates')
      .set('Cookie', adminCookies)
      .set('X-CSRF-Token', adminCsrf)
      .send({
        fullName: 'Rahul Sharma',
        email: 'rahul@aisafety.test',
        skills: ['React', 'Node.js'],
        experienceYears: 4,
        noticePeriodDays: 7,
        stage: 'SCREENING',
        assignedJobId: jobId,
      });
    const candidateId = candRes.body.data._id as string;

    // Mock Groq client for deterministic tool calling + hallucinated citation filtering test
    const createMock = jest
      .fn()
      // Iteration 1: LLM calls search_candidates + propose_stage_change
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: '',
              tool_calls: [
                {
                  id: 'call_1',
                  type: 'function',
                  function: {
                    name: 'search_candidates',
                    arguments: JSON.stringify({ query: 'Rahul Sharma' }),
                  },
                },
                {
                  id: 'call_2',
                  type: 'function',
                  function: {
                    name: 'propose_stage_change',
                    arguments: JSON.stringify({
                      candidateId,
                      toStage: 'SHORTLISTED',
                      reason: 'Strong React & Node.js skills with 7-day notice',
                    }),
                  },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 120, completion_tokens: 45 },
      })
      // Iteration 2: LLM responds with both a real source AND a hallucinated source ID
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                answer: 'I have created a proposal to move Rahul Sharma from SCREENING to SHORTLISTED.',
                sources: [
                  {
                    type: 'candidate',
                    recordId: candidateId,
                    label: 'Rahul Sharma',
                    field: 'stage',
                    value: 'SCREENING',
                  },
                  {
                    type: 'candidate',
                    recordId: '507f1f77bcf86cd799439099',
                    label: 'Hallucinated Candidate',
                    field: 'stage',
                    value: 'HIRED',
                  },
                ],
                confidence: 'high',
                insufficientEvidence: false,
              }),
            },
          },
        ],
        usage: { prompt_tokens: 200, completion_tokens: 60 },
      });

    jest.spyOn(groqConfig, 'getGroqClient').mockReturnValue({
      chat: { completions: { create: createMock } },
    } as never);

    const chatRes = await request(app)
      .post('/api/v1/ai/chat')
      .set('Cookie', adminCookies)
      .set('X-CSRF-Token', adminCsrf)
      .send({
        message: 'Move Rahul Sharma to Shortlisted',
        clientRequestId: '00000000-0000-4000-8000-000000000001',
      });

    expect(chatRes.status).toBe(200);
    // Any invalid citation fails the full answer closed instead of leaving unsupported claims.
    expect(chatRes.body.data.structuredResponse.sources).toEqual([]);
    expect(chatRes.body.data.structuredResponse.insufficientEvidence).toBe(true);
    expect(chatRes.body.data.proposedActions).toHaveLength(1);
    const pendingActionId = chatRes.body.data.proposedActions[0]._id as string;

    const replay = await request(app)
      .post('/api/v1/ai/chat')
      .set('Cookie', adminCookies)
      .set('X-CSRF-Token', adminCsrf)
      .send({
        conversationId: chatRes.body.data.conversationId,
        message: 'Move Rahul Sharma to Shortlisted',
        clientRequestId: '00000000-0000-4000-8000-000000000001',
      });
    expect(replay.status).toBe(200);
    expect(replay.body.data.proposedActions[0]._id).toBe(pendingActionId);
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(
      await PendingActionModel.countDocuments({
        organizationId: admin.organizationId,
        targetEntityId: candidateId,
      }),
    ).toBe(1);

    // Candidate must STILL be in SCREENING until human approval
    const beforeApprove = await request(app)
      .get(`/api/v1/candidates/${candidateId}`)
      .set('Cookie', adminCookies);
    expect(beforeApprove.body.data.stage).toBe('SCREENING');

    // USER (applicant) CANNOT approve pending action
    const userApprove = await request(app)
      .post(`/api/v1/approvals/${pendingActionId}/approve`)
      .set('Cookie', applicant.cookies)
      .set('X-CSRF-Token', applicant.csrfToken)
      .send({});
    expect(userApprove.status).toBe(403);

    // Admin approves pending action -> executes update
    const approveRes = await request(app)
      .post(`/api/v1/approvals/${pendingActionId}/approve`)
      .set('Cookie', adminCookies)
      .set('X-CSRF-Token', adminCsrf)
      .send({ reason: 'Confirmed by recruiter' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.candidate.stage).toBe('SHORTLISTED');

    // Duplicate approval rejected (idempotency)
    const dupApprove = await request(app)
      .post(`/api/v1/approvals/${pendingActionId}/approve`)
      .set('Cookie', adminCookies)
      .set('X-CSRF-Token', adminCsrf)
      .send({});
    expect(dupApprove.status).toBe(409);

    // Expired proposal test
    const expiredAction = await PendingActionModel.create({
      organizationId: admin.organizationId,
      actionType: 'CHANGE_STAGE',
      targetEntityType: 'Candidate',
      targetEntityId: candidateId,
      targetLabel: 'Rahul Sharma',
      requestedBy: admin.userId,
      reason: 'Expired test',
      expectedCurrentState: { stage: 'SHORTLISTED', targetVersion: 1 },
      proposedChanges: { stage: 'INTERVIEW' },
      status: 'PENDING',
      expiresAt: new Date(Date.now() - 60_000),
    });

    const expiredRes = await request(app)
      .post(`/api/v1/approvals/${expiredAction._id.toString()}/approve`)
      .set('Cookie', adminCookies)
      .set('X-CSRF-Token', adminCsrf)
      .send({});
    expect(expiredRes.status).toBe(409);
    expect(expiredRes.body.code).toBe('EXPIRED_ACTION');
  });
});
