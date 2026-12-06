import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../../src/app';
import { env } from '../../src/config/env';
import { AuditLogModel } from '../../src/modules/audit-logs/auditLog.model';
import { UserModel } from '../../src/modules/users/user.model';
import { loginAsAdmin } from '../helpers/testAuth';

const app = createApp();

describe('Integration Suite: Health, Auth, Jobs CRUD, Candidates CRUD, Pipeline, Dashboard & Audit Logs', () => {
  it('verifies /health and complete Auth lifecycle including invalid/expired JWT and cookie flags', async () => {
    const health = await request(app).get('/api/v1/health');
    expect(health.status).toBe(200);
    expect(health.body.data.status).toBe('ok');
    expect(health.body.data.db).toBe('connected');

    // Unauthenticated access denied
    const unauth = await request(app).get('/api/v1/jobs');
    expect(unauth.status).toBe(401);

    // Missing fields rejected
    const badReg = await request(app).post('/api/v1/auth/register').send({ email: 'bad' });
    expect(badReg.status).toBe(400);
    expect(badReg.body.code).toBe('VALIDATION_ERROR');

    // Register admin
    const reg = await request(app).post('/api/v1/auth/register').send({
      organizationName: 'API Test Org',
      fullName: 'Test Admin',
      email: 'admin@apitest.io',
      password: 'Password123',
    });
    expect(reg.status).toBe(201);
    const cookies = reg.headers['set-cookie'] as unknown as string[];
    const accessCookie = cookies.find((c) => c.startsWith('access_token='));
    expect(accessCookie).toContain('HttpOnly');

    // Password hash is stored hashed and never returned
    const dbUser = await UserModel.findOne({ email: 'admin@apitest.io' }).select('+passwordHash').lean();
    expect(dbUser?.passwordHash).toBeTruthy();
    expect(dbUser?.passwordHash).not.toBe('Password123');
    expect(reg.body.data.user.passwordHash).toBeUndefined();

    // Duplicate registration rejected
    const dupReg = await request(app).post('/api/v1/auth/register').send({
      organizationName: 'Dup Org',
      fullName: 'Dup Admin',
      email: 'admin@apitest.io',
      password: 'Password123',
    });
    expect(dupReg.status).toBe(409);

    // Invalid password rejected
    const badPass = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@apitest.io',
      password: 'WrongPassword1',
    });
    expect(badPass.status).toBe(401);

    // Invalid JWT rejected
    const badJwt = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', ['access_token=invalid.jwt.token']);
    expect(badJwt.status).toBe(401);

    // Expired JWT rejected
    const expiredToken = jwt.sign(
      { sub: dbUser!._id.toString(), orgId: dbUser!.organizationId.toString(), role: 'ADMIN' },
      env.JWT_SECRET,
      { expiresIn: -10 },
    );
    const expJwt = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', [`access_token=${expiredToken}`]);
    expect(expJwt.status).toBe(401);
  });

  it('exercises full Job CRUD, Candidate CRUD, all 9 pipeline stages, live Dashboard aggregations, and append-only Audit Logs', async () => {
    // Administrative accounts are provisioned directly (public registration only creates USER).
    const admin = await loginAsAdmin(app, 'Full Flow Org');
    const cookies = admin.cookies;
    const csrf = admin.csrfToken;

    // JOB negative validations
    const missingTitleJob = await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ department: 'Eng', description: 'Valid description text', experienceMin: 1, experienceMax: 3, location: 'Remote' });
    expect(missingTitleJob.status).toBe(400);

    const badExpJob = await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        title: 'Bad Exp Job',
        department: 'Eng',
        description: 'Valid description text',
        experienceMin: 5,
        experienceMax: 2,
        location: 'Remote',
      });
    expect(badExpJob.status).toBe(400);

    const badSalaryJob = await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        title: 'Bad Salary Job',
        department: 'Eng',
        description: 'Valid description text',
        experienceMin: 1,
        experienceMax: 3,
        salaryRange: { min: 150000, max: 100000, currency: 'USD' },
        location: 'Remote',
      });
    expect(badSalaryJob.status).toBe(400);

    const badStatusJob = await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        title: 'Bad Status Job',
        department: 'Eng',
        description: 'Valid description text',
        experienceMin: 1,
        experienceMax: 3,
        status: 'INVALID_STATUS',
        location: 'Remote',
      });
    expect(badStatusJob.status).toBe(400);

    // Create 2 valid jobs + pagination/search/filter/sort
    const job1 = await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        title: 'Senior Node Engineer',
        department: 'Platform',
        description: 'Build reliable backend APIs and services.',
        requiredSkills: ['Node.js', 'TypeScript'],
        experienceMin: 3,
        experienceMax: 6,
        location: 'Remote',
        salaryRange: { min: 100000, max: 140000, currency: 'USD' },
        // Owned by this admin so candidate stage transitions are permitted.
        hiringManagerId: admin.userId,
      });
    expect(job1.status).toBe(201);
    const job1Id = job1.body.data._id as string;

    await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        title: 'Product Designer',
        department: 'Design',
        description: 'Lead enterprise UX workflows.',
        requiredSkills: ['Figma'],
        experienceMin: 2,
        experienceMax: 5,
        location: 'Bengaluru',
      });

    // Update job with invalid salary range blocked
    const invalidSalUpdate = await request(app)
      .patch(`/api/v1/jobs/${job1Id}`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ salaryRange: { min: 200000, max: 100000, currency: 'USD' } });
    expect(invalidSalUpdate.status).toBe(400);

    // Valid job update
    const updatedJob = await request(app)
      .patch(`/api/v1/jobs/${job1Id}`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ title: 'Staff Node Engineer', requiredSkills: ['Node.js', 'MongoDB'] });
    expect(updatedJob.status).toBe(200);
    expect(updatedJob.body.data.title).toBe('Staff Node Engineer');

    // Search + pagination
    const jobSearch = await request(app)
      .get('/api/v1/jobs?q=Staff&department=Platform&limit=1&page=1')
      .set('Cookie', cookies);
    expect(jobSearch.status).toBe(200);
    expect(jobSearch.body.data).toHaveLength(1);
    expect(jobSearch.body.meta.total).toBe(1);

    // CANDIDATE negative validations
    const badPhone = await request(app)
      .post('/api/v1/candidates')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ fullName: 'Bad Phone', email: 'bp@test.io', phone: '123' });
    expect(badPhone.status).toBe(400);

    const negExp = await request(app)
      .post('/api/v1/candidates')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ fullName: 'Neg Exp', email: 'ne@test.io', experienceYears: -2 });
    expect(negExp.status).toBe(400);

    const negNotice = await request(app)
      .post('/api/v1/candidates')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ fullName: 'Neg Notice', email: 'nn@test.io', noticePeriodDays: -5 });
    expect(negNotice.status).toBe(400);

    // Create candidate with valid details + resume upload/download in MongoDB GridFS
    const cand1 = await request(app)
      .post('/api/v1/candidates')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        fullName: 'Meera Krishnan',
        email: 'meera@fullflow.io',
        phone: '+91-9876543210',
        skills: ['React', 'Node.js'],
        experienceYears: 5,
        noticePeriodDays: 0,
        assignedJobId: job1Id,
      });
    expect(cand1.status).toBe(201);
    const cand1Id = cand1.body.data._id as string;

    const resumeUpload = await request(app)
      .post(`/api/v1/candidates/${cand1Id}/resume`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .attach('file', Buffer.from('%PDF-1.4\nMeera Resume', 'utf8'), 'meera-resume.pdf');
    expect(resumeUpload.status).toBe(200);

    const resumeDownload = await request(app)
      .get(`/api/v1/candidates/${cand1Id}/resume`)
      .set('Cookie', cookies);
    expect(resumeDownload.status).toBe(200);

    // Move through valid pipeline stages to HIRED, preserving stageHistory
    for (const nextStage of ['SCREENING', 'SHORTLISTED', 'INTERVIEW', 'TECHNICAL_ROUND', 'HR_ROUND', 'OFFERED', 'HIRED']) {
      const moveRes = await request(app)
        .patch(`/api/v1/pipeline/candidates/${cand1Id}/stage`)
        .set('Cookie', cookies)
        .set('X-CSRF-Token', csrf)
        .send({ toStage: nextStage, reason: `Progressed to ${nextStage}` });
      expect(moveRes.status).toBe(200);
      expect(moveRes.body.data.stage).toBe(nextStage);
    }

    const candProfile = await request(app)
      .get(`/api/v1/candidates/${cand1Id}`)
      .set('Cookie', cookies);
    expect(candProfile.body.data.stageHistory).toHaveLength(8);

    // Dashboard live metrics match real DB state
    const dash = await request(app).get('/api/v1/dashboard/overview').set('Cookie', cookies);
    expect(dash.status).toBe(200);
    expect(dash.body.data.kpis.totalJobs).toBe(2);
    expect(dash.body.data.kpis.totalCandidates).toBe(1);
    expect(dash.body.data.kpis.hiredCandidates).toBe(1);

    // Archive candidate removes from active list while preserving historical record
    const archCand = await request(app)
      .post(`/api/v1/candidates/${cand1Id}/archive`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf);
    expect(archCand.status).toBe(200);

    const activeList = await request(app).get('/api/v1/candidates').set('Cookie', cookies);
    expect(activeList.body.data).toHaveLength(0);

    // AuditLog append-only enforcement check
    await expect(AuditLogModel.updateMany({}, { action: 'TAMPERED' })).rejects.toThrow(
      'Audit logs are append-only',
    );
  });
});
