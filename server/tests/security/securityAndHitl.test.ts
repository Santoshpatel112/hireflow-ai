import request from 'supertest';
import { createApp } from '../../src/app';
import { createCandidateUpdateProposal } from '../../src/modules/approvals/approval.service';
import { PendingActionModel } from '../../src/modules/approvals/pendingAction.model';
import { CandidateModel } from '../../src/modules/candidates/candidate.model';
import { DocumentModel } from '../../src/modules/documents/document.model';
import { addUserAndLogin, loginAsAdmin } from '../helpers/testAuth';

const app = createApp();

describe('Security & HITL Matrix: 2-Role RBAC, Tenant Isolation, CSRF, NoSQL Injection & Approval Bypass Defenses', () => {
  it('enforces the 2-role permission matrix, tenant isolation, NoSQL sanitization, and HITL invariants', async () => {
    // 1. Provision two independent organizations. Each loginAsAdmin call creates a
    // brand-new organization with an ADMIN session (public registration only creates USER).
    const admin = await loginAsAdmin(app, 'Matrix Org 1');
    const org2Admin = await loginAsAdmin(app, 'Matrix Org 2');

    // An applicant (USER) that belongs to Org 1.
    const applicant = await addUserAndLogin(app, admin.organizationId, 'USER', 'Applicant User');

    // --- Least privilege: USER is denied every admin-only endpoint ---
    const userCreateJob = await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', applicant.cookies)
      .set('X-CSRF-Token', applicant.csrfToken)
      .send({
        title: 'Applicant Blocked Job',
        department: 'Engineering',
        description: 'Applicants must not be able to create jobs.',
        experienceMin: 1,
        experienceMax: 2,
        location: 'Remote',
      });
    expect(userCreateJob.status).toBe(403);
    expect(userCreateJob.body.code).toBe('PERMISSION_DENIED');

    const userListUsers = await request(app).get('/api/v1/users').set('Cookie', applicant.cookies);
    expect(userListUsers.status).toBe(403);

    const userAudit = await request(app).get('/api/v1/audit-logs').set('Cookie', applicant.cookies);
    expect(userAudit.status).toBe(403);

    // --- ADMIN can create jobs and candidates ---
    // Job A is owned by the acting admin; Job B has no hiring manager assignment.
    const jobA = await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        title: 'Owned Job',
        department: 'Engineering',
        description: 'Job owned by the acting admin.',
        experienceMin: 2,
        experienceMax: 5,
        location: 'Remote',
        hiringManagerId: admin.userId,
      });
    expect(jobA.status).toBe(201);

    const jobB = await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        title: 'Unassigned Job',
        department: 'Sales',
        description: 'Job with no hiring manager assignment.',
        experienceMin: 2,
        experienceMax: 5,
        location: 'Remote',
      });
    expect(jobB.status).toBe(201);

    const candA = await request(app)
      .post('/api/v1/candidates')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        fullName: 'Candidate A',
        email: 'canda@m1.io',
        assignedJobId: jobA.body.data._id,
        stage: 'SCREENING',
      });
    expect(candA.status).toBe(201);

    const candB = await request(app)
      .post('/api/v1/candidates')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        fullName: 'Candidate B',
        email: 'candb@m1.io',
        assignedJobId: jobB.body.data._id,
        stage: 'SCREENING',
      });
    expect(candB.status).toBe(201);

    const candAId = candA.body.data._id as string;
    const candBId = candB.body.data._id as string;

    expect(
      (await request(app).get('/api/v1/candidates').set('Cookie', applicant.cookies)).status,
    ).toBe(403);
    expect(
      (await request(app).get(`/api/v1/candidates/${candAId}`).set('Cookie', applicant.cookies))
        .status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/v1/candidates/${candAId}/resume`)
          .set('Cookie', applicant.cookies)
      ).status,
    ).toBe(403);

    const privateDocument = await DocumentModel.create({
      organizationId: admin.organizationId,
      title: 'Private Org Policy',
      originalFileName: 'policy.txt',
      mimeType: 'text/plain',
      sizeBytes: 4,
      storageKey: 'orgs/private/policy.txt',
      category: 'POLICY',
      status: 'INDEXED',
      chunkCount: 0,
      embeddingModel: 'Xenova/all-MiniLM-L6-v2',
      uploadedBy: admin.userId,
    });

    // --- Tenant isolation (IDOR): the Org 2 admin cannot read or act on Org 1 records ---
    expect(
      (await request(app).get(`/api/v1/candidates/${candAId}`).set('Cookie', org2Admin.cookies)).status,
    ).toBe(404);
    expect(
      (await request(app).get(`/api/v1/jobs/${jobA.body.data._id}`).set('Cookie', org2Admin.cookies)).status,
    ).toBe(404);
    expect(
      (await request(app).get(`/api/v1/documents/${privateDocument._id}`).set('Cookie', org2Admin.cookies))
        .status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .get(`/api/v1/documents/${privateDocument._id}/download`)
          .set('Cookie', org2Admin.cookies)
      ).status,
    ).toBe(404);
    expect(
      (await request(app).get(`/api/v1/documents/${privateDocument._id}`).set('Cookie', applicant.cookies))
        .status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/pipeline/candidates/${candAId}/stage`)
          .set('Cookie', org2Admin.cookies)
          .set('X-CSRF-Token', org2Admin.csrfToken)
          .send({ toStage: 'SHORTLISTED' })
      ).status,
    ).toBe(404);

    // Sanity check: the owning admin can read its own candidate.
    expect(
      (await request(app).get(`/api/v1/candidates/${candAId}`).set('Cookie', admin.cookies)).status,
    ).toBe(200);

    // --- NoSQL injection payload in login is rejected by request validation ---
    const nosqlLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: { $ne: null }, password: { $gt: '' } });
    expect(nosqlLogin.status).toBe(400);

    // --- Mass assignment: the register body cannot force a role or an organizationId ---
    const massAssign = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Sneaky Applicant',
      email: 'sneaky@m2.io',
      password: 'Password123',
      role: 'ADMIN',
      organizationId: admin.organizationId,
    });
    expect(massAssign.status).toBe(201);
    expect(massAssign.body.data.user.role).toBe('USER');
    expect(massAssign.body.data.user.organizationId).not.toBe(admin.organizationId);

    // --- HITL security invariants: create a PendingAction on Candidate A ---
    const pending = await PendingActionModel.create({
      organizationId: admin.organizationId,
      actionType: 'CHANGE_STAGE',
      targetEntityType: 'Candidate',
      targetEntityId: candAId,
      targetLabel: 'Candidate A',
      requestedBy: admin.userId,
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

    // Applicant (USER) approval denied by RBAC
    expect(
      (
        await request(app)
          .post(`/api/v1/approvals/${pending._id.toString()}/approve`)
          .set('Cookie', applicant.cookies)
          .set('X-CSRF-Token', applicant.csrfToken)
          .send({})
      ).status,
    ).toBe(403);

    // Cross-organization approval denied (Org 2 admin cannot see Org 1's action)
    expect(
      (
        await request(app)
          .post(`/api/v1/approvals/${pending._id.toString()}/approve`)
          .set('Cookie', org2Admin.cookies)
          .set('X-CSRF-Token', org2Admin.csrfToken)
          .send({})
      ).status,
    ).toBe(404);

    // Reject leaves Candidate A untouched
    const rejectRes = await request(app)
      .post(`/api/v1/approvals/${pending._id.toString()}/reject`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ reason: 'Not ready yet' });
    expect(rejectRes.status).toBe(200);
    const candAAfterReject = await CandidateModel.findById(candAId).lean();
    expect(candAAfterReject?.stage).toBe('SCREENING');
    // Candidate B is also completely untouched
    const candBAfterReject = await CandidateModel.findById(candBId).lean();
    expect(candBAfterReject?.stage).toBe('SCREENING');

    // --- Privileged/protected field defense ---
    // The reachable guard is the proposal-creation layer: fields outside the allow-list
    // (e.g. "role", "passwordHash") are rejected before a PendingAction is ever created.
    await expect(
      createCandidateUpdateProposal({
        auth: {
          userId: admin.userId,
          organizationId: admin.organizationId,
          role: 'ADMIN',
          email: admin.email,
          fullName: 'Matrix Org 1 Admin',
        },
        candidateId: candAId,
        updates: { role: 'ADMIN', passwordHash: 'hacked' },
        reason: 'Attempt to inject protected fields via an AI proposal',
      }),
    ).rejects.toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR' });

    // Defense-in-depth: an action tampered directly in the database to carry protected
    // fields must never be executed through the approval endpoint, and the candidate
    // must remain unchanged.
    const maliciousAction = await PendingActionModel.create({
      organizationId: admin.organizationId,
      actionType: 'UPDATE_CANDIDATE',
      targetEntityType: 'Candidate',
      targetEntityId: candAId,
      targetLabel: 'Candidate A',
      requestedBy: admin.userId,
      reason: 'Tampered field test',
      expectedCurrentState: { targetVersion: 0 },
      proposedChanges: { role: 'ADMIN', passwordHash: 'hacked' },
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 600_000),
    });
    const blockedMalicious = await request(app)
      .post(`/api/v1/approvals/${maliciousAction._id.toString()}/approve`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({});
    // The execution layer re-validates against the allow-list before applying any change,
    // so the tampered action is rejected and the candidate is left untouched.
    expect(blockedMalicious.status).toBe(400);
    expect(blockedMalicious.body.code).toBe('VALIDATION_ERROR');
    const candAAfterMalicious = await CandidateModel.findById(candAId).lean();
    expect(candAAfterMalicious?.stage).toBe('SCREENING');
  });
});
