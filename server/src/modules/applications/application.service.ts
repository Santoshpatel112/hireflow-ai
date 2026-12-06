import mongoose from 'mongoose';
import crypto from 'crypto';
import path from 'path';
import { storageAdapter } from '../../services/storage/storage.adapter';
import { logger } from '../../config/logger';
import { AuthContext } from '../../types/auth.types';
import { AppError } from '../../utils/errors';
import { validateMagicBytes } from '../../utils/fileValidation';
import { recordAuditLog } from '../audit-logs/auditLog.service';
import { CandidateModel, CandidateStage } from '../candidates/candidate.model';
import { JobModel } from '../jobs/job.model';
import { createNotification } from '../notifications/notification.service';
import { UserModel } from '../users/user.model';
import {
  ApplicationModel,
  IApplicationResume,
  ApplicationStatus,
} from './application.model';
import {
  ApplyToJobInput,
  ListApplicationsQuery,
  UpdateApplicationReviewInput,
  UpdateApplicationStatusInput,
} from './application.validation';

// Human-readable labels used in applicant notifications.
const STATUS_LABELS: Record<ApplicationStatus, string> = {
  APPLIED: 'Applied',
  UNDER_REVIEW: 'Under Review',
  SHORTLISTED: 'Shortlisted',
  INTERVIEW_SCHEDULED: 'Interview Scheduled',
  INTERVIEW_COMPLETED: 'Interview Completed',
  SELECTED: 'Selected',
  REJECTED: 'Not selected',
  WITHDRAWN: 'Withdrawn',
};

// When an administrator advances an application, mirror the change onto the linked
// candidate profile so the recruitment pipeline reflects the same progression.
const STATUS_TO_CANDIDATE_STAGE: Partial<Record<ApplicationStatus, CandidateStage>> = {
  UNDER_REVIEW: 'SCREENING',
  SHORTLISTED: 'SHORTLISTED',
  INTERVIEW_SCHEDULED: 'INTERVIEW',
  INTERVIEW_COMPLETED: 'INTERVIEW',
  SELECTED: 'OFFERED',
  REJECTED: 'REJECTED',
};

function withoutPrivateApplicationFields<T extends { resume?: IApplicationResume; adminNotes?: string }>(
  application: T,
  includeAdminNotes = true,
) {
  const { resume, adminNotes, ...applicationData } = application;
  return {
    ...applicationData,
    ...(includeAdminNotes && adminNotes !== undefined ? { adminNotes } : {}),
    ...(resume
      ? {
          resume: {
            fileName: resume.fileName,
            mimeType: resume.mimeType,
            sizeBytes: resume.sizeBytes,
            uploadedAt: resume.uploadedAt,
          },
        }
      : {}),
  };
}

function notExpiredFilter() {
  const now = new Date();
  return { $or: [{ closesAt: null }, { closesAt: { $exists: false } }, { closesAt: { $gt: now } }] };
}

