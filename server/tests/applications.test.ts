import request from 'supertest';
import { createApp } from '../src/app';
import { addUserAndLogin, loginAsAdmin } from './helpers/testAuth';

const app = createApp();

const applicationFields = {
  fullName: 'Applicant One',
  phone: '+1 555 0100',
  currentLocation: 'Toronto',
  highestEducation: 'BSc Computer Science',
  college: 'University of Toronto',
  graduationYear: '2021',
  experienceYears: '3',
  employmentStatus: 'Employed',
  skills: 'React, TypeScript, Node.js',
  linkedInUrl: 'https://linkedin.com/in/applicant-one',
  githubUrl: 'https://github.com/applicant-one',
  portfolioUrl: '',
  coverLetter: 'I am excited to apply.',
  whyInterested: 'I am interested in building useful recruitment software.',
  noticePeriodDays: '30',
  expectedSalary: '90000',
};

describe('Applicant job applications', () => {
  it('requires a valid complete form and resume, links the authenticated applicant, and exposes the resume only through authorized download', async () => {
    const admin = await loginAsAdmin(app, 'Application Test Org');
    const applicant = await addUserAndLogin(app, admin.organizationId, 'USER', 'Applicant One');
    const otherApplicant = await addUserAndLogin(app, admin.organizationId, 'USER', 'Applicant Two');

    const jobResponse = await request(app)
      .post('/api/v1/jobs')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        title: 'Product Engineer',
        department: 'Engineering',
        description: 'Build product features.',
        requiredSkills: ['React'],
        experienceMin: 1,
        experienceMax: 5,
        employmentType: 'FULL_TIME',
        location: 'Remote',
        salaryRange: { min: 70000, max: 110000, currency: 'USD' },
        status: 'OPEN',
        hiringManagerId: admin.userId,
      });
    expect(jobResponse.status).toBe(201);
    const jobId = jobResponse.body.data._id as string;

    const incomplete = await request(app)
      .post('/api/v1/applications')
      .set('Cookie', applicant.cookies)
      .set('X-CSRF-Token', applicant.csrfToken)
      .field('jobId', jobId);
    expect(incomplete.status).toBe(400);
    expect(incomplete.body.code).toBe('VALIDATION_ERROR');
    expect((await request(app).get('/api/v1/applications').set('Cookie', admin.cookies)).body.data)
      .toHaveLength(0);

    const invalidResume = await request(app)
      .post('/api/v1/applications')
      .set('Cookie', applicant.cookies)
      .set('X-CSRF-Token', applicant.csrfToken)
      .field('jobId', jobId)
      .field('email', applicant.email)
      .field(applicationFields)
      .attach('resume', Buffer.from('not a PDF'), {
        filename: 'resume.pdf',
        contentType: 'application/pdf',
      });
    expect(invalidResume.status).toBe(400);
    expect(invalidResume.body.code).toBe('INVALID_FILE_TYPE');

    const oversizedResume = await request(app)
      .post('/api/v1/applications')
      .set('Cookie', applicant.cookies)
      .set('X-CSRF-Token', applicant.csrfToken)
      .field('jobId', jobId)
      .field('email', applicant.email)
      .field(applicationFields)
      .attach('resume', Buffer.alloc(5 * 1024 * 1024 + 1, 0x41), {
        filename: 'oversized.pdf',
        contentType: 'application/pdf',
      });
    expect(oversizedResume.status).toBe(400);
    expect(oversizedResume.body.code).toBe('FILE_ERROR');

    const wrongIdentity = await request(app)
      .post('/api/v1/applications')
      .set('Cookie', applicant.cookies)
      .set('X-CSRF-Token', applicant.csrfToken)
      .field('jobId', jobId)
      .field('email', 'someone-else@example.com')
      .field(applicationFields)
      .attach('resume', Buffer.from('%PDF-1.4\nHireFlow resume'), {
        filename: 'applicant-resume.pdf',
        contentType: 'application/pdf',
      });
    expect(wrongIdentity.status).toBe(400);
    expect(wrongIdentity.body.message).toContain('signed-in account');

    const submitted = await request(app)
      .post('/api/v1/applications')
      .set('Cookie', applicant.cookies)
      .set('X-CSRF-Token', applicant.csrfToken)
      .field('jobId', jobId)
      .field('email', applicant.email)
      .field('userId', otherApplicant.userId)
      .field('organizationId', 'attacker-controlled')
      .field(applicationFields)
      .attach('resume', Buffer.from('%PDF-1.4\nHireFlow resume'), {
        filename: 'applicant-resume.pdf',
        contentType: 'application/pdf',
      });
    expect(submitted.status).toBe(201);
    expect(submitted.body.data.userId).toBe(applicant.userId);
    expect(submitted.body.data.organizationId).toBe(admin.organizationId);
    expect(submitted.body.data.email).toBe(applicant.email);
    expect(submitted.body.data.status).toBe('APPLIED');
    expect(submitted.body.data.resume).toMatchObject({
      fileName: 'applicant-resume.pdf',
      mimeType: 'application/pdf',
    });
    expect(submitted.body.data.resume.storageKey).toBeUndefined();
    const applicationId = submitted.body.data._id as string;

    const adminApplications = await request(app)
      .get('/api/v1/applications')
      .set('Cookie', admin.cookies);
    expect(adminApplications.status).toBe(200);
    expect(adminApplications.body.data).toHaveLength(1);
    expect(adminApplications.body.data[0].userId._id).toBe(applicant.userId);
    expect(adminApplications.body.data[0].candidateId.email).toBe(applicant.email);
    expect(adminApplications.body.data[0].resume.storageKey).toBeUndefined();

    const resumeDownload = await request(app)
      .get(`/api/v1/applications/${applicationId}/resume`)
      .set('Cookie', admin.cookies);
    expect(resumeDownload.status).toBe(200);
    expect(resumeDownload.headers['content-type']).toContain('application/pdf');

    const forbiddenResume = await request(app)
      .get(`/api/v1/applications/${applicationId}/resume`)
      .set('Cookie', otherApplicant.cookies);
    expect(forbiddenResume.status).toBe(403);

    const duplicate = await request(app)
      .post('/api/v1/applications')
      .set('Cookie', applicant.cookies)
      .set('X-CSRF-Token', applicant.csrfToken)
      .field('jobId', jobId)
      .field('email', applicant.email)
      .field(applicationFields)
      .attach('resume', Buffer.from('%PDF-1.4\nduplicate'), {
        filename: 'duplicate.pdf',
        contentType: 'application/pdf',
      });
    expect(duplicate.status).toBe(409);

    const statusUpdate = await request(app)
      .patch(`/api/v1/applications/${applicationId}/status`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ status: 'SHORTLISTED' });
    expect(statusUpdate.status).toBe(200);

    const interviewDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const reviewUpdate = await request(app)
      .patch(`/api/v1/applications/${applicationId}/review`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        adminNotes: 'Internal recruiter note',
        interviewSchedule: {
          date: interviewDate,
          duration: 45,
          location: 'Video call',
          meetingLink: 'https://meet.example.com/interview',
          notes: 'Technical discussion',
        },
      });
    expect(reviewUpdate.status).toBe(200);

    const applicantApplications = await request(app)
      .get('/api/v1/applications/mine')
      .set('Cookie', applicant.cookies);
    const reviewedApplication = applicantApplications.body.data.find(
      (application: { _id: string }) => application._id === applicationId,
    );
    expect(reviewedApplication.status).toBe('INTERVIEW_SCHEDULED');
    expect(reviewedApplication.interviewSchedule.location).toBe('Video call');
    expect(reviewedApplication.adminNotes).toBeUndefined();
    const adminApplicationDetail = await request(app)
      .get(`/api/v1/applications/${applicationId}`)
      .set('Cookie', admin.cookies);
    expect(adminApplicationDetail.body.data.adminNotes).toBe('Internal recruiter note');

    const otherOrganizationAdmin = await loginAsAdmin(app, 'Separate Application Org');
    const otherOrgDownload = await request(app)
      .get(`/api/v1/applications/${applicationId}/resume`)
      .set('Cookie', otherOrganizationAdmin.cookies);
    expect(otherOrgDownload.status).toBe(404);

    for (const title of ['Product Engineer II', 'Staff Product Engineer']) {
      const additionalJob = await request(app)
        .post('/api/v1/jobs')
        .set('Cookie', admin.cookies)
        .set('X-CSRF-Token', admin.csrfToken)
        .send({
          title,
          department: 'Engineering',
          description: 'Build product features.',
          requiredSkills: ['React'],
          experienceMin: 1,
          experienceMax: 8,
          employmentType: 'FULL_TIME',
          location: 'Remote',
          salaryRange: { min: 70000, max: 130000, currency: 'USD' },
          status: 'OPEN',
          hiringManagerId: admin.userId,
        });
      expect(additionalJob.status).toBe(201);
      const additionalApplication = await request(app)
        .post('/api/v1/applications')
        .set('Cookie', applicant.cookies)
        .set('X-CSRF-Token', applicant.csrfToken)
        .field('jobId', additionalJob.body.data._id)
        .field('email', applicant.email)
        .field(applicationFields)
        .attach('resume', Buffer.from('%PDF-1.4\nAnother application'), {
          filename: `${title.replaceAll(' ', '-')}.pdf`,
          contentType: 'application/pdf',
        });
      expect(additionalApplication.status).toBe(201);
    }

    const finalApplicantList = await request(app)
      .get('/api/v1/applications/mine')
      .set('Cookie', applicant.cookies);
    expect(finalApplicantList.body.data).toHaveLength(3);

    const applicantSummary = await request(app)
      .get('/api/v1/applications/summary')
      .set('Cookie', applicant.cookies);
    expect(applicantSummary.body.data.total).toBe(3);
    expect(applicantSummary.body.data.byStatus.INTERVIEW_SCHEDULED).toBe(1);

    const adminOverview = await request(app)
      .get('/api/v1/dashboard/overview?rangeDays=7')
      .set('Cookie', admin.cookies);
    expect(adminOverview.body.data.kpis.totalApplications).toBe(3);
    expect(adminOverview.body.data.kpis.interviewApplications).toBe(1);
    expect(adminOverview.body.data.charts.applicationJobDistribution).toHaveLength(3);
    expect(adminOverview.body.data.lists.recentApplications).toHaveLength(3);

    const otherApplicantAccess = await request(app)
      .get(`/api/v1/applications/${applicationId}`)
      .set('Cookie', otherApplicant.cookies);
    expect(otherApplicantAccess.status).toBe(403);
  });
});
