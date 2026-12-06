import crypto from 'crypto';
import mongoose from 'mongoose';
import path from 'path';
import { storageAdapter } from '../../services/storage/storage.adapter';
import { AuthContext } from '../../types/auth.types';
import { AppError } from '../../utils/errors';
import { validateMagicBytes } from '../../utils/fileValidation';
import { recordAuditLog } from '../audit-logs/auditLog.service';
import { JobModel } from '../jobs/job.model';
import { CandidateModel } from './candidate.model';
import {
  CreateCandidateInput,
  ListCandidatesQuery,
  UpdateCandidateInput,
} from './candidate.validation';

function normalizeSkillList(skills: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const s of skills) {
    const trimmed = s.trim();
    const key = trimmed.toLowerCase();
    if (trimmed && !seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }
  return result;
}

async function getAssignedJobIdsForHm(organizationId: string, userId: string): Promise<mongoose.Types.ObjectId[]> {
  const jobs = await JobModel.find({
    organizationId: new mongoose.Types.ObjectId(organizationId),
    hiringManagerId: new mongoose.Types.ObjectId(userId),
  })
    .select('_id')
    .lean();
  return jobs.map((j) => j._id);
}

async function validateAssignedJob(
  organizationId: string,
  jobId?: string | null,
): Promise<mongoose.Types.ObjectId | null> {
  if (!jobId) return null;
  if (!mongoose.isValidObjectId(jobId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid job ID');
  }
  const job = await JobModel.findOne({
    _id: new mongoose.Types.ObjectId(jobId),
    organizationId: new mongoose.Types.ObjectId(organizationId),
  }).lean();
  if (!job) {
    throw new AppError(404, 'NOT_FOUND', 'Assigned job not found in your organization');
  }
  return job._id;
}

export async function createCandidate(
  auth: AuthContext,
  input: CreateCandidateInput,
  requestId?: string,
) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const duplicate = await CandidateModel.findOne({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    email: normalizedEmail,
    isArchived: false,
  }).lean();

  if (duplicate) {
    throw new AppError(
      409,
      'DUPLICATE_RECORD',
      `An active candidate with email ${normalizedEmail} already exists`,
    );
  }

  const assignedJobObjectId = await validateAssignedJob(auth.organizationId, input.assignedJobId);

  const candidate = await CandidateModel.create({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    fullName: input.fullName,
    email: normalizedEmail,
    phone: input.phone,
    skills: normalizeSkillList(input.skills),
    experienceYears: input.experienceYears,
    currentCompany: input.currentCompany,
    currentSalary: input.currentSalary,
    expectedSalary: input.expectedSalary,
    noticePeriodDays: input.noticePeriodDays,
    availabilityDate: input.availabilityDate ? new Date(input.availabilityDate) : undefined,
    assignedJobId: assignedJobObjectId,
    stage: input.stage,
    stageHistory: [
      {
        fromStage: null,
        toStage: input.stage,
        changedBy: new mongoose.Types.ObjectId(auth.userId),
        reason: 'Candidate created',
        changedAt: new Date(),
      },
    ],
    source: input.source,
    recruiterNotes: input.initialNote
      ? [
          {
            note: input.initialNote,
            authorId: new mongoose.Types.ObjectId(auth.userId),
            createdAt: new Date(),
          },
        ]
      : [],
    createdBy: new mongoose.Types.ObjectId(auth.userId),
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'CANDIDATE_CREATED',
    entityType: 'Candidate',
    entityId: candidate._id.toString(),
    newState: {
      fullName: candidate.fullName,
      email: candidate.email,
      stage: candidate.stage,
      assignedJobId: candidate.assignedJobId?.toString() ?? null,
    },
    requestId,
  });

  return candidate.toObject();
}

