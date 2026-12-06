import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { OrganizationModel } from '../modules/auth/organization.model';
import { CandidateModel } from '../modules/candidates/candidate.model';
import { DocumentChunkModel, DocumentModel } from '../modules/documents/document.model';
import { JobModel } from '../modules/jobs/job.model';
import { PendingActionModel } from '../modules/approvals/pendingAction.model';
import { UserModel } from '../modules/users/user.model';

async function seed(): Promise<void> {
  await connectDatabase(env.MONGODB_URI);

  const existingOrg = await OrganizationModel.findOne({ slug: 'defitex-talent' });
  if (existingOrg) {
    logger.info('Seed data already exists; skipping duplicate seed.');
    await disconnectDatabase();
    return;
  }

  const org = await OrganizationModel.create({
    name: 'Defitex Talent Solutions',
    slug: 'defitex-talent',
    settings: { defaultCurrency: 'USD', allowViewerAiRead: true },
  });

  const passwordHash = await bcrypt.hash('DemoPass123!', 12);

  const [admin, recruiter, hiringManager, viewer] = await UserModel.create([
    {
      organizationId: org._id,
      fullName: 'Priya Nair',
      email: 'admin@hireflow.demo',
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
    },
    {
      organizationId: org._id,
      fullName: 'Arjun Kapoor',
      email: 'recruiter@hireflow.demo',
      passwordHash,
      role: 'RECRUITER',
      status: 'ACTIVE',
    },
    {
      organizationId: org._id,
      fullName: 'Sneha Kulkarni',
      email: 'hm@hireflow.demo',
      passwordHash,
      role: 'HIRING_MANAGER',
      status: 'ACTIVE',
    },
    {
      organizationId: org._id,
      fullName: 'Karan Mehta',
      email: 'viewer@hireflow.demo',
      passwordHash,
      role: 'VIEWER',
      status: 'ACTIVE',
    },
  ]);

  const [job1, job2, job3] = await JobModel.create([
    {
      organizationId: org._id,
      title: 'Senior Full Stack Engineer',
      department: 'Engineering',
      description:
        'Design and build enterprise recruitment workflows using React, TypeScript, Node.js, and MongoDB.',
      requiredSkills: ['React', 'TypeScript', 'Node.js', 'MongoDB'],
      experienceMin: 3,
      experienceMax: 7,
      employmentType: 'FULL_TIME',
      location: 'Gurugram / Hybrid',
      salaryRange: { min: 110000, max: 155000, currency: 'USD' },
      hiringManagerId: hiringManager!._id,
      status: 'OPEN',
      createdBy: admin!._id,
    },
    {
      organizationId: org._id,
      title: 'Staff AI & ML Platform Engineer',
      department: 'AI & Data',
      description:
        'Architect RAG pipelines, tool-calling agents, and production vector retrieval systems.',
      requiredSkills: ['Python', 'TypeScript', 'RAG', 'Vector Search'],
      experienceMin: 5,
      experienceMax: 10,
      employmentType: 'FULL_TIME',
      location: 'Remote (India / US)',
      salaryRange: { min: 145000, max: 195000, currency: 'USD' },
      hiringManagerId: hiringManager!._id,
      status: 'OPEN',
      createdBy: recruiter!._id,
    },
    {
      organizationId: org._id,
      title: 'Enterprise Talent Acquisition Lead',
      department: 'People Operations',
      description: 'Lead technical recruiting pipelines, hiring manager alignment, and SLA tracking.',
      requiredSkills: ['ATS', 'Technical Recruiting', 'Stakeholder Management'],
      experienceMin: 4,
      experienceMax: 8,
      employmentType: 'FULL_TIME',
      location: 'Bengaluru',
      salaryRange: { min: 85000, max: 120000, currency: 'USD' },
      hiringManagerId: admin!._id,
      status: 'OPEN',
      createdBy: admin!._id,
    },
  ]);

  const candidates = await CandidateModel.create([
    {
      organizationId: org._id,
      fullName: 'Rahul Sharma',
      email: 'rahul.sharma@example.com',
      phone: '+91-9876543210',
      skills: ['React', 'Node.js', 'TypeScript', 'MongoDB'],
      experienceYears: 4.5,
      currentCompany: 'FinStack Labs',
      currentSalary: 95000,
      expectedSalary: 125000,
      noticePeriodDays: 7,
      assignedJobId: job1!._id,
      stage: 'SCREENING',
      stageHistory: [
        { fromStage: null, toStage: 'APPLIED', changedBy: recruiter!._id, reason: 'Direct application' },
        { fromStage: 'APPLIED', toStage: 'SCREENING', changedBy: recruiter!._id, reason: 'Strong full-stack match' },
      ],
      source: 'MANUAL',
      createdBy: recruiter!._id,
    },
    {
      organizationId: org._id,
      fullName: 'Ananya Iyer',
      email: 'ananya.iyer@example.com',
      phone: '+91-9820011223',
      skills: ['React', 'TypeScript', 'GraphQL', 'Node.js'],
      experienceYears: 6,
      currentCompany: 'CloudPulse',
      expectedSalary: 148000,
      noticePeriodDays: 0,
      assignedJobId: job1!._id,
      stage: 'TECHNICAL_ROUND',
      stageHistory: [
        { fromStage: null, toStage: 'APPLIED', changedBy: recruiter!._id, reason: 'Referral' },
        { fromStage: 'APPLIED', toStage: 'SHORTLISTED', changedBy: recruiter!._id, reason: 'Immediate joiner' },
        { fromStage: 'SHORTLISTED', toStage: 'TECHNICAL_ROUND', changedBy: hiringManager!._id, reason: 'Passed screen' },
      ],
      source: 'REFERRAL',
      createdBy: recruiter!._id,
    },
    {
      organizationId: org._id,
      fullName: 'Vikramaditya Rao',
      email: 'vikram.rao@example.com',
      phone: '+1-415-555-0148',
      skills: ['Python', 'RAG', 'Vector Search', 'TypeScript'],
      experienceYears: 7,
      currentCompany: 'VectorMind AI',
      expectedSalary: 175000,
      noticePeriodDays: 15,
      assignedJobId: job2!._id,
      stage: 'SHORTLISTED',
      stageHistory: [
        { fromStage: null, toStage: 'APPLIED', changedBy: recruiter!._id, reason: 'Applied' },
        { fromStage: 'APPLIED', toStage: 'SHORTLISTED', changedBy: recruiter!._id, reason: 'Deep RAG background' },
      ],
      source: 'CAREER_PAGE',
      createdBy: recruiter!._id,
    },
    {
      organizationId: org._id,
      fullName: 'Meera Krishnan',
      email: 'meera.k@example.com',
      phone: '+91-9900112233',
      skills: ['React', 'Next.js', 'Tailwind CSS'],
      experienceYears: 3.5,
      currentCompany: 'PixelCraft',
      expectedSalary: 112000,
      noticePeriodDays: 30,
      assignedJobId: job1!._id,
      stage: 'INTERVIEW',
      stageHistory: [
        { fromStage: null, toStage: 'APPLIED', changedBy: recruiter!._id, reason: 'Applied' },
        { fromStage: 'APPLIED', toStage: 'INTERVIEW', changedBy: recruiter!._id, reason: 'UI portfolio approved' },
      ],
      source: 'MANUAL',
      createdBy: recruiter!._id,
    },
    {
      organizationId: org._id,
      fullName: 'Siddharth Joshi',
      email: 'siddharth.joshi@example.com',
      phone: '+91-9811223344',
      skills: ['Technical Recruiting', 'ATS', 'Stakeholder Management'],
      experienceYears: 5,
      currentCompany: 'TalentBridge',
      expectedSalary: 98000,
      noticePeriodDays: 15,
      assignedJobId: job3!._id,
      stage: 'OFFERED',
      stageHistory: [
        { fromStage: null, toStage: 'APPLIED', changedBy: admin!._id, reason: 'Applied' },
        { fromStage: 'APPLIED', toStage: 'OFFERED', changedBy: admin!._id, reason: 'Final panel approved' },
      ],
      source: 'AGENCY',
      createdBy: admin!._id,
    },
    {
      organizationId: org._id,
      fullName: 'Divya Menon',
      email: 'divya.menon@example.com',
      phone: '+91-9845012345',
      skills: ['Node.js', 'MongoDB', 'Docker', 'AWS'],
      experienceYears: 5,
      currentCompany: 'ScaleGrid',
      expectedSalary: 132000,
      noticePeriodDays: 0,
      assignedJobId: job1!._id,
      stage: 'HIRED',
      stageHistory: [
        { fromStage: null, toStage: 'APPLIED', changedBy: recruiter!._id, reason: 'Applied' },
        { fromStage: 'APPLIED', toStage: 'HIRED', changedBy: admin!._id, reason: 'Offer accepted' },
      ],
      source: 'REFERRAL',
      createdBy: recruiter!._id,
    },
  ]);

  const rahul = candidates[0]!;
  await PendingActionModel.create({
    organizationId: org._id,
    actionType: 'CHANGE_STAGE',
    targetEntityType: 'Candidate',
    targetEntityId: rahul._id,
    targetLabel: rahul.fullName,
    requestedBy: recruiter!._id,
    reason: '7-day notice period and full React/Node.js stack alignment for Senior Full Stack role',
    expectedCurrentState: { stage: rahul.stage, targetVersion: rahul.__v },
    proposedChanges: { stage: 'SHORTLISTED' },
    status: 'PENDING',
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });

  // Seed a sample recruitment policy document record for immediate browsing
  const policyDoc = await DocumentModel.create({
    organizationId: org._id,
    title: 'Defitex Recruitment & Interview Policy 2026',
    originalFileName: 'defitex-recruitment-policy.txt',
    mimeType: 'text/plain',
    sizeBytes: 640,
    storageKey: `orgs/${org._id.toString()}/docs/seed-policy.txt`,
    category: 'POLICY',
    status: 'INDEXED',
    chunkCount: 1,
    embeddingModel: env.EMBEDDING_MODEL,
    uploadedBy: admin!._id,
  });

  await DocumentChunkModel.create({
    documentId: policyDoc._id,
    organizationId: org._id,
    chunkId: `${policyDoc._id.toString()}:0`,
    chunkIndex: 0,
    pageNumber: 1,
    text: 'Defitex Recruitment Policy: All engineering candidates complete a 20-minute initial screening, followed by a 60-minute Technical Round focused on system design and live coding, and a 30-minute HR Round covering notice period and compensation alignment. Immediate joiners (0-15 days notice) are prioritized for urgent client deployments.',
    embedding: new Array(384).fill(0.05),
  });

  logger.info(
    {
      org: org.name,
      admin: admin!.email,
      recruiter: recruiter!.email,
      hiringManager: hiringManager!.email,
      viewer: viewer!.email,
    },
    'Seeded HireFlow AI demo workspace successfully',
  );

  await disconnectDatabase();
}

seed().catch((err) => {
  logger.error({ err }, 'Seed failed');
  process.exit(1);
});
