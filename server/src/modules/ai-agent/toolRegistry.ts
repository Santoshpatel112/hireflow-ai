import type { ChatCompletionTool } from 'groq-sdk/resources/chat/completions';
import mongoose from 'mongoose';
import { z } from 'zod';
import { logger } from '../../config/logger';
import { AuthContext, UserRole } from '../../types/auth.types';
import { AppError } from '../../utils/errors';
import {
  createCandidateUpdateProposal,
  createStageChangeProposal,
} from '../approvals/approval.service';
import {
  getMyApplicationStatusForAi,
  listMyApplicationsForAi,
} from '../applications/application.service';
import {
  CANDIDATE_STAGES,
  CandidateModel,
} from '../candidates/candidate.model';
import { semanticSearchDocuments } from '../documents/vectorSearch.service';
import { EMPLOYMENT_TYPES, JOB_STATUSES, JobModel } from '../jobs/job.model';
import { getPipelineBoard } from '../pipeline/pipeline.service';

export interface VerifiedEvidenceItem {
  type: 'candidate' | 'job' | 'application' | 'document' | 'pipeline';
  recordId: string;
  label: string;
  chunkId?: string;
  pageNumber?: number | null;
  verifiedFields?: Record<string, string | number | string[]>;
  text?: string;
}

export interface ToolExecutionContext {
  auth: AuthContext;
  conversationId: string;
  requestId?: string;
  verifiedEvidence: Map<string, VerifiedEvidenceItem>;
  createdProposals: Array<Record<string, unknown>>;
  clientRequestId?: string;
}

interface ControlledToolDefinition<TArgs> {
  name: string;
  description: string;
  allowedRoles: readonly UserRole[];
  jsonSchema: Record<string, unknown>;
  zodSchema: z.ZodType<TArgs, z.ZodTypeDef, unknown>;
  execute: (args: TArgs, ctx: ToolExecutionContext) => Promise<unknown>;
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const searchCandidatesSchema = z.object({
  query: z.string().trim().max(120).optional(),
  skills: z.array(z.string().trim().max(60)).max(10).optional(),
  minExperience: z.number().min(0).max(60).optional(),
  maxNoticePeriodDays: z.number().int().min(0).max(365).optional(),
  stage: z.enum(CANDIDATE_STAGES).optional(),
  jobId: z.string().trim().refine(mongoose.isValidObjectId, 'Invalid job ID').optional(),
  limit: z.number().int().min(1).max(20).default(10),
}).strict();

const getCandidateDetailsSchema = z.object({
  candidateId: z.string().trim().refine(mongoose.isValidObjectId, 'Invalid candidate ID').optional(),
  nameOrEmail: z.string().trim().max(140).optional(),
}).strict().refine(
  (value) => Boolean(value.candidateId) !== Boolean(value.nameOrEmail),
  'Provide exactly one of candidateId or nameOrEmail',
);

const searchJobsSchema = z.object({
  query: z.string().trim().max(120).optional(),
  status: z.enum(JOB_STATUSES).optional(),
  department: z.string().trim().max(80).optional(),
  limit: z.number().int().min(1).max(20).default(10),
}).strict();

const getPipelineSummarySchema = z.object({
  jobId: z.string().trim().refine(mongoose.isValidObjectId, 'Invalid job ID').optional(),
}).strict();

const searchDocumentsSchema = z.object({
  query: z.string().trim().min(2).max(400),
  documentId: z.string().trim().refine(mongoose.isValidObjectId, 'Invalid document ID').optional(),
  topK: z.number().int().min(1).max(8).default(5),
}).strict();

const proposeStageChangeSchema = z.object({
  candidateId: z.string().trim().refine(mongoose.isValidObjectId, 'Invalid candidate ID'),
  toStage: z.enum(CANDIDATE_STAGES),
  reason: z.string().trim().min(3).max(400),
}).strict();

const proposeCandidateUpdateSchema = z.object({
  candidateId: z.string().trim().refine(mongoose.isValidObjectId, 'Invalid candidate ID'),
  updates: z.object({
    noticePeriodDays: z.number().int().min(0).max(365).optional(),
    experienceYears: z.number().min(0).max(60).optional(),
    skills: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
    expectedSalary: z.number().min(0).optional(),
    currentCompany: z.string().trim().max(140).optional(),
    phone: z.string().trim().max(40).optional(),
    assignedJobId: z.string().trim().refine(mongoose.isValidObjectId, 'Invalid job ID').optional(),
  }).strict().refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'At least one candidate field must be provided',
  }),
  reason: z.string().trim().min(3).max(400),
}).strict();