export async function listCandidates(auth: AuthContext, query: ListCandidatesQuery) {
  const filter: Record<string, unknown> = {
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    isArchived: query.archived ?? false,
  };

  if (auth.role === 'HIRING_MANAGER') {
    const hmJobIds = await getAssignedJobIdsForHm(auth.organizationId, auth.userId);
    filter.assignedJobId = { $in: hmJobIds };
  }

  if (query.jobId && mongoose.isValidObjectId(query.jobId)) {
    const requestedJobId = new mongoose.Types.ObjectId(query.jobId);
    if (auth.role === 'HIRING_MANAGER') {
      const hmJobIds = (filter.assignedJobId as { $in: mongoose.Types.ObjectId[] }).$in;
      const allowed = hmJobIds.some((id) => id.equals(requestedJobId));
      if (!allowed) {
        return {
          items: [],
          meta: { page: query.page, limit: query.limit, total: 0, totalPages: 1 },
        };
      }
    }
    filter.assignedJobId = requestedJobId;
  }

  if (query.stage) {
    filter.stage = query.stage;
  }

  if (query.skills) {
    const tokens = query.skills
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (tokens.length > 0) {
      filter.skills = {
        $all: tokens.map((t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')),
      };
    }
  }

  if (query.minExp !== undefined || query.maxExp !== undefined) {
    const expFilter: Record<string, number> = {};
    if (query.minExp !== undefined) expFilter.$gte = query.minExp;
    if (query.maxExp !== undefined) expFilter.$lte = query.maxExp;
    filter.experienceYears = expFilter;
  }

  if (query.maxNoticeDays !== undefined) {
    filter.noticePeriodDays = { $lte: query.maxNoticeDays };
  }

  if (query.q) {
    const escaped = query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [
      { fullName: regex },
      { email: regex },
      { currentCompany: regex },
      { skills: regex },
    ];
  }

  const sortDir = query.sortOrder === 'asc' ? 1 : -1;
  const skip = (query.page - 1) * query.limit;

  const [items, total] = await Promise.all([
    CandidateModel.find(filter)
      .sort({ [query.sortBy]: sortDir })
      .skip(skip)
      .limit(query.limit)
      .populate('assignedJobId', 'title department')
      .lean(),
    CandidateModel.countDocuments(filter),
  ]);

  return {
    items,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getCandidateDetails(auth: AuthContext, candidateId: string) {
  if (!mongoose.isValidObjectId(candidateId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid candidate ID');
  }

  const candidate = await CandidateModel.findOne({
    _id: new mongoose.Types.ObjectId(candidateId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  })
    .populate('assignedJobId', 'title department location hiringManagerId')
    .populate('stageHistory.changedBy', 'fullName email role')
    .populate('recruiterNotes.authorId', 'fullName email role')
    .lean();

  if (!candidate) {
    throw new AppError(404, 'NOT_FOUND', 'Candidate not found');
  }

  if (auth.role === 'HIRING_MANAGER') {
    const job = candidate.assignedJobId as { hiringManagerId?: mongoose.Types.ObjectId } | null;
    if (!job?.hiringManagerId || job.hiringManagerId.toString() !== auth.userId) {
      throw new AppError(403, 'PERMISSION_DENIED', 'Candidate is not assigned to your jobs');
    }
  }

  return candidate;
}

export async function updateCandidate(
  auth: AuthContext,
  candidateId: string,
  input: UpdateCandidateInput,
  requestId?: string,
) {
  if (!mongoose.isValidObjectId(candidateId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid candidate ID');
  }

  const candidate = await CandidateModel.findOne({
    _id: new mongoose.Types.ObjectId(candidateId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  });

  if (!candidate) {
    throw new AppError(404, 'NOT_FOUND', 'Candidate not found');
  }

  if (input.email && input.email !== candidate.email) {
    const dup = await CandidateModel.findOne({
      _id: { $ne: candidate._id },
      organizationId: new mongoose.Types.ObjectId(auth.organizationId),
      email: input.email.toLowerCase(),
      isArchived: false,
    }).lean();
    if (dup) {
      throw new AppError(409, 'DUPLICATE_RECORD', 'Another active candidate uses this email');
    }
  }

  const previousState = {
    fullName: candidate.fullName,
    email: candidate.email,
    phone: candidate.phone,
    skills: candidate.skills,
    experienceYears: candidate.experienceYears,
    noticePeriodDays: candidate.noticePeriodDays,
    assignedJobId: candidate.assignedJobId?.toString() ?? null,
  };

  if (input.fullName !== undefined) candidate.fullName = input.fullName;
  if (input.email !== undefined) candidate.email = input.email.toLowerCase();
  if (input.phone !== undefined) candidate.phone = input.phone;
  if (input.skills !== undefined) candidate.skills = normalizeSkillList(input.skills);
  if (input.experienceYears !== undefined) candidate.experienceYears = input.experienceYears;
  if (input.currentCompany !== undefined) candidate.currentCompany = input.currentCompany;
  if (input.currentSalary !== undefined) candidate.currentSalary = input.currentSalary;
  if (input.expectedSalary !== undefined) candidate.expectedSalary = input.expectedSalary;
  if (input.noticePeriodDays !== undefined) candidate.noticePeriodDays = input.noticePeriodDays;
  if (input.availabilityDate !== undefined) {
    candidate.availabilityDate = input.availabilityDate
      ? new Date(input.availabilityDate)
      : undefined;
  }
  if (input.source !== undefined) candidate.source = input.source;
  if (input.assignedJobId !== undefined) {
    candidate.assignedJobId = await validateAssignedJob(auth.organizationId, input.assignedJobId);
  }

  await candidate.save();

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'CANDIDATE_UPDATED',
    entityType: 'Candidate',
    entityId: candidate._id.toString(),
    previousState,
    newState: {
      fullName: candidate.fullName,
      email: candidate.email,
      phone: candidate.phone,
      skills: candidate.skills,
      experienceYears: candidate.experienceYears,
      noticePeriodDays: candidate.noticePeriodDays,
      assignedJobId: candidate.assignedJobId?.toString() ?? null,
    },
    requestId,
  });

  return candidate.toObject();
}

export async function archiveCandidate(auth: AuthContext, candidateId: string, requestId?: string) {
  if (!mongoose.isValidObjectId(candidateId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid candidate ID');
  }

  const candidate = await CandidateModel.findOne({
    _id: new mongoose.Types.ObjectId(candidateId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  });

  if (!candidate) {
    throw new AppError(404, 'NOT_FOUND', 'Candidate not found');
  }

  candidate.isArchived = true;
  await candidate.save();

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'CANDIDATE_ARCHIVED',
    entityType: 'Candidate',
    entityId: candidate._id.toString(),
    previousState: { isArchived: false },
    newState: { isArchived: true },
    requestId,
  });

  return candidate.toObject();
}

export async function addCandidateNote(
  auth: AuthContext,
  candidateId: string,
  note: string,
  requestId?: string,
) {
  if (!mongoose.isValidObjectId(candidateId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid candidate ID');
  }

  const candidate = await CandidateModel.findOne({
    _id: new mongoose.Types.ObjectId(candidateId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  });

  if (!candidate) {
    throw new AppError(404, 'NOT_FOUND', 'Candidate not found');
  }

  if (auth.role === 'HIRING_MANAGER') {
    if (!candidate.assignedJobId) {
      throw new AppError(403, 'PERMISSION_DENIED', 'Candidate is not assigned to your jobs');
    }
    const job = await JobModel.findOne({
      _id: candidate.assignedJobId,
      organizationId: new mongoose.Types.ObjectId(auth.organizationId),
      hiringManagerId: new mongoose.Types.ObjectId(auth.userId),
    }).lean();
    if (!job) {
      throw new AppError(403, 'PERMISSION_DENIED', 'Candidate is not assigned to your jobs');
    }
  }

  candidate.recruiterNotes.push({
    note,
    authorId: new mongoose.Types.ObjectId(auth.userId),
    createdAt: new Date(),
  });
  await candidate.save();

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'CANDIDATE_NOTE_ADDED',
    entityType: 'Candidate',
    entityId: candidate._id.toString(),
    newState: { noteAdded: true },
    requestId,
  });

  return candidate.toObject();
}

export async function uploadCandidateResume(
  auth: AuthContext,
  candidateId: string,
  file: Express.Multer.File,
  requestId?: string,
) {
  if (!mongoose.isValidObjectId(candidateId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid candidate ID');
  }

  const ext = path.extname(file.originalname).toLowerCase();
  let kind: 'pdf' | 'docx';
  if (ext === '.pdf' || file.mimetype === 'application/pdf') {
    kind = 'pdf';
  } else if (
    ext === '.docx' ||
    file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    kind = 'docx';
  } else {
    throw new AppError(400, 'INVALID_FILE_TYPE', 'Resume must be a PDF or DOCX file');
  }

  validateMagicBytes(file.buffer, kind);

  const candidate = await CandidateModel.findOne({
    _id: new mongoose.Types.ObjectId(candidateId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  });

  if (!candidate) {
    throw new AppError(404, 'NOT_FOUND', 'Candidate not found');
  }

  const previousKey = candidate.resume?.storageKey;
  const safeName = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
  const storageKey = `orgs/${auth.organizationId}/resumes/${candidateId}-${crypto.randomUUID()}.${kind}`;

  await storageAdapter.saveFile(storageKey, file.buffer, file.mimetype);

  candidate.resume = {
    fileName: safeName,
    storageKey,
    mimeType:
      kind === 'pdf'
        ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    sizeBytes: file.size,
    uploadedAt: new Date(),
  };

  await candidate.save();

  if (previousKey) {
    await storageAdapter.deleteFile(previousKey).catch(() => undefined);
  }

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'CANDIDATE_RESUME_UPLOADED',
    entityType: 'Candidate',
    entityId: candidate._id.toString(),
    newState: { fileName: safeName, sizeBytes: file.size },
    requestId,
  });

  return candidate.toObject();
}

export async function getCandidateResumeDownload(auth: AuthContext, candidateId: string) {
  const candidate = await getCandidateDetails(auth, candidateId);
  if (!candidate.resume?.storageKey) {
    throw new AppError(404, 'NOT_FOUND', 'Candidate has no uploaded resume');
  }
  const stream = await storageAdapter.getFileStream(candidate.resume.storageKey);
  return {
    stream,
    fileName: candidate.resume.fileName,
    mimeType: candidate.resume.mimeType,
  };
}
