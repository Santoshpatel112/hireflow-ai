import crypto from 'crypto';
import mongoose from 'mongoose';
import path from 'path';
import { storageAdapter } from '../../services/storage/storage.adapter';
import { AuthContext } from '../../types/auth.types';
import { AppError } from '../../utils/errors';
import { validateMagicBytes } from '../../utils/fileValidation';
import { recordAuditLog } from '../audit-logs/auditLog.service';
import { CandidateModel } from '../candidates/candidate.model';
import { JobModel } from '../jobs/job.model';
import { UserModel } from '../users/user.model';
import { SavedJobModel } from './savedJob.model';
import { UpdateApplicantProfileInput } from './applicant.validation';

// All applicant self-service operations require the USER role.
function assertApplicant(auth: AuthContext): void {
  if (auth.role !== 'USER') {
    throw new AppError(403, 'PERMISSION_DENIED', 'This feature is only available to job applicants');
  }
}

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

async function ensureApplicantCandidate(auth: AuthContext) {
  const organizationId = new mongoose.Types.ObjectId(auth.organizationId);
  const userId = new mongoose.Types.ObjectId(auth.userId);

  let candidate = await CandidateModel.findOne({ organizationId, userId });
  if (candidate) return candidate;

  // Adopt a pre-existing admin-created profile that matches the applicant's email.
  candidate = await CandidateModel.findOne({
    organizationId,
    email: auth.email.toLowerCase(),
    isArchived: false,
  });
  if (candidate) {
    candidate.userId = userId;
    return candidate;
  }

  return new CandidateModel({
    organizationId,
    userId,
    fullName: auth.fullName,
    email: auth.email.toLowerCase(),
    skills: [],
    experienceYears: 0,
    noticePeriodDays: 30,
    stage: 'APPLIED',
    source: 'CAREER_PAGE',
    createdBy: userId,
    stageHistory: [
      {
        fromStage: null,
        toStage: 'APPLIED',
        changedBy: userId,
        reason: 'Applicant profile created',
        changedAt: new Date(),
      },
    ],
  });
}

export async function getApplicantProfile(auth: AuthContext) {
  assertApplicant(auth);
  const candidate = await CandidateModel.findOne({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    userId: new mongoose.Types.ObjectId(auth.userId),
  }).lean();

  return {
    id: auth.userId,
    fullName: candidate?.fullName ?? auth.fullName,
    email: candidate?.email ?? auth.email,
    role: auth.role,
    phone: candidate?.phone ?? '',
    headline: candidate?.headline ?? '',
    skills: candidate?.skills ?? [],
    experienceYears: candidate?.experienceYears ?? 0,
    currentCompany: candidate?.currentCompany ?? '',
    currentSalary: candidate?.currentSalary ?? null,
    expectedSalary: candidate?.expectedSalary ?? null,
    noticePeriodDays: candidate?.noticePeriodDays ?? 30,
    availabilityDate: candidate?.availabilityDate ?? null,
    hasResume: Boolean(candidate?.resume?.storageKey),
    resumeFileName: candidate?.resume?.fileName ?? null,
    resumeUploadedAt: candidate?.resume?.uploadedAt ?? null,
  };
}

export async function updateApplicantProfile(
  auth: AuthContext,
  input: UpdateApplicantProfileInput,
  requestId?: string,
) {
  assertApplicant(auth);

  const candidate = await ensureApplicantCandidate(auth);

  if (input.fullName !== undefined) {
    candidate.fullName = input.fullName;
    await UserModel.updateOne(
      { _id: new mongoose.Types.ObjectId(auth.userId) },
      { $set: { fullName: input.fullName } },
    );
  }
  if (input.phone !== undefined) candidate.phone = input.phone;
  if (input.headline !== undefined) candidate.headline = input.headline;
  if (input.skills !== undefined) candidate.skills = normalizeSkillList(input.skills);
  if (input.experienceYears !== undefined) candidate.experienceYears = input.experienceYears;
  if (input.currentCompany !== undefined) candidate.currentCompany = input.currentCompany;
  if (input.currentSalary !== undefined) candidate.currentSalary = input.currentSalary;
  if (input.expectedSalary !== undefined) candidate.expectedSalary = input.expectedSalary;
  if (input.noticePeriodDays !== undefined) candidate.noticePeriodDays = input.noticePeriodDays;
  if (input.availabilityDate !== undefined) {
    candidate.availabilityDate = input.availabilityDate ? new Date(input.availabilityDate) : undefined;
  }

  await candidate.save();

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'APPLICANT_PROFILE_UPDATED',
    entityType: 'Candidate',
    entityId: candidate._id.toString(),
    newState: { fullName: candidate.fullName },
    requestId,
  });

  return getApplicantProfile(auth);
}