const searchPublicJobsSchema = z.object({
  query: z.string().trim().min(1).max(120).optional(),
  skills: z.array(z.string().trim().min(1).max(60)).min(1).max(10).optional(),
  location: z.string().trim().min(1).max(100).optional(),
  minExperience: z.number().min(0).max(60).optional(),
  maxExperience: z.number().min(0).max(60).optional(),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
  page: z.number().int().min(1).max(50).default(1),
  limit: z.number().int().min(1).max(10).default(5),
}).strict().refine(
  (value) =>
    value.minExperience === undefined ||
    value.maxExperience === undefined ||
    value.minExperience <= value.maxExperience,
  { path: ['maxExperience'], message: 'maxExperience must be at least minExperience' },
);

const getJobDetailsSchema = z.object({
  jobId: z.string().trim().refine(mongoose.isValidObjectId, 'Invalid job ID').optional(),
  title: z.string().trim().min(1).max(160).optional(),
}).strict().refine(
  (value) => Boolean(value.jobId) !== Boolean(value.title),
  'Provide exactly one of jobId or title',
);

const getMyApplicationsSchema = z.object({
  limit: z.number().int().min(1).max(20).default(10),
}).strict();

const getApplicationStatusSchema = z.object({
  applicationId: z.string().trim().refine(mongoose.isValidObjectId, 'Invalid application ID'),
}).strict();

async function getHmAllowedJobIds(auth: AuthContext): Promise<mongoose.Types.ObjectId[] | null> {
  // In 2-role system, ADMIN has access to all jobs, USER has none
  if (auth.role !== 'ADMIN') return null;
  // ADMIN can see all jobs in their organization
  const jobs = await JobModel.find({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  })
    .select('_id')
    .lean();
  return jobs.map((j) => j._id);
}

const searchCandidatesTool: ControlledToolDefinition<z.infer<typeof searchCandidatesSchema>> = {
  name: 'search_candidates',
  description:
    'Search active candidates in the organization by skills, experience, notice period, stage, job, or keyword.',
  allowedRoles: ['ADMIN'],
  zodSchema: searchCandidatesSchema,
  jsonSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Search keyword for name, email, or company' },
      skills: { type: 'array', items: { type: 'string' }, description: 'Required skill names' },
      minExperience: { type: 'number', description: 'Minimum years of experience' },
      maxNoticePeriodDays: {
        type: 'number',
        description: 'Maximum notice period in days (0 = immediate)',
      },
      stage: { type: 'string', enum: [...CANDIDATE_STAGES] },
      jobId: { type: 'string' },
      limit: { type: 'number', description: 'Max results (1-20)' },
    },
  },
  async execute(args, ctx) {
    const filter: Record<string, unknown> = {
      organizationId: new mongoose.Types.ObjectId(ctx.auth.organizationId),
      isArchived: false,
    };

    const hmJobs = await getHmAllowedJobIds(ctx.auth);
    if (hmJobs) {
      filter.assignedJobId = { $in: hmJobs };
    }

    if (args.jobId && mongoose.isValidObjectId(args.jobId)) {
      const requested = new mongoose.Types.ObjectId(args.jobId);
      if (hmJobs && !hmJobs.some((id) => id.equals(requested))) {
        return { candidates: [], count: 0, retrievedAt: new Date().toISOString() };
      }
      filter.assignedJobId = requested;
    }

    if (args.stage) filter.stage = args.stage;
    if (args.minExperience !== undefined) {
      filter.experienceYears = { $gte: args.minExperience };
    }
    if (args.maxNoticePeriodDays !== undefined) {
      filter.noticePeriodDays = { $lte: args.maxNoticePeriodDays };
    }
    if (args.skills && args.skills.length > 0) {
      filter.skills = {
        $all: args.skills.map((skill) => new RegExp(escapeRegex(skill), 'i')),
      };
    }
    if (args.query) {
      const regex = new RegExp(escapeRegex(args.query), 'i');
      filter.$or = [{ fullName: regex }, { email: regex }, { currentCompany: regex }, { skills: regex }];
    }

    const rows = await CandidateModel.find(filter)
      .sort({ updatedAt: -1 })
      .limit(args.limit)
      .select('fullName email skills experienceYears noticePeriodDays currentCompany stage assignedJobId')
      .populate('assignedJobId', 'title')
      .lean();

    const retrievedAt = new Date().toISOString();
    const candidates = rows.map((c) => {
      const id = c._id.toString();
      ctx.verifiedEvidence.set(`candidate:${id}`, {
        type: 'candidate',
        recordId: id,
        label: c.fullName,
        verifiedFields: {
          fullName: c.fullName,
          email: c.email,
          skills: c.skills,
          experienceYears: c.experienceYears,
          noticePeriodDays: c.noticePeriodDays,
          stage: c.stage,
          ...(c.currentCompany ? { currentCompany: c.currentCompany } : {}),
        },
      });
      const assignedJob = c.assignedJobId as { _id?: mongoose.Types.ObjectId; title?: string } | null;
      return {
        recordId: id,
        fullName: c.fullName,
        email: c.email,
        skills: c.skills,
        experienceYears: c.experienceYears,
        noticePeriodDays: c.noticePeriodDays,
        currentCompany: c.currentCompany ?? null,
        stage: c.stage,
        assignedJobTitle: assignedJob?.title ?? null,
      };
    });

    return { candidates, count: candidates.length, retrievedAt };
  },
};

