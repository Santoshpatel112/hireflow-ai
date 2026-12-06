import request from 'supertest';
import { createApp } from '../../src/app';
import { PendingActionModel } from '../../src/modules/approvals/pendingAction.model';
import { CandidateModel } from '../../src/modules/candidates/candidate.model';

const app = createApp();

describe('Security & HITL Matrix: 4-Role RBAC, IDOR, CSRF, NoSQL Injection & Approval Bypass Defenses', () => {
  it('enforces full 4-role permission matrix, Hiring Manager job scoping, NoSQL sanitization, and HITL invariants', async () => {
    // 1. Setup Org 1 with ADMIN, RECRUITER, HIRING_MANAGER, VIEWER
    const org1 = await request(app).post('/api/v1/auth/register').send({
      organizationName: 'Matrix Org 1',
      fullName: 'Org1 Admin',
      email: 'admin@m1.io',
      password: 'Password123',
    });
    const adminCookies = org1.headers['set-cookie'] as unknown as string[];
    const adminCsrf = org1.body.data.csrfToken as string;

    const createRoleUser = async (fullName: string, email: string, role: string) => {
      const r = await request(app)
        .post('/api/v1/users')
        .set('Cookie', adminCookies)
        .set('X-CSRF-Token', adminCsrf)
        .send({ fullName, email, password: 'Password123', role });
      expect(r.status).toBe(201);
      const login = await request(app).post('/api/v1/auth/login').send({ email, password: 'Password123' });
      return {
        id: r.body.data.id as string,
        cookies: login.headers['set-cookie'] as unknown as string[],
        csrf: login.body.data.csrfToken as string,
      };
    };

    const recruiter = await createRoleUser('Rec User', 'rec@m1.io', 'RECRUITER');
    const hm = await createRoleUser('HM User', 'hm@m1.io', 'HIRING_MANAGER');
    const viewer = await createRoleUser('View User', 'view@m1.io', 'VIEWER');

    // Create Job A (assigned to HM) and Job B (unassigned)
    const jobA = await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', recruiter.cookies)
      .set('X-CSRF-Token', recruiter.csrf)
      .send({
        title: 'HM Assigned Job',
        department: 'Engineering',
        description: 'Job owned by HM',
        experienceMin: 2,
        experienceMax: 5,
        location: 'Remote',
        hiringManagerId: hm.id,
      });
    expect(jobA.status).toBe(201);

    const jobB = await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', recruiter.cookies)
      .set('X-CSRF-Token', recruiter.csrf)
      .send({
        title: 'Other Unassigned Job',
        department: 'Sales',
        description: 'Job not assigned to HM',
        experienceMin: 2,
        experienceMax: 5,
        location: 'Remote',
      });
    expect(jobB.status).toBe(201);

    // HM cannot create jobs or access audit logs
    const hmCreateJob = await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', hm.cookies)
      .set('X-CSRF-Token', hm.csrf)
      .send({
        title: 'HM Blocked Job',
        department: 'Eng',
        description: 'Should fail 403',
        experienceMin: 1,
        experienceMax: 2,
        location: 'Remote',
      });
    expect(hmCreateJob.status).toBe(403);

    const hmAudit = await request(app).get('/api/v1/audit-logs').set('Cookie', hm.cookies);
    expect(hmAudit.status).toBe(403);

    // Create Candidate A (on Job A) and Candidate B (on Job B)
    const candA = await request(app)
      .post('/api/v1/candidates')
      .set('Cookie', recruiter.cookies)
      .set('X-CSRF-Token', recruiter.csrf)
      .send({
        fullName: 'Candidate A',
        email: 'canda@m1.io',
        assignedJobId: jobA.body.data._id,
        stage: 'SCREENING',
      });
    const candB = await request(app)
      .post('/api/v1/candidates')
      .set('Cookie', recruiter.cookies)
      .set('X-CSRF-Token', recruiter.csrf)
      .send({
        fullName: 'Candidate B',
        email: 'candb@m1.io',
        assignedJobId: jobB.body.data._id,
        stage: 'SCREENING',
      });

    const candAId = candA.body.data._id as string;
    const candBId = candB.body.data._id as string;

    // HM can view Candidate A, but CANNOT view Candidate B (IDOR prevention)
    expect((await request(app).get(`/api/v1/candidates/${candAId}`).set('Cookie', hm.cookies)).status).toBe(200);
    expect((await request(app).get(`/api/v1/candidates/${candBId}`).set('Cookie', hm.cookies)).status).toBe(403);

    // NoSQL injection payload in query/login stripped
    const nosqlLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: { $ne: null }, password: { $gt: '' } });
    expect(nosqlLogin.status).toBe(400);

    // Mass assignment: sending role/organizationId in register body is ignored (always ADMIN of own new org)
    const org2 = await request(app).post('/api/v1/auth/register').send({
      organizationName: 'Matrix Org 2',
      fullName: 'Org2 Admin',
      email: 'admin@m2.io',
      password: 'Password123',
      organizationId: org1.body.data.user.organizationId,
    });
    expect(org2.status).toBe(201);
    expect(org2.body.data.user.organizationId).not.toBe(org1.body.data.user.organizationId);
    const org2Cookies = org2.headers['set-cookie'] as unknown as string[];
    const org2Csrf = org2.body.data.csrfToken as string;

    // HITL Security Invariants: create PendingAction on Candidate A
    const pending = await PendingActionModel.create({
      organizationId: org1.body.data.user.organizationId,
      actionType: 'CHANGE_STAGE',
      targetEntityType: 'Candidate',
      targetEntityId: candAId,
      targetLabel: 'Candidate A',
      requestedBy: recruiter.id,
      reason: 'Shortlist after screen',
      expectedCurrentState: { stage: 'SCREENING', targetVersion: 0 },
      proposedChanges: { stage: 'SHORTLISTED' },
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 600_000),
    });

    // Unauthenticated approval denied
    expect(
      (await request(app).post(`/api/v1/approvals/${pending._id.toString()}/approve`).send({})).status,
    ).toBe(401);

    // Viewer approval denied
    expect(
      (
        await request(app)
          .post(`/api/v1/approvals/${pending._id.toString()}/approve`)
          .set('Cookie', viewer.cookies)
          .set('X-CSRF-Token', viewer.csrf)
          .send({})
      ).status,
    ).toBe(403);

    // Cross-organization approval denied
    expect(
      (
        await request(app)
          .post(`/api/v1/approvals/${pending._id.toString()}/approve`)
          .set('Cookie', org2Cookies)
          .set('X-CSRF-Token', org2Csrf)
          .send({})
      ).status,
    ).toBe(404);

    // Reject leaves Candidate A untouched
    const rejectRes = await request(app)
      .post(`/api/v1/approvals/${pending._id.toString()}/reject`)
      .set('Cookie', hm.cookies)
      .set('X-CSRF-Token', hm.csrf)
      .send({ reason: 'Not ready yet' });
    expect(rejectRes.status).toBe(200);
    const candAAfterReject = await CandidateModel.findById(candAId).lean();
    expect(candAAfterReject?.stage).toBe('SCREENING');
    // Candidate B also completely untouched
    const candBAfterReject = await CandidateModel.findById(candBId).lean();
    expect(candBAfterReject?.stage).toBe('SCREENING');

    // Protected field check: PendingAction with disallowed field ('role' or 'passwordHash') is rejected at execution
    const maliciousAction = await PendingActionModel.create({
      organizationId: org1.body.data.user.organizationId,
      actionType: 'UPDATE_CANDIDATE',
      targetEntityType: 'Candidate',
      targetEntityId: candAId,
      targetLabel: 'Candidate A',
      requestedBy: recruiter.id,
      reason: 'Tampered field test',
      expectedCurrentState: { targetVersion: 0 },
      proposedChanges: { role: 'ADMIN', passwordHash: 'hacked' },
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 600_000),
    });
    const blockedMalicious = await request(app)
      .post(`/api/v1/approvals/${maliciousAction._id.toString()}/approve`)
      .set('Cookie', adminCookies)
      .set('X-CSRF-Token', adminCsrf)
      .send({});
    expect(blockedMalicious.status).toBe(400);
  });
});
