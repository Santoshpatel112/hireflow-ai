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
  CANDIDATE_STAGES,
  CandidateModel,
} from '../candidates/candidate.model';
import { semanticSearchDocuments } from '../documents/vectorSearch.service';
import { JOB_STATUSES, JobModel } from '../jobs/job.model';
import { getPipelineBoard } from '../pipeline/pipeline.service';

export interface VerifiedEvidenceItem {
  type: 'candidate' | 'job' | 'document' | 'pipeline';
  recordId: string;
  label: string;
  chunkId?: string;
  pageNumber?: number | null;
}

export interface ToolExecutionContext {
  auth: AuthContext;
  conversationId: string;
  requestId?: string;
  verifiedEvidence: Map<string, VerifiedEvidenceItem>;
  createdProposals: Array<Record<string, unknown>>;
}

interface ControlledToolDefinition<TArgs> {
  name: string;
  description: string;
  allowedRoles: readonly UserRole[];
  jsonSchema: Record<string, unknown>;
  zodSchema: z.ZodType<TArgs, z.ZodTypeDef, unknown>;
  execute: (args: TArgs, ctx: ToolExecutionContext) => Promise<unknown>;
}

const searchCandidatesSchema = z.object({
  query: z.string().trim().max(120).optional(),
  skills: z.array(z.string().trim().max(60)).max(10).optional(),
  minExperience: z.number().min(0).max(60).optional(),
  maxNoticePeriodDays: z.number().int().min(0).max(365).optional(),
  stage: z.enum(CANDIDATE_STAGES).optional(),
  jobId: z.string().trim().optional(),
  limit: z.number().int().min(1).max(20).default(10),
});

const getCandidateDetailsSchema = z.object({
  candidateId: z.string().trim().optional(),
  nameOrEmail: z.string().trim().max(140).optional(),
});

const searchJobsSchema = z.object({
  query: z.string().trim().max(120).optional(),
  status: z.enum(JOB_STATUSES).optional(),
  department: z.string().trim().max(80).optional(),
  limit: z.number().int().min(1).max(20).default(10),
});

const getPipelineSummarySchema = z.object({
  jobId: z.string().trim().optional(),
});

const searchDocumentsSchema = z.object({
  query: z.string().trim().min(2).max(400),
  documentId: z.string().trim().optional(),
  topK: z.number().int().min(1).max(8).default(5),
});

const proposeStageChangeSchema = z.object({
  candidateId: z.string().trim().min(1),
  toStage: z.enum(CANDIDATE_STAGES),
  reason: z.string().trim().min(3).max(400),
});

const proposeCandidateUpdateSchema = z.object({
  candidateId: z.string().trim().min(1),
  updates: z.object({
    noticePeriodDays: z.number().int().min(0).max(365).optional(),
    experienceYears: z.number().min(0).max(60).optional(),
    skills: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
    expectedSalary: z.number().min(0).optional(),
    currentCompany: z.string().trim().max(140).optional(),
    phone: z.string().trim().max(40).optional(),
    assignedJobId: z.string().trim().optional(),
  }),
  reason: z.string().trim().min(3).max(400),
});

async function getHmAllowedJobIds(auth: AuthContext): Promise<mongoose.Types.ObjectId[] | null> {
  if (auth.role !== 'HIRING_MANAGER') return null;
  const jobs = await JobModel.find({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    hiringManagerId: new mongoose.Types.ObjectId(auth.userId),
  })
    .select('_id')
    .lean();
  return jobs.map((j) => j._id);
}

const searchCandidatesTool: ControlledToolDefinition<z.infer<typeof searchCandidatesSchema>> = {
  name: 'search_candidates',
  description:
    'Search active candidates in the organization by skills, experience, notice period, stage, job, or keyword.',
  allowedRoles: ['ADMIN', 'RECRUITER', 'HIRING_MANAGER', 'VIEWER'],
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
        $all: args.skills.map(
          (s) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
        ),
      };
    }
    if (args.query) {
      const regex = new RegExp(args.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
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
  allowedRoles: ['ADMIN', 'RECRUITER', 'HIRING_MANAGER', 'VIEWER'],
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
      const regex = new RegExp(args.nameOrEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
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
  description: 'Search jobs in the organization by title, department, skills, or status.',
  allowedRoles: ['ADMIN', 'RECRUITER', 'HIRING_MANAGER', 'VIEWER'],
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
    if (ctx.auth.role === 'HIRING_MANAGER') {
      filter.hiringManagerId = new mongoose.Types.ObjectId(ctx.auth.userId);
    }
    if (args.department) {
      filter.department = new RegExp(args.department.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    }
    if (args.query) {
      const regex = new RegExp(args.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: regex }, { department: regex }, { requiredSkills: regex }];
    }

    const jobs = await JobModel.find(filter)
      .sort({ createdAt: -1 })
      .limit(args.limit)
      .select('title department requiredSkills experienceMin experienceMax employmentType location status')
      .lean();

    const retrievedAt = new Date().toISOString();
    const items = jobs.map((j) => {
      const id = j._id.toString();
      ctx.verifiedEvidence.set(`job:${id}`, {
        type: 'job',
        recordId: id,
        label: j.title,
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
      };
    });

    return { jobs: items, count: items.length, retrievedAt };
  },
};

const getPipelineSummaryTool: ControlledToolDefinition<z.infer<typeof getPipelineSummarySchema>> = {
  name: 'get_pipeline_summary',
  description: 'Get live candidate counts across all 9 recruitment pipeline stages.',
  allowedRoles: ['ADMIN', 'RECRUITER', 'HIRING_MANAGER', 'VIEWER'],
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
  allowedRoles: ['ADMIN', 'RECRUITER', 'HIRING_MANAGER', 'VIEWER'],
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
      });
      ctx.verifiedEvidence.set(`chunk:${r.chunkId}`, {
        type: 'document',
        recordId: r.documentId,
        label: r.documentTitle,
        chunkId: r.chunkId,
        pageNumber: r.pageNumber,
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
  allowedRoles: ['ADMIN', 'RECRUITER', 'HIRING_MANAGER'],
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
    });
    ctx.createdProposals.push(action as unknown as Record<string, unknown>);
    ctx.verifiedEvidence.set(`candidate:${args.candidateId}`, {
      type: 'candidate',
      recordId: args.candidateId,
      label: action.targetLabel,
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
  allowedRoles: ['ADMIN', 'RECRUITER'],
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
    });
    ctx.createdProposals.push(action as unknown as Record<string, unknown>);
    ctx.verifiedEvidence.set(`candidate:${args.candidateId}`, {
      type: 'candidate',
      recordId: args.candidateId,
      label: action.targetLabel,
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