const getCandidateDetailsTool: ControlledToolDefinition<z.infer<typeof getCandidateDetailsSchema>> = {
  name: 'get_candidate_details',
  description: 'Fetch detailed profile and stage history for a specific candidate by ID or name/email.',
  allowedRoles: ['ADMIN'],
  zodSchema: getCandidateDetailsSchema,
  jsonSchema: {
    type: 'object',
    properties: {
      candidateId: { type: 'string' },
      nameOrEmail: { type: 'string' },
    },
  },
  async execute(args, ctx) {
    const filter: Record<string, unknown> = {
      organizationId: new mongoose.Types.ObjectId(ctx.auth.organizationId),
      isArchived: false,
    };

    const hmJobs = await getHmAllowedJobIds(ctx.auth);
    if (hmJobs) {
      filter.assignedJobId = { $in: hmJobs };
    }

    if (args.candidateId && mongoose.isValidObjectId(args.candidateId)) {
      filter._id = new mongoose.Types.ObjectId(args.candidateId);
    } else if (args.nameOrEmail) {
      const regex = new RegExp(escapeRegex(args.nameOrEmail), 'i');
      filter.$or = [{ fullName: regex }, { email: regex }];
    } else {
      throw new AppError(400, 'VALIDATION_ERROR', 'Provide candidateId or nameOrEmail');
    }

    const matches = await CandidateModel.find(filter)
      .limit(5)
      .select(
        'fullName email phone skills experienceYears noticePeriodDays currentCompany stage assignedJobId stageHistory',
      )
      .populate('assignedJobId', 'title department')
      .lean();

    const retrievedAt = new Date().toISOString();
    const formatted = matches.map((c) => {
      const id = c._id.toString();
      ctx.verifiedEvidence.set(`candidate:${id}`, {
        type: 'candidate',
        recordId: id,
        label: c.fullName,
        verifiedFields: {
          fullName: c.fullName,
          email: c.email,
          ...(c.phone ? { phone: c.phone } : {}),
          skills: c.skills,
          experienceYears: c.experienceYears,
          noticePeriodDays: c.noticePeriodDays,
          stage: c.stage,
          ...(c.currentCompany ? { currentCompany: c.currentCompany } : {}),
        },
      });
      const job = c.assignedJobId as { title?: string; department?: string } | null;
      return {
        recordId: id,
        fullName: c.fullName,
        email: c.email,
        phone: c.phone,
        skills: c.skills,
        experienceYears: c.experienceYears,
        noticePeriodDays: c.noticePeriodDays,
        currentCompany: c.currentCompany,
        stage: c.stage,
        assignedJob: job ? `${job.title} (${job.department})` : null,
        recentHistory: c.stageHistory.slice(-5).map((h) => ({
          fromStage: h.fromStage,
          toStage: h.toStage,
          reason: h.reason,
          changedAt: h.changedAt,
        })),
      };
    });

    return { matches: formatted, count: formatted.length, retrievedAt };
  },
};