export async function applyToJob(
  auth: AuthContext,
  input: ApplyToJobInput,
  resume: Express.Multer.File | undefined,
  requestId?: string,
) {
  if (auth.role !== 'USER') {
    throw new AppError(403, 'PERMISSION_DENIED', 'Only applicant accounts can submit job applications');
  }
  if (input.email.trim().toLowerCase() !== auth.email.toLowerCase()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Application email must match your signed-in account');
  }
  if (!mongoose.isValidObjectId(input.jobId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid job ID');
  }

  const organizationId = new mongoose.Types.ObjectId(auth.organizationId);
  const userId = new mongoose.Types.ObjectId(auth.userId);

  const job = await JobModel.findOne({
    _id: new mongoose.Types.ObjectId(input.jobId),
    organizationId,
    status: 'OPEN',
    ...notExpiredFilter(),
  }).lean();
  if (!job) {
    throw new AppError(404, 'NOT_FOUND', 'This job is not open for applications');
  }

  const existing = await ApplicationModel.findOne({ organizationId, userId, jobId: job._id }).lean();
  if (existing) {
    throw new AppError(409, 'DUPLICATE_RECORD', 'You have already applied for this job');
  }

  if (!resume) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Resume is mandatory');
  }
  const ext = path.extname(resume.originalname).toLowerCase();
  let resumeKind: 'pdf' | 'docx' | 'doc';
  let resumeMimeType: string;
  if (ext === '.pdf' || resume.mimetype === 'application/pdf') {
    resumeKind = 'pdf';
    resumeMimeType = 'application/pdf';
  } else if (
    ext === '.docx' ||
    resume.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    resumeKind = 'docx';
    resumeMimeType =
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  } else if (
    ext === '.doc' ||
    resume.mimetype === 'application/msword'
  ) {
    resumeKind = 'doc';
    resumeMimeType = 'application/msword';
  } else {
    throw new AppError(400, 'INVALID_FILE_TYPE', 'Resume must be a PDF, DOC, or DOCX file');
  }
  validateMagicBytes(resume.buffer, resumeKind);
  const safeName = path.basename(resume.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');

  // Resolve (or securely create) the candidate profile owned by this applicant.
  let candidate = await CandidateModel.findOne({ organizationId, userId });
  if (!candidate) {
    candidate = await CandidateModel.findOne({
      organizationId,
      email: auth.email.toLowerCase(),
      isArchived: false,
    });
    if (candidate) {
      candidate.userId = userId;
    }
  }
  if (!candidate) {
    candidate = new CandidateModel({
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
          reason: 'Applied via applicant portal',
          changedAt: new Date(),
        },
      ],
    });
  }
  if (!candidate.assignedJobId) {
    candidate.assignedJobId = job._id;
  }
  candidate.fullName = auth.fullName;
  candidate.email = auth.email.toLowerCase();
  candidate.phone = input.phone;
  candidate.skills = Array.from(
    new Set(
      input.skills
        .split(',')
        .map((skill) => skill.trim())
        .filter(Boolean)
        .map((skill) => skill.toLowerCase()),
    ),
  ).map((skill) => skill.charAt(0).toUpperCase() + skill.slice(1));
  candidate.experienceYears = input.experienceYears;
  candidate.expectedSalary = input.expectedSalary;
  candidate.noticePeriodDays = input.noticePeriodDays;
  candidate.headline = input.employmentStatus;

  const storageKey = `orgs/${auth.organizationId}/resumes/application-${candidate._id.toString()}-${crypto.randomUUID()}.${resumeKind}`;
  await storageAdapter.saveFile(storageKey, resume.buffer, resumeMimeType);
  candidate.resume = {
    fileName: safeName,
    storageKey,
    mimeType: resumeMimeType,
    sizeBytes: resume.size,
    uploadedAt: new Date(),
  };
  try {
    await candidate.save();
  } catch (err) {
    try {
      await storageAdapter.deleteFile(storageKey);
    } catch (cleanupError) {
      logger.error({ err: cleanupError, storageKey }, 'Failed to clean up resume after candidate save failure');
    }
    throw err;
  }

  let application;
  try {
    application = await ApplicationModel.create({
      organizationId,
      userId,
      candidateId: candidate._id,
      jobId: job._id,
      status: 'APPLIED',
      statusHistory: [
        {
          fromStatus: null,
          toStatus: 'APPLIED',
          changedBy: userId,
          reason: 'Application submitted',
          changedAt: new Date(),
        },
      ],
      coverLetter: input.coverLetter || undefined,
      additionalInfo: input.additionalInfo || undefined,
      fullName: auth.fullName,
      email: auth.email.toLowerCase(),
      phone: input.phone,
      currentLocation: input.currentLocation,
      highestEducation: input.highestEducation,
      college: input.college,
      graduationYear: input.graduationYear,
      experienceYears: input.experienceYears,
      employmentStatus: input.employmentStatus,
      skills: input.skills
        .split(',')
        .map((skill) => skill.trim())
        .filter(Boolean),
      linkedInUrl: input.linkedInUrl || undefined,
      githubUrl: input.githubUrl || undefined,
      portfolioUrl: input.portfolioUrl || undefined,
      whyInterested: input.whyInterested,
      noticePeriodDays: input.noticePeriodDays,
      expectedSalary: input.expectedSalary,
      resume: {
        fileName: safeName,
        storageKey,
        mimeType: resumeMimeType,
        sizeBytes: resume.size,
        uploadedAt: new Date(),
      },
      appliedAt: new Date(),
    });
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: number }).code === 11000
    ) {
      throw new AppError(409, 'DUPLICATE_RECORD', 'You have already applied for this job');
    }
    throw err;
  }

  const admins = await UserModel.find({
    organizationId,
    role: 'ADMIN',
    status: 'ACTIVE',
  })
    .select('_id')
    .lean();
  await Promise.all(
    admins.map((admin) =>
      createNotification({
        organizationId: auth.organizationId,
        userId: admin._id.toString(),
        type: 'APPLICATION_RECEIVED',
        title: 'New application received',
        message: `${auth.fullName} applied for ${job.title}`,
        entityType: 'Application',
        entityId: application._id.toString(),
      }),
    ),
  );

  await createNotification({
    organizationId: auth.organizationId,
    userId: auth.userId,
    type: 'APPLICATION_SUBMITTED',
    title: 'Application submitted',
    message: `Your application for ${job.title} was received.`,
    entityType: 'Application',
    entityId: application._id.toString(),
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'APPLICATION_SUBMITTED',
    entityType: 'Application',
    entityId: application._id.toString(),
    newState: { jobId: job._id.toString(), status: 'APPLIED' },
    requestId,
  });

  return withoutPrivateApplicationFields(application.toObject());
}

