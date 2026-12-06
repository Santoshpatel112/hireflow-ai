import mongoose from 'mongoose';
import { AuthContext } from '../../types/auth.types';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit-logs/auditLog.service';
import { CandidateModel, CandidateStage } from '../candidates/candidate.model';
import { JobModel } from '../jobs/job.model';
import { createNotification } from '../notifications/notification.service';
import { UserModel } from '../users/user.model';
import {
  ApplicationModel,
  ApplicationStatus,
} from './application.model';
import {
  ApplyToJobInput,
  ListApplicationsQuery,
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

function notExpiredFilter() {
  const now = new Date();
  return { $or: [{ closesAt: null }, { closesAt: { $exists: false } }, { closesAt: { $gt: now } }] };
}

export async function applyToJob(
  auth: AuthContext,
  input: ApplyToJobInput,
  requestId?: string,
) {
  if (auth.role !== 'USER') {
    throw new AppError(403, 'PERMISSION_DENIED', 'Only applicant accounts can submit job applications');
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
  await candidate.save();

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

  return application.toObject();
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
    .populate('jobId', 'title department location status employmentType salaryRange')
    .lean();
}

export async function getApplicantSummary(auth: AuthContext) {
  if (auth.role !== 'USER') {
    throw new AppError(403, 'PERMISSION_DENIED', 'Only applicant accounts have an applicant summary');
  }
  const userId = new mongoose.Types.ObjectId(auth.userId);
  const organizationId = new mongoose.Types.ObjectId(auth.organizationId);

  const [grouped, recent, total] = await Promise.all([
    ApplicationModel.aggregate<{ _id: ApplicationStatus; count: number }>([
      { $match: { organizationId, userId } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    ApplicationModel.find({ organizationId, userId })
      .sort({ appliedAt: -1 })
      .limit(5)
      .populate('jobId', 'title department location')
      .lean(),
    ApplicationModel.countDocuments({ organizationId, userId }),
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
    recentApplications: recent,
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
    .populate('jobId', 'title department location status employmentType salaryRange')
    .populate('candidateId', 'fullName email stage')
    .lean();
  if (!application) {
    throw new AppError(404, 'NOT_FOUND', 'Application not found');
  }
  if (auth.role !== 'ADMIN' && application.userId.toString() !== auth.userId) {
    throw new AppError(403, 'PERMISSION_DENIED', 'You can only view your own applications');
  }
  return application;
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
      .populate('jobId', 'title department location status')
      .populate('candidateId', 'fullName email stage noticePeriodDays')
      .populate('userId', 'fullName email')
      .lean(),
    ApplicationModel.countDocuments(filter),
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

  return application.toObject();
}