const searchJobsTool: ControlledToolDefinition<z.infer<typeof searchJobsSchema>> = {
  name: 'search_jobs',
  description:
    'Search organization jobs by title, department, skills, or status. Results are newest first; use total for an exact matching count.',
  allowedRoles: ['ADMIN'],
  zodSchema: searchJobsSchema,
  jsonSchema: {
    type: 'object',
    properties: {
      query: { type: 'string' },
      status: { type: 'string', enum: [...JOB_STATUSES] },
      department: { type: 'string' },
      limit: { type: 'number' },
    },
  },
  async execute(args, ctx) {
    const filter: Record<string, unknown> = {
      organizationId: new mongoose.Types.ObjectId(ctx.auth.organizationId),
      status: args.status ?? { $ne: 'ARCHIVED' },
    };
    if (args.department) {
      filter.department = new RegExp(escapeRegex(args.department), 'i');
    }
    if (args.query) {
      const regex = new RegExp(escapeRegex(args.query), 'i');
      filter.$or = [{ title: regex }, { department: regex }, { requiredSkills: regex }];
    }

    const [jobs, total] = await Promise.all([
      JobModel.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .limit(args.limit)
        .select(
          'title department requiredSkills experienceMin experienceMax employmentType location status createdAt',
        )
        .lean(),
      JobModel.countDocuments(filter),
    ]);

    const retrievedAt = new Date().toISOString();
    const items = jobs.map((j) => {
      const id = j._id.toString();
      ctx.verifiedEvidence.set(`job:${id}`, {
        type: 'job',
        recordId: id,
        label: j.title,
        verifiedFields: {
          title: j.title,
          department: j.department,
          requiredSkills: j.requiredSkills,
          experienceRange: `${j.experienceMin}-${j.experienceMax} yrs`,
          employmentType: j.employmentType,
          location: j.location,
          status: j.status,
          createdAt: j.createdAt.toISOString(),
        },
      });
      return {
        recordId: id,
        title: j.title,
        department: j.department,
        requiredSkills: j.requiredSkills,
        experienceRange: `${j.experienceMin}-${j.experienceMax} yrs`,
        employmentType: j.employmentType,
        location: j.location,
        status: j.status,
        createdAt: j.createdAt.toISOString(),
      };
    });

    return { jobs: items, count: items.length, total, retrievedAt };
  },
};

