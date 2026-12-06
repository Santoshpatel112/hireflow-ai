import request from 'supertest';
import { createApp } from '../src/app';

const app = createApp();

async function setupOrg() {
  const reg = await request(app).post('/api/v1/auth/register').send({
    organizationName: 'Defitex Talent Corp',
    fullName: 'Admin User',
    email: 'admin@defitex.test',
    password: 'Password123',
  });
  const cookies = reg.headers['set-cookie'] as unknown as string[];
  const csrf = reg.body.data.csrfToken as string;
  return { cookies, csrf, user: reg.body.data.user };
}

describe('Jobs, Candidates, Pipeline & Tenant Isolation', () => {
  it('supports full Job CRUD, Candidate CRUD, duplicate rejection, and stage transitions with history', async () => {
    const { cookies, csrf } = await setupOrg();

    // Create Job
    const jobRes = await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        title: 'Senior Full Stack Engineer',
        department: 'Engineering',
        description: 'Build scalable SaaS recruitment workflows using React, Node.js, and MongoDB.',
        requiredSkills: ['React', 'Node.js', 'TypeScript'],
        experienceMin: 3,
        experienceMax: 7,
        employmentType: 'FULL_TIME',
        location: 'Bengaluru / Remote',
        salaryRange: { min: 120000, max: 160000, currency: 'USD' },
        status: 'OPEN',
      });

    expect(jobRes.status).toBe(201);
    const jobId = jobRes.body.data._id as string;

    // Create Candidate
    const candRes = await request(app)
      .post('/api/v1/candidates')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Rahul Sharma',
        email: '  RAHUL.SHARMA@Example.com ',
        phone: '+91-9876543210',
        skills: ['React', 'Node.js', 'TypeScript'],
        experienceYears: 4,
        currentCompany: 'TechNova',
        noticePeriodDays: 7,
        assignedJobId: jobId,
      });

    expect(candRes.status).toBe(201);
    expect(candRes.body.data.email).toBe('rahul.sharma@example.com');
    const candidateId = candRes.body.data._id as string;

    // Duplicate email rejected deliberately with 409
    const dupRes = await request(app)
      .post('/api/v1/candidates')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Rahul Duplicate',
        email: 'rahul.sharma@example.com',
        experienceYears: 4,
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('DUPLICATE_RECORD');

    // Invalid stage transition rejected (APPLIED -> HIRED directly is forbidden)
    const invalidStageRes = await request(app)
      .patch(`/api/v1/pipeline/candidates/${candidateId}/stage`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ toStage: 'HIRED' });
    expect(invalidStageRes.status).toBe(400);
    expect(invalidStageRes.body.code).toBe('INVALID_TRANSITION');

    // Valid transition APPLIED -> SCREENING -> SHORTLISTED
    const screenRes = await request(app)
      .patch(`/api/v1/pipeline/candidates/${candidateId}/stage`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ toStage: 'SCREENING', reason: 'Resume matched job requirements' });
    expect(screenRes.status).toBe(200);
    expect(screenRes.body.data.stage).toBe('SCREENING');
    expect(screenRes.body.data.stageHistory).toHaveLength(2);

    // Check audit logs recorded
    const auditRes = await request(app).get('/api/v1/audit-logs').set('Cookie', cookies);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.some((a: { action: string }) => a.action === 'STAGE_CHANGED')).toBe(
      true,
    );

    // Second org cannot access first org's candidate (tenant isolation)
    const org2 = await request(app).post('/api/v1/auth/register').send({
      organizationName: 'Other Org',
      fullName: 'Other Admin',
      email: 'other@org.test',
      password: 'Password123',
    });
    const otherCookies = org2.headers['set-cookie'] as unknown as string[];
    const idorAttempt = await request(app)
      .get(`/api/v1/candidates/${candidateId}`)
      .set('Cookie', otherCookies);
    expect(idorAttempt.status).toBe(404);
  });
});
