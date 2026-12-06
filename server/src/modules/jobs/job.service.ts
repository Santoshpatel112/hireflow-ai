import mongoose from 'mongoose';
import { AuthContext } from '../../types/auth.types';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit-logs/auditLog.service';
import { UserModel } from '../users/user.model';
import { JobModel } from './job.model';
import { CreateJobInput, ListJobsQuery, UpdateJobInput } from './job.validation';

function normalizeSkills(skills: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of skills) {
    const cleaned = raw.trim();
    const key = cleaned.toLowerCase();
    if (cleaned && !seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}

async function validateHiringManager(
  organizationId: string,
  hiringManagerId?: string | null,
): Promise<mongoose.Types.ObjectId | null> {
  if (!hiringManagerId) return null;
  if (!mongoose.isValidObjectId(hiringManagerId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid hiring manager identifier');
  }
  const user = await UserModel.findOne({
    _id: new mongoose.Types.ObjectId(hiringManagerId),
    organizationId: new mongoose.Types.ObjectId(organizationId),
    status: 'ACTIVE',
  }).lean();
  if (!user) {
    throw new AppError(404, 'NOT_FOUND', 'Hiring manager not found in your organization');
  }
  return user._id;
}

export async function createJob(auth: AuthContext, input: CreateJobInput, requestId?: string) {
  const hmObjectId = await validateHiringManager(auth.organizationId, input.hiringManagerId);

  const job = await JobModel.create({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    title: input.title,
    department: input.department,
    description: input.description,
    requiredSkills: normalizeSkills(input.requiredSkills),
    experienceMin: input.experienceMin,
    experienceMax: input.experienceMax,
    employmentType: input.employmentType,
    location: input.location,
    salaryRange: input.salaryRange,
    hiringManagerId: hmObjectId,
    status: input.status,
    closesAt: input.closesAt ? new Date(input.closesAt) : null,
    createdBy: new mongoose.Types.ObjectId(auth.userId),
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'JOB_CREATED',
    entityType: 'Job',
    entityId: job._id.toString(),
    newState: { title: job.title, department: job.department, status: job.status },
    requestId,
  });

  return job.toObject();
}

export async function listJobs(auth: AuthContext, query: ListJobsQuery) {
  const filter: Record<string, unknown> = {
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  };

  if (auth.role === 'USER') {
    // Applicants may only discover published, open, non-expired jobs.
    filter.status = 'OPEN';
    const now = new Date();
    filter.$and = [
      { $or: [{ closesAt: null }, { closesAt: { $exists: false } }, { closesAt: { $gt: now } }] },
    ];
  } else {
    // Administrators have full visibility of every job in the organization.
    if (query.status) {
      filter.status = query.status;
    } else {
      filter.status = { $ne: 'ARCHIVED' };
    }
    if (query.hiringManagerId && mongoose.isValidObjectId(query.hiringManagerId)) {
      filter.hiringManagerId = new mongoose.Types.ObjectId(query.hiringManagerId);
    }
  }

  if (query.department) {
    filter.department = new RegExp(`^${query.department.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
  }
  if (query.employmentType) {
    filter.employmentType = query.employmentType;
  }
  if (query.q) {
    const escaped = query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ title: regex }, { department: regex }, { location: regex }, { requiredSkills: regex }];
  }

  const sortDirection = query.sortOrder === 'asc' ? 1 : -1;
  const sort: Record<string, 1 | -1> = { [query.sortBy]: sortDirection };
  const skip = (query.page - 1) * query.limit;

  const [items, total] = await Promise.all([
    JobModel.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(query.limit)
      .populate('hiringManagerId', 'fullName email')
      .populate('createdBy', 'fullName email')
      .lean(),
    JobModel.countDocuments(filter),
  ]);

  const jobIds = items.map((j) => j._id);
  const CandidateModel = mongoose.models.Candidate;
  const candidateCountsMap = new Map<string, number>();

  if (CandidateModel && jobIds.length > 0) {
    const counts = await CandidateModel.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      {
        $match: {
          organizationId: new mongoose.Types.ObjectId(auth.organizationId),
          assignedJobId: { $in: jobIds },
          isArchived: false,
        },
      },
      { $group: { _id: '$assignedJobId', count: { $sum: 1 } } },
    ]);
    for (const row of counts) {
      candidateCountsMap.set(row._id.toString(), row.count);
    }
  }

  const enriched = items.map((j) => ({
    ...j,
    candidateCount: candidateCountsMap.get(j._id.toString()) ?? 0,
  }));

  return {
    items: enriched,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getJobDetails(auth: AuthContext, jobId: string) {
  if (!mongoose.isValidObjectId(jobId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid job ID');
  }

  const filter: Record<string, unknown> = {
    _id: new mongoose.Types.ObjectId(jobId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  };

  if (auth.role === 'USER') {
    // Applicants may only open published, open, non-expired jobs.
    filter.status = 'OPEN';
    const now = new Date();
    filter.$and = [
      { $or: [{ closesAt: null }, { closesAt: { $exists: false } }, { closesAt: { $gt: now } }] },
    ];
  }

  const job = await JobModel.findOne(filter)
    .populate('hiringManagerId', 'fullName email role')
    .populate('createdBy', 'fullName email')
    .lean();

  if (!job) {
    throw new AppError(404, 'NOT_FOUND', 'Job not found');
  }

  const CandidateModel = mongoose.models.Candidate;
  let stageBreakdown: Array<{ stage: string; count: number }> = [];
  let totalCandidates = 0;

  if (CandidateModel) {
    const agg = await CandidateModel.aggregate<{ _id: string; count: number }>([
      {
        $match: {
          organizationId: new mongoose.Types.ObjectId(auth.organizationId),
          assignedJobId: job._id,
          isArchived: false,
        },
      },
      { $group: { _id: '$stage', count: { $sum: 1 } } },
    ]);
    stageBreakdown = agg.map((a) => ({ stage: a._id, count: a.count }));
    totalCandidates = agg.reduce((acc, a) => acc + a.count, 0);
  }

  return {
    ...job,
    analytics: {
      totalCandidates,
      stageBreakdown,
    },
  };
}

export async function updateJob(
  auth: AuthContext,
  jobId: string,
  input: UpdateJobInput,
  requestId?: string,
) {
  if (!mongoose.isValidObjectId(jobId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid job ID');
  }

  const job = await JobModel.findOne({
    _id: new mongoose.Types.ObjectId(jobId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  });

  if (!job) {
    throw new AppError(404, 'NOT_FOUND', 'Job not found');
  }

  const nextMinExp = input.experienceMin ?? job.experienceMin;
  const nextMaxExp = input.experienceMax ?? job.experienceMax;
  if (nextMaxExp < nextMinExp) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Maximum experience must be greater than or equal to minimum experience',
    );
  }

  if (input.salaryRange) {
    const nextMinSal = input.salaryRange.min;
    const nextMaxSal = input.salaryRange.max;
    if (nextMaxSal > 0 && nextMaxSal < nextMinSal) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Maximum salary must be greater than or equal to minimum salary',
      );
    }
  }

  const previousState = {
    title: job.title,
    department: job.department,
    status: job.status,
    location: job.location,
  };

  if (input.title !== undefined) job.title = input.title;
  if (input.department !== undefined) job.department = input.department;
  if (input.description !== undefined) job.description = input.description;
  if (input.requiredSkills !== undefined) job.requiredSkills = normalizeSkills(input.requiredSkills);
  if (input.experienceMin !== undefined) job.experienceMin = input.experienceMin;
  if (input.experienceMax !== undefined) job.experienceMax = input.experienceMax;
  if (input.employmentType !== undefined) job.employmentType = input.employmentType;
  if (input.location !== undefined) job.location = input.location;
  if (input.salaryRange !== undefined) job.salaryRange = input.salaryRange;
  if (input.status !== undefined) job.status = input.status;
  if (input.closesAt !== undefined) {
    job.closesAt = input.closesAt ? new Date(input.closesAt) : null;
  }
  if (input.hiringManagerId !== undefined) {
    job.hiringManagerId = await validateHiringManager(auth.organizationId, input.hiringManagerId);
  }

  await job.save();

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'JOB_UPDATED',
    entityType: 'Job',
    entityId: job._id.toString(),
    previousState,
    newState: {
      title: job.title,
      department: job.department,
      status: job.status,
      location: job.location,
    },
    requestId,
  });

  return job.toObject();
}

export async function archiveJob(auth: AuthContext, jobId: string, requestId?: string) {
  return updateJob(auth, jobId, { status: 'ARCHIVED' }, requestId);
}