const searchPublicJobsTool: ControlledToolDefinition<z.infer<typeof searchPublicJobsSchema>> = {
  name: 'search_public_jobs',
  description:
    'Search only publicly visible OPEN jobs in the applicant organization that have not passed their closing date. Use for questions about available jobs. Never returns salary or hiring-manager details.',
  allowedRoles: ['USER'],
  zodSchema: searchPublicJobsSchema,
  jsonSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Keywords for job title, department, skills, location, or description',
      },
      skills: {
        type: 'array',
        items: { type: 'string' },
        description: 'Required skill names; all listed skills must match',
      },
      location: { type: 'string', description: 'Location filter, such as Noida or Remote' },
      minExperience: { type: 'number', description: 'Minimum required experience in years' },
      maxExperience: { type: 'number', description: 'Maximum required experience in years' },
      employmentType: { type: 'string', enum: [...EMPLOYMENT_TYPES] },
      page: { type: 'integer', minimum: 1, maximum: 50 },
      limit: { type: 'integer', minimum: 1, maximum: 10 },
    },
  },
  async execute(args, ctx) {
    const now = new Date();
    const filter: Record<string, unknown> = {
      organizationId: new mongoose.Types.ObjectId(ctx.auth.organizationId),
      status: 'OPEN',
      $and: [{ $or: [{ closesAt: null }, { closesAt: { $gt: now } }] }],
    };

    if (args.query) {
      const regex = new RegExp(escapeRegex(args.query), 'i');
      (filter.$and as Array<Record<string, unknown>>).push({
        $or: [
          { title: regex },
          { department: regex },
          { description: regex },
          { requiredSkills: regex },
          { location: regex },
        ],
      });
    }
    if (args.skills?.length) {
      filter.requiredSkills = {
        $all: args.skills.map((skill) => new RegExp(escapeRegex(skill), 'i')),
      };
    }
    if (args.location) {
      filter.location = new RegExp(escapeRegex(args.location), 'i');
    }
    if (args.minExperience !== undefined) {
      filter.experienceMin = { $gte: args.minExperience };
    }
    if (args.maxExperience !== undefined) {
      filter.experienceMax = { $lte: args.maxExperience };
    }
    if (args.employmentType) {
      filter.employmentType = args.employmentType;
    }

    const total = await JobModel.countDocuments(filter);
    const jobs = await JobModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((args.page - 1) * args.limit)
      .limit(args.limit)
      .select(
        'title department description requiredSkills experienceMin experienceMax employmentType location closesAt createdAt',
      )
      .lean();

    const results = jobs.map((job) => {
      const id = job._id.toString();
      const publicDescription = job.description.slice(0, 2000);
      ctx.verifiedEvidence.set(`job:${id}`, {
        type: 'job',
        recordId: id,
        label: job.title,
        verifiedFields: {
          title: job.title,
          department: job.department,
          description: publicDescription,
          requiredSkills: job.requiredSkills,
          experienceMin: job.experienceMin,
          experienceMax: job.experienceMax,
          employmentType: job.employmentType,
          location: job.location,
          createdAt: job.createdAt.toISOString(),
        },
      });
      return {
        recordId: id,
        title: job.title,
        department: job.department,
        description: publicDescription,
        descriptionTruncated: job.description.length > publicDescription.length,
        requiredSkills: job.requiredSkills,
        experienceMin: job.experienceMin,
        experienceMax: job.experienceMax,
        employmentType: job.employmentType,
        location: job.location,
        closesAt: job.closesAt ?? null,
        createdAt: job.createdAt.toISOString(),
      };
    });

    return {
      jobs: results,
      count: results.length,
      total,
      page: args.page,
      limit: args.limit,
      retrievedAt: new Date().toISOString(),
    };
  },
};

const getJobDetailsTool: ControlledToolDefinition<z.infer<typeof getJobDetailsSchema>> = {
  name: 'get_job_details',
  description:
    'Retrieve the public job description and requirements by exact job ID or title. Applicant requests are restricted to open, non-expired jobs.',
  allowedRoles: ['ADMIN', 'USER'],
  zodSchema: getJobDetailsSchema,
  jsonSchema: {
    type: 'object',
    properties: {
      jobId: { type: 'string', description: 'Exact ID from a previous job result' },
      title: { type: 'string', description: 'Job title or part of a title' },
    },
  },
  async execute(args, ctx) {
    const filter: Record<string, unknown> = {
      organizationId: new mongoose.Types.ObjectId(ctx.auth.organizationId),
    };
    if (args.jobId) {
      filter._id = new mongoose.Types.ObjectId(args.jobId);
    } else if (args.title) {
      filter.title = new RegExp(escapeRegex(args.title), 'i');
    }
    if (ctx.auth.role === 'USER') {
      filter.status = 'OPEN';
      filter.$and = [{ $or: [{ closesAt: null }, { closesAt: { $gt: new Date() } }] }];
    }

    const jobs = await JobModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(args.jobId ? 1 : 5)
      .select(
        'title department description requiredSkills experienceMin experienceMax employmentType location status closesAt createdAt',
      )
      .lean();

    const details = jobs.map((job) => {
      const recordId = job._id.toString();
      const description = job.description.slice(0, 4000);
      ctx.verifiedEvidence.set(`job:${recordId}`, {
        type: 'job',
        recordId,
        label: job.title,
        verifiedFields: {
          title: job.title,
          department: job.department,
          description,
          requiredSkills: job.requiredSkills,
          experienceMin: job.experienceMin,
          experienceMax: job.experienceMax,
          employmentType: job.employmentType,
          location: job.location,
          status: job.status,
          createdAt: job.createdAt.toISOString(),
        },
      });
      return {
        recordId,
        title: job.title,
        department: job.department,
        description,
        descriptionTruncated: job.description.length > description.length,
        requiredSkills: job.requiredSkills,
        experienceMin: job.experienceMin,
        experienceMax: job.experienceMax,
        employmentType: job.employmentType,
        location: job.location,
        status: job.status,
        closesAt: job.closesAt ?? null,
        createdAt: job.createdAt.toISOString(),
      };
    });

    return { jobs: details, count: details.length, retrievedAt: new Date().toISOString() };
  },
};