export async function uploadApplicantResume(
  auth: AuthContext,
  file: Express.Multer.File,
  requestId?: string,
) {
  assertApplicant(auth);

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

  const candidate = await ensureApplicantCandidate(auth);
  const previousKey = candidate.resume?.storageKey;
  const safeName = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
  const storageKey = `orgs/${auth.organizationId}/resumes/${candidate._id.toString()}-${crypto.randomUUID()}.${kind}`;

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
    action: 'APPLICANT_RESUME_UPLOADED',
    entityType: 'Candidate',
    entityId: candidate._id.toString(),
    newState: { fileName: safeName, sizeBytes: file.size },
    requestId,
  });

  return getApplicantProfile(auth);
}

export async function getApplicantResumeDownload(auth: AuthContext) {
  assertApplicant(auth);
  const candidate = await CandidateModel.findOne({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    userId: new mongoose.Types.ObjectId(auth.userId),
  }).lean();

  if (!candidate?.resume?.storageKey) {
    throw new AppError(404, 'NOT_FOUND', 'You have not uploaded a resume yet');
  }
  const stream = await storageAdapter.getFileStream(candidate.resume.storageKey);
  return {
    stream,
    fileName: candidate.resume.fileName,
    mimeType: candidate.resume.mimeType,
  };
}

export async function listSavedJobs(auth: AuthContext) {
  assertApplicant(auth);
  const saved = await SavedJobModel.find({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    userId: new mongoose.Types.ObjectId(auth.userId),
  })
    .sort({ createdAt: -1 })
    .populate('jobId', 'title department location employmentType status salaryRange createdAt')
    .lean();

  // Drop references to jobs that no longer exist to keep the list clean.
  return saved.filter((entry) => entry.jobId);
}

export async function saveJob(auth: AuthContext, jobId: string, requestId?: string) {
  assertApplicant(auth);
  if (!mongoose.isValidObjectId(jobId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid job ID');
  }
  const organizationId = new mongoose.Types.ObjectId(auth.organizationId);
  const userId = new mongoose.Types.ObjectId(auth.userId);

  const job = await JobModel.findOne({
    _id: new mongoose.Types.ObjectId(jobId),
    organizationId,
    status: 'OPEN',
  }).lean();
  if (!job) {
    throw new AppError(404, 'NOT_FOUND', 'This job is not open for applications');
  }

  try {
    await SavedJobModel.create({ organizationId, userId, jobId: job._id });
    await recordAuditLog({
      organizationId: auth.organizationId,
      actorId: auth.userId,
      action: 'JOB_SAVED',
      entityType: 'Job',
      entityId: job._id.toString(),
      requestId,
    });
  } catch (err) {
    // Unique index makes this idempotent: saving twice is not an error.
    if (
      !(typeof err === 'object' && err !== null && 'code' in err && (err as { code?: number }).code === 11000)
    ) {
      throw err;
    }
  }

  return { jobId: job._id.toString(), saved: true };
}

export async function unsaveJob(auth: AuthContext, jobId: string, requestId?: string) {
  assertApplicant(auth);
  if (!mongoose.isValidObjectId(jobId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid job ID');
  }
  const result = await SavedJobModel.deleteOne({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    userId: new mongoose.Types.ObjectId(auth.userId),
    jobId: new mongoose.Types.ObjectId(jobId),
  });

  if (result.deletedCount > 0) {
    await recordAuditLog({
      organizationId: auth.organizationId,
      actorId: auth.userId,
      action: 'JOB_UNSAVED',
      entityType: 'Job',
      entityId: jobId,
      requestId,
    });
  }

  return { jobId, saved: false };
}