export async function listMyApplications(auth: AuthContext) {
  if (auth.role !== 'USER') {
    throw new AppError(403, 'PERMISSION_DENIED', 'Only applicant accounts have a personal application list');
  }
  return ApplicationModel.find({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    userId: new mongoose.Types.ObjectId(auth.userId),
  })
    .sort({ appliedAt: -1 })
    .select('-resume.storageKey')
    .populate('jobId', 'title department location status employmentType salaryRange')
    .lean()
    .then((applications) =>
      applications.map((application) =>
        withoutPrivateApplicationFields(application, false),
      ),
    );
}

interface AiApplicationProjection {
  applicationId: string;
  jobId: string | null;
  jobTitle: string;
  status: ApplicationStatus;
  appliedAt: string;
  jobDepartment?: string;
  jobLocation?: string;
  interviewDate?: string;
  interviewDurationMinutes?: number;
  interviewLocation?: string;
  interviewMeetingLink?: string;
}

function toAiApplicationProjection(application: {
  _id: mongoose.Types.ObjectId;
  status: ApplicationStatus;
  appliedAt: Date;
  jobId: { _id: mongoose.Types.ObjectId; title: string; department: string; location: string } | null;
  interviewSchedule?: {
    date?: Date;
    duration?: number;
    location?: string;
    meetingLink?: string;
  };
}): AiApplicationProjection {
  const result: AiApplicationProjection = {
    applicationId: application._id.toString(),
    jobId: application.jobId?._id.toString() ?? null,
    jobTitle: application.jobId?.title ?? 'Job posting',
    status: application.status,
    appliedAt: application.appliedAt.toISOString(),
  };
  if (application.jobId) {
    result.jobDepartment = application.jobId.department;
    result.jobLocation = application.jobId.location;
  }
  if (application.interviewSchedule?.date) {
    result.interviewDate = application.interviewSchedule.date.toISOString();
  }
  if (application.interviewSchedule?.duration !== undefined) {
    result.interviewDurationMinutes = application.interviewSchedule.duration;
  }
  if (application.interviewSchedule?.location) {
    result.interviewLocation = application.interviewSchedule.location;
  }
  if (application.interviewSchedule?.meetingLink) {
    result.interviewMeetingLink = application.interviewSchedule.meetingLink;
  }
  return result;
}

export async function listMyApplicationsForAi(auth: AuthContext, limit = 10) {
  if (auth.role !== 'USER') {
    throw new AppError(403, 'PERMISSION_DENIED', 'Only applicants can retrieve their applications');
  }
  const applications = await ApplicationModel.find({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    userId: new mongoose.Types.ObjectId(auth.userId),
  })
    .sort({ appliedAt: -1, _id: -1 })
    .limit(Math.min(Math.max(limit, 1), 20))
    .select('_id jobId status appliedAt interviewSchedule.date interviewSchedule.duration interviewSchedule.location interviewSchedule.meetingLink')
    .populate<{
      jobId: {
        _id: mongoose.Types.ObjectId;
        title: string;
        department: string;
        location: string;
      } | null;
    }>('jobId', 'title department location')
    .lean();

  return applications.map(toAiApplicationProjection);
}