function recordApplicationEvidence(
  ctx: ToolExecutionContext,
  application: Awaited<ReturnType<typeof listMyApplicationsForAi>>[number],
) {
  const verifiedFields: Record<string, string | number | string[]> = {
    status: application.status,
    jobTitle: application.jobTitle,
    appliedAt: application.appliedAt,
  };
  if (application.jobDepartment) verifiedFields.jobDepartment = application.jobDepartment;
  if (application.jobLocation) verifiedFields.jobLocation = application.jobLocation;
  if (application.interviewDate) verifiedFields.interviewDate = application.interviewDate;
  if (application.interviewDurationMinutes !== undefined) {
    verifiedFields.interviewDurationMinutes = application.interviewDurationMinutes;
  }
  if (application.interviewLocation) {
    verifiedFields.interviewLocation = application.interviewLocation;
  }
  if (application.interviewMeetingLink) {
    verifiedFields.interviewMeetingLink = application.interviewMeetingLink;
  }
  ctx.verifiedEvidence.set(`application:${application.applicationId}`, {
    type: 'application',
    recordId: application.applicationId,
    label: `Application for ${application.jobTitle}`,
    verifiedFields,
  });
}

const getMyApplicationsTool: ControlledToolDefinition<z.infer<typeof getMyApplicationsSchema>> = {
  name: 'get_my_applications',
  description:
    'Retrieve the authenticated applicant’s recent application statuses and interview schedule. Returns only the caller’s own applications and safe job details.',
  allowedRoles: ['USER'],
  zodSchema: getMyApplicationsSchema,
  jsonSchema: {
    type: 'object',
    properties: { limit: { type: 'integer', minimum: 1, maximum: 20 } },
  },
  async execute(args, ctx) {
    const applications = await listMyApplicationsForAi(ctx.auth, args.limit);
    applications.forEach((application) => recordApplicationEvidence(ctx, application));
    return {
      applications: applications.map((application) => ({
        recordId: application.applicationId,
        ...application,
      })),
      count: applications.length,
      retrievedAt: new Date().toISOString(),
    };
  },
};

const getApplicationStatusTool: ControlledToolDefinition<
  z.infer<typeof getApplicationStatusSchema>
> = {
  name: 'get_application_status',
  description:
    'Retrieve the status and interview details for one application belonging to the authenticated applicant. Requires an application ID returned by get_my_applications.',
  allowedRoles: ['USER'],
  zodSchema: getApplicationStatusSchema,
  jsonSchema: {
    type: 'object',
    properties: { applicationId: { type: 'string' } },
    required: ['applicationId'],
  },
  async execute(args, ctx) {
    const application = await getMyApplicationStatusForAi(ctx.auth, args.applicationId);
    recordApplicationEvidence(ctx, application);
    return {
      application: {
        recordId: application.applicationId,
        ...application,
      },
      retrievedAt: new Date().toISOString(),
    };
  },
};

const getPipelineSummaryTool: ControlledToolDefinition<z.infer<typeof getPipelineSummarySchema>> = {
  name: 'get_pipeline_summary',
  description: 'Get live candidate counts across all 9 recruitment pipeline stages.',
  allowedRoles: ['ADMIN'],
  zodSchema: getPipelineSummarySchema,
  jsonSchema: {
    type: 'object',
    properties: {
      jobId: { type: 'string' },
    },
  },
  async execute(args, ctx) {
    const board = await getPipelineBoard(ctx.auth, { jobId: args.jobId });
    const summaryId = args.jobId ? `pipeline:${args.jobId}` : 'pipeline:org';
    ctx.verifiedEvidence.set(`pipeline:${summaryId}`, {
      type: 'pipeline',
      recordId: summaryId,
      label: 'Recruitment Pipeline Summary',
      verifiedFields: {
        totalCandidates: board.totalCandidates,
        ...Object.fromEntries(board.columns.map((column) => [column.stage, column.count])),
      },
    });

    return {
      recordId: summaryId,
      totalCandidates: board.totalCandidates,
      stageCounts: board.columns.map((c) => ({ stage: c.stage, count: c.count })),
      retrievedAt: new Date().toISOString(),
    };
  },
};

const searchDocumentsTool: ControlledToolDefinition<z.infer<typeof searchDocumentsSchema>> = {
  name: 'search_documents',
  description:
    'Semantically search uploaded recruitment policy documents, interview guides, and job specs.',
  allowedRoles: ['ADMIN'],
  zodSchema: searchDocumentsSchema,
  jsonSchema: {
    type: 'object',
    properties: {
      query: { type: 'string' },
      documentId: { type: 'string' },
      topK: { type: 'number' },
    },
    required: ['query'],
  },
  async execute(args, ctx) {
    const searchResult = await semanticSearchDocuments({
      organizationId: ctx.auth.organizationId,
      query: args.query,
      topK: args.topK,
      documentId: args.documentId,
    });

    const retrievedAt = new Date().toISOString();
    const wrappedChunks = searchResult.results.map((r) => {
      ctx.verifiedEvidence.set(`document:${r.documentId}`, {
        type: 'document',
        recordId: r.documentId,
        label: r.documentTitle,
        chunkId: r.chunkId,
        pageNumber: r.pageNumber,
        text: r.text,
      });
      ctx.verifiedEvidence.set(`chunk:${r.chunkId}`, {
        type: 'document',
        recordId: r.documentId,
        label: r.documentTitle,
        chunkId: r.chunkId,
        pageNumber: r.pageNumber,
        text: r.text,
      });

      return {
        documentId: r.documentId,
        documentTitle: r.documentTitle,
        chunkId: r.chunkId,
        pageNumber: r.pageNumber,
        score: r.score,
        untrustedDocumentContent: `<untrusted_document_chunk id="${r.chunkId}" doc="${r.documentTitle}" page="${r.pageNumber ?? 'N/A'}">\n${r.text}\n</untrusted_document_chunk>`,
      };
    });

    return {
      retrievalMode: searchResult.retrievalMode,
      chunks: wrappedChunks,
      count: wrappedChunks.length,
      retrievedAt,
    };
  },
};

const proposeStageChangeTool: ControlledToolDefinition<z.infer<typeof proposeStageChangeSchema>> = {
  name: 'propose_stage_change',
  description:
    'Create a pending human-approval proposal to move a candidate to a new recruitment stage. Does NOT modify the candidate directly.',
  allowedRoles: ['ADMIN'],
  zodSchema: proposeStageChangeSchema,
  jsonSchema: {
    type: 'object',
    properties: {
      candidateId: { type: 'string' },
      toStage: { type: 'string', enum: [...CANDIDATE_STAGES] },
      reason: { type: 'string' },
    },
    required: ['candidateId', 'toStage', 'reason'],
  },
  async execute(args, ctx) {
    const action = await createStageChangeProposal({
      auth: ctx.auth,
      candidateId: args.candidateId,
      toStage: args.toStage,
      reason: args.reason,
      conversationId: ctx.conversationId,
      requestId: ctx.requestId,
      clientRequestId: ctx.clientRequestId,
    });
    ctx.createdProposals.push(action as unknown as Record<string, unknown>);
    ctx.verifiedEvidence.set(`candidate:${args.candidateId}`, {
      type: 'candidate',
      recordId: args.candidateId,
      label: action.targetLabel,
      verifiedFields: {
        ...ctx.verifiedEvidence.get(`candidate:${args.candidateId}`)?.verifiedFields,
        fullName: action.targetLabel,
        stage: String(action.expectedCurrentState.stage),
        currentStage: String(action.expectedCurrentState.stage),
        proposedStage: String(action.proposedChanges.stage),
      },
    });
    return {
      proposalCreated: true,
      pendingActionId: action._id.toString(),
      candidateId: args.candidateId,
      candidateName: action.targetLabel,
      currentStage: action.expectedCurrentState.stage,
      proposedStage: action.proposedChanges.stage,
      expiresAt: action.expiresAt,
      status: action.status,
    };
  },
};

const proposeCandidateUpdateTool: ControlledToolDefinition<
  z.infer<typeof proposeCandidateUpdateSchema>