export async function getMyApplicationStatusForAi(
  auth: AuthContext,
  applicationId: string,
) {
  if (auth.role !== 'USER') {
    throw new AppError(403, 'PERMISSION_DENIED', 'Only applicants can retrieve their application status');
  }
  if (!mongoose.isValidObjectId(applicationId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid application ID');
  }

  const application = await ApplicationModel.findOne({
    _id: new mongoose.Types.ObjectId(applicationId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    userId: new mongoose.Types.ObjectId(auth.userId),
  })
    .select('_id jobId status appliedAt interviewSchedule.date interviewSchedule.duration interviewSchedule.location interviewSchedule.meetingLink')
    .populate<{
      jobId: {
        _id: mongoose.Types.ObjectId;
        title: string;
        department: string;
        location: string;
      } | null;
    }>('jobId', 'title department location')
    .lean();

  if (!application) {
    throw new AppError(404, 'NOT_FOUND', 'Application not found');
  }
  return toAiApplicationProjection(application);
}

export async function getApplicantSummary(auth: AuthContext, rangeDays = 30) {
  if (auth.role !== 'USER') {
    throw new AppError(403, 'PERMISSION_DENIED', 'Only applicant accounts have an applicant summary');
  }
  const userId = new mongoose.Types.ObjectId(auth.userId);
  const organizationId = new mongoose.Types.ObjectId(auth.organizationId);

  const trendRangeDays = [7, 30, 90].includes(rangeDays) ? rangeDays : 30;
  const trendStart = new Date(Date.now() - trendRangeDays * 24 * 60 * 60 * 1000);
  const [grouped, recent, total, trend] = await Promise.all([
    ApplicationModel.aggregate<{ _id: ApplicationStatus; count: number }>([
      { $match: { organizationId, userId } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    ApplicationModel.find({ organizationId, userId })
      .sort({ appliedAt: -1 })
      .limit(5)
      .select('-resume.storageKey')
      .populate('jobId', 'title department location')
      .lean(),
    ApplicationModel.countDocuments({ organizationId, userId }),
    ApplicationModel.aggregate<{ _id: string; count: number }>([
      { $match: { organizationId, userId, appliedAt: { $gte: trendStart } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$appliedAt' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const byStatus: Record<string, number> = {};
  for (const row of grouped) {
    byStatus[row._id] = row.count;
  }

  return {
    total,
    byStatus,
    active: (byStatus.APPLIED ?? 0) + (byStatus.UNDER_REVIEW ?? 0) + (byStatus.SHORTLISTED ?? 0),
    interviews:
      (byStatus.INTERVIEW_SCHEDULED ?? 0) + (byStatus.INTERVIEW_COMPLETED ?? 0),
    selected: byStatus.SELECTED ?? 0,
    rejected: byStatus.REJECTED ?? 0,
    trend: trend.map((row) => ({ date: row._id, count: row.count })),
    trendRangeDays,
    recentApplications: recent.map((application) =>
      withoutPrivateApplicationFields(application, false),
    ),
  };
}

export async function getApplicationById(auth: AuthContext, applicationId: string) {
  if (!mongoose.isValidObjectId(applicationId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid application ID');
  }
  const application = await ApplicationModel.findOne({
    _id: new mongoose.Types.ObjectId(applicationId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  })
    .select('-resume.storageKey')
    .populate('jobId', 'title department location status employmentType salaryRange')
    .populate('candidateId', 'fullName email stage')
    .populate('statusHistory.changedBy', 'fullName')
    .lean();
  if (!application) {
    throw new AppError(404, 'NOT_FOUND', 'Application not found');
  }
  if (auth.role !== 'ADMIN' && application.userId.toString() !== auth.userId) {
    throw new AppError(403, 'PERMISSION_DENIED', 'You can only view your own applications');
  }
  return withoutPrivateApplicationFields(application, auth.role === 'ADMIN');
}

export async function getApplicationResume(auth: AuthContext, applicationId: string) {
  if (!mongoose.isValidObjectId(applicationId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid application ID');
  }
  const application = await ApplicationModel.findOne({
    _id: new mongoose.Types.ObjectId(applicationId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  }).lean();
  if (!application) {
    throw new AppError(404, 'NOT_FOUND', 'Application not found');
  }
  if (auth.role !== 'ADMIN' && application.userId.toString() !== auth.userId) {
    throw new AppError(403, 'PERMISSION_DENIED', 'You can only download your own resume');
  }
  if (!application.resume?.storageKey) {
    throw new AppError(404, 'NOT_FOUND', 'Application resume not found');
  }
  const stream = await storageAdapter.getFileStream(application.resume.storageKey);
  return {
    stream,
    fileName: application.resume.fileName,
    mimeType: application.resume.mimeType,
  };
}

export async function listApplications(auth: AuthContext, query: ListApplicationsQuery) {
  if (auth.role !== 'ADMIN') {
    throw new AppError(403, 'PERMISSION_DENIED', 'Only administrators can review all applications');
  }

  const filter: Record<string, unknown> = {
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  };
  if (query.jobId && mongoose.isValidObjectId(query.jobId)) {
    filter.jobId = new mongoose.Types.ObjectId(query.jobId);
  }
  if (query.status) {
    filter.status = query.status;
  }
  if (query.q) {
    const escaped = query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    const matches = await CandidateModel.find({
      organizationId: new mongoose.Types.ObjectId(auth.organizationId),
      $or: [{ fullName: regex }, { email: regex }],
    })
      .select('_id')
      .lean();
    filter.candidateId = { $in: matches.map((m) => m._id) };
  }

  const skip = (query.page - 1) * query.limit;
  const sortDir = query.sortOrder === 'asc' ? 1 : -1;

  const [items, total] = await Promise.all([
    ApplicationModel.find(filter)
      .sort({ appliedAt: sortDir })
      .skip(skip)
      .limit(query.limit)
      .select('-resume.storageKey')
      .populate('jobId', 'title department location status')
      .populate('candidateId', 'fullName email stage noticePeriodDays')
      .populate('userId', 'fullName email')
      .populate('statusHistory.changedBy', 'fullName')
      .lean(),
    ApplicationModel.countDocuments(filter),
  ]);

  return {
    items: items.map((application) => withoutPrivateApplicationFields(application)),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function updateApplicationReview(
  auth: AuthContext,
  applicationId: string,
  input: UpdateApplicationReviewInput,
  requestId?: string,
) {
  if (auth.role !== 'ADMIN') {
    throw new AppError(403, 'PERMISSION_DENIED', 'Only administrators can update application reviews');
  }
  if (!mongoose.isValidObjectId(applicationId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid application ID');
  }

  const application = await ApplicationModel.findOne({
    _id: new mongoose.Types.ObjectId(applicationId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  });
  if (!application) {
    throw new AppError(404, 'NOT_FOUND', 'Application not found');
  }

  const previousState = {
    adminNotes: application.adminNotes ?? null,
    status: application.status,
    interviewSchedule: application.interviewSchedule
      ? { ...application.interviewSchedule }
      : null,
  };
  if (input.adminNotes !== undefined) application.adminNotes = input.adminNotes;
  if (input.interviewSchedule !== undefined) {
    if (input.interviewSchedule === null) {
      application.interviewSchedule = undefined;
    } else {
      if (application.status === 'REJECTED' || application.status === 'WITHDRAWN') {
        throw new AppError(400, 'VALIDATION_ERROR', 'Cannot schedule an interview for a closed application');
      }
      const scheduledDate = new Date(input.interviewSchedule.date);
      if (scheduledDate.getTime() <= Date.now()) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Interview date must be in the future');
      }
      application.interviewSchedule = {
        date: scheduledDate,
        duration: input.interviewSchedule.duration,
        location: input.interviewSchedule.location,
        meetingLink: input.interviewSchedule.meetingLink || undefined,
        notes: input.interviewSchedule.notes,
        createdAt: new Date(),
      };
      if (application.status !== 'INTERVIEW_SCHEDULED' && application.status !== 'INTERVIEW_COMPLETED') {
        const fromStatus = application.status;
        application.status = 'INTERVIEW_SCHEDULED';
        application.statusHistory.push({
          fromStatus,
          toStatus: 'INTERVIEW_SCHEDULED',
          changedBy: new mongoose.Types.ObjectId(auth.userId),
          reason: 'Interview scheduled by administrator',
          changedAt: new Date(),
        });
      }
    }
  }

  await application.save();
  if (application.status === 'INTERVIEW_SCHEDULED') {
    const candidate = await CandidateModel.findOne({
      _id: application.candidateId,
      organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    });
    if (candidate && candidate.stage !== 'INTERVIEW') {
      candidate.stageHistory.push({
        fromStage: candidate.stage,
        toStage: 'INTERVIEW',
        changedBy: new mongoose.Types.ObjectId(auth.userId),
        reason: 'Interview scheduled for an application',
        changedAt: new Date(),
      });
      candidate.stage = 'INTERVIEW';
      await candidate.save();
    }
  }
  if (input.interviewSchedule) {
    await createNotification({
      organizationId: auth.organizationId,
      userId: application.userId.toString(),
      type: 'APPLICATION_STATUS_CHANGED',
      title: 'Interview scheduled',
      message: `An interview has been scheduled for your application.`,
      entityType: 'Application',
      entityId: application._id.toString(),
    });
  }
  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'APPLICATION_REVIEW_UPDATED',
    entityType: 'Application',
    entityId: application._id.toString(),
    previousState,
    newState: {
      adminNotes: application.adminNotes ?? null,
      status: application.status,
      interviewSchedule: application.interviewSchedule
        ? { ...application.interviewSchedule }
        : null,
    },
    requestId,
  });
  return withoutPrivateApplicationFields(application.toObject());
}

export async function updateApplicationStatus(
  auth: AuthContext,
  applicationId: string,
  input: UpdateApplicationStatusInput,
  requestId?: string,
) {
  if (auth.role !== 'ADMIN') {
    throw new AppError(403, 'PERMISSION_DENIED', 'Only administrators can update application status');
  }
  if (!mongoose.isValidObjectId(applicationId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid application ID');
  }

  const organizationId = new mongoose.Types.ObjectId(auth.organizationId);
  const application = await ApplicationModel.findOne({
    _id: new mongoose.Types.ObjectId(applicationId),
    organizationId,
  });
  if (!application) {
    throw new AppError(404, 'NOT_FOUND', 'Application not found');
  }

  if (application.status === input.status) {
    throw new AppError(400, 'VALIDATION_ERROR', `Application is already in ${STATUS_LABELS[input.status]} status`);
  }

  const fromStatus = application.status;
  application.status = input.status;
  application.statusHistory.push({
    fromStatus,
    toStatus: input.status,
    changedBy: new mongoose.Types.ObjectId(auth.userId),
    reason: input.reason || 'Status updated by administrator',
    changedAt: new Date(),
  });
  await application.save();

  // Mirror to the candidate pipeline stage where a mapping exists.
  const mirroredStage = STATUS_TO_CANDIDATE_STAGE[input.status];
  if (mirroredStage) {
    const candidate = await CandidateModel.findOne({
      _id: application.candidateId,
      organizationId,
    });
    if (candidate && candidate.stage !== mirroredStage) {
      candidate.stageHistory.push({
        fromStage: candidate.stage,
        toStage: mirroredStage,
        changedBy: new mongoose.Types.ObjectId(auth.userId),
        reason: `Application ${STATUS_LABELS[fromStatus]} -> ${STATUS_LABELS[input.status]}`,
        changedAt: new Date(),
      });
      candidate.stage = mirroredStage;
      await candidate.save();
    }
  }

  await createNotification({
    organizationId: auth.organizationId,
    userId: application.userId.toString(),
    type: 'APPLICATION_STATUS_CHANGED',
    title: 'Application status updated',
    message: `Your application status is now "${STATUS_LABELS[input.status]}".`,
    entityType: 'Application',
    entityId: application._id.toString(),
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'APPLICATION_STATUS_CHANGED',
    entityType: 'Application',
    entityId: application._id.toString(),
    previousState: { status: fromStatus },
    newState: { status: input.status },
    requestId,
  });

  return withoutPrivateApplicationFields(application.toObject());
}