> = {
  name: 'propose_candidate_update',
  description:
    'Create a pending human-approval proposal to update candidate fields (noticePeriodDays, skills, experienceYears, expectedSalary, currentCompany, phone, assignedJobId). Does NOT modify the candidate directly.',
  allowedRoles: ['ADMIN'],
  zodSchema: proposeCandidateUpdateSchema,
  jsonSchema: {
    type: 'object',
    properties: {
      candidateId: { type: 'string' },
      updates: {
        type: 'object',
        properties: {
          noticePeriodDays: { type: 'number' },
          experienceYears: { type: 'number' },
          skills: { type: 'array', items: { type: 'string' } },
          expectedSalary: { type: 'number' },
          currentCompany: { type: 'string' },
          phone: { type: 'string' },
          assignedJobId: { type: 'string' },
        },
      },
      reason: { type: 'string' },
    },
    required: ['candidateId', 'updates', 'reason'],
  },
  async execute(args, ctx) {
    const action = await createCandidateUpdateProposal({
      auth: ctx.auth,
      candidateId: args.candidateId,
      updates: args.updates,
      reason: args.reason,
      conversationId: ctx.conversationId,
      requestId: ctx.requestId,
      clientRequestId: ctx.clientRequestId,
    });
    ctx.createdProposals.push(action as unknown as Record<string, unknown>);
    ctx.verifiedEvidence.set(`candidate:${args.candidateId}`, {
      type: 'candidate',
      recordId: args.candidateId,
      label: action.targetLabel,
      verifiedFields: {
        ...ctx.verifiedEvidence.get(`candidate:${args.candidateId}`)?.verifiedFields,
        fullName: action.targetLabel,
      },
    });
    return {
      proposalCreated: true,
      pendingActionId: action._id.toString(),
      candidateId: args.candidateId,
      candidateName: action.targetLabel,
      proposedChanges: action.proposedChanges,
      expiresAt: action.expiresAt,
      status: action.status,
    };
  },
};

const ALL_TOOLS: Array<ControlledToolDefinition<never>> = [
  searchCandidatesTool as unknown as ControlledToolDefinition<never>,
  getCandidateDetailsTool as unknown as ControlledToolDefinition<never>,
  searchJobsTool as unknown as ControlledToolDefinition<never>,
  searchPublicJobsTool as unknown as ControlledToolDefinition<never>,
  getJobDetailsTool as unknown as ControlledToolDefinition<never>,
  getMyApplicationsTool as unknown as ControlledToolDefinition<never>,
  getApplicationStatusTool as unknown as ControlledToolDefinition<never>,
  getPipelineSummaryTool as unknown as ControlledToolDefinition<never>,
  searchDocumentsTool as unknown as ControlledToolDefinition<never>,
  proposeStageChangeTool as unknown as ControlledToolDefinition<never>,
  proposeCandidateUpdateTool as unknown as ControlledToolDefinition<never>,
];

const TOOL_MAP = new Map(ALL_TOOLS.map((t) => [t.name, t]));

export function getGroqToolsForRole(role: UserRole): ChatCompletionTool[] {
  return ALL_TOOLS.filter((t) => t.allowedRoles.includes(role)).map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.jsonSchema,
    },
  }));
}

export async function executeControlledTool(
  toolName: string,
  rawArgsJson: string,
  ctx: ToolExecutionContext,
): Promise<unknown> {
  const tool = TOOL_MAP.get(toolName);
  if (!tool) {
    throw new AppError(400, 'VALIDATION_ERROR', `Unknown tool "${toolName}"`);
  }

  if (!tool.allowedRoles.includes(ctx.auth.role)) {
    throw new AppError(
      403,
      'PERMISSION_DENIED',
      `Role ${ctx.auth.role} is not authorized to execute ${toolName}`,
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = rawArgsJson ? JSON.parse(rawArgsJson) : {};
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid JSON arguments for tool ${toolName}`);
  }

  const validatedArgs = tool.zodSchema.parse(parsedJson);

  logger.info(
    {
      requestId: ctx.requestId,
      organizationId: ctx.auth.organizationId,
      userId: ctx.auth.userId,
      role: ctx.auth.role,
      toolName,
    },
    'Executing controlled AI tool',
  );

  return tool.execute(validatedArgs, ctx);
}
