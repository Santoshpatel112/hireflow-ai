import mongoose from 'mongoose';
import { AuthContext } from '../../types/auth.types';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit-logs/auditLog.service';
import {
  CANDIDATE_STAGES,
  CandidateModel,
  CandidateStage,
} from '../candidates/candidate.model';
import { JobModel } from '../jobs/job.model';
import { createNotification } from '../notifications/notification.service';

export const ALLOWED_STAGE_TRANSITIONS: Record<CandidateStage, readonly CandidateStage[]> = {
  APPLIED: ['SCREENING', 'SHORTLISTED', 'REJECTED'],
  SCREENING: ['SHORTLISTED', 'INTERVIEW', 'REJECTED', 'APPLIED'],
  SHORTLISTED: ['INTERVIEW', 'TECHNICAL_ROUND', 'REJECTED', 'SCREENING'],
  INTERVIEW: ['TECHNICAL_ROUND', 'HR_ROUND', 'OFFERED', 'REJECTED', 'SHORTLISTED'],
  TECHNICAL_ROUND: ['HR_ROUND', 'OFFERED', 'REJECTED', 'INTERVIEW'],
  HR_ROUND: ['OFFERED', 'HIRED', 'REJECTED', 'TECHNICAL_ROUND'],
  OFFERED: ['HIRED', 'REJECTED', 'HR_ROUND'],
  HIRED: [],
  REJECTED: ['SCREENING'],
};

export function isTransitionAllowed(fromStage: CandidateStage, toStage: CandidateStage): boolean {
  if (fromStage === toStage) return false;
  return ALLOWED_STAGE_TRANSITIONS[fromStage].includes(toStage);
}

export async function getPipelineBoard(
  auth: AuthContext,
  query: { jobId?: string; hiringManagerId?: string; q?: string },
) {
  const filter: Record<string, unknown> = {
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    isArchived: false,
  };

  let allowedJobIds: mongoose.Types.ObjectId[] | null = null;

  if (auth.role === 'HIRING_MANAGER') {
    const hmJobs = await JobModel.find({
      organizationId: new mongoose.Types.ObjectId(auth.organizationId),
      hiringManagerId: new mongoose.Types.ObjectId(auth.userId),
    })
      .select('_id')
      .lean();
    allowedJobIds = hmJobs.map((j) => j._id);
  } else if (query.hiringManagerId && mongoose.isValidObjectId(query.hiringManagerId)) {
    const hmJobs = await JobModel.find({
      organizationId: new mongoose.Types.ObjectId(auth.organizationId),
      hiringManagerId: new mongoose.Types.ObjectId(query.hiringManagerId),
    })
      .select('_id')
      .lean();
    allowedJobIds = hmJobs.map((j) => j._id);
  }

  if (query.jobId && mongoose.isValidObjectId(query.jobId)) {
    const requestedJobId = new mongoose.Types.ObjectId(query.jobId);
    if (allowedJobIds && !allowedJobIds.some((id) => id.equals(requestedJobId))) {
      allowedJobIds = [];
    } else {
      filter.assignedJobId = requestedJobId;
    }
  } else if (allowedJobIds) {
    filter.assignedJobId = { $in: allowedJobIds };
  }

  if (allowedJobIds && allowedJobIds.length === 0 && !filter.assignedJobId) {
    filter.assignedJobId = { $in: [] };
  }

  if (query.q) {
    const escaped = query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ fullName: regex }, { email: regex }, { skills: regex }];
  }

  const candidates = await CandidateModel.find(filter)
    .sort({ updatedAt: -1 })
    .limit(500)
    .populate('assignedJobId', 'title department')
    .lean();

  const columns = CANDIDATE_STAGES.map((stage) => {
    const items = candidates.filter((c) => c.stage === stage);
    return {
      stage,
      count: items.length,
      candidates: items,
    };
  });

  return {
    stages: CANDIDATE_STAGES,
    allowedTransitions: ALLOWED_STAGE_TRANSITIONS,
    columns,
    totalCandidates: candidates.length,
  };
}

export async function transitionCandidateStage(
  auth: AuthContext,
  candidateId: string,
  toStage: CandidateStage,
  reason?: string,
  approvalId?: string | null,
  requestId?: string,
) {
  if (!mongoose.isValidObjectId(candidateId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid candidate ID');
  }

  const candidate = await CandidateModel.findOne({
    _id: new mongoose.Types.ObjectId(candidateId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    isArchived: false,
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

  const fromStage = candidate.stage;
  if (!isTransitionAllowed(fromStage, toStage)) {
    throw new AppError(
      400,
      'INVALID_TRANSITION',
      `Transition from ${fromStage} to ${toStage} is not allowed`,
    );
  }

  candidate.stage = toStage;
  candidate.stageHistory.push({
    fromStage,
    toStage,
    changedBy: new mongoose.Types.ObjectId(auth.userId),
    reason: reason ?? 'Stage updated',
    approvalId: approvalId ? new mongoose.Types.ObjectId(approvalId) : null,
    changedAt: new Date(),
  });

  await candidate.save();

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'STAGE_CHANGED',
    entityType: 'Candidate',
    entityId: candidate._id.toString(),
    previousState: { stage: fromStage },
    newState: { stage: toStage, reason: reason ?? 'Stage updated' },
    approvalId: approvalId ?? null,
    requestId,
  });

  if (candidate.createdBy.toString() !== auth.userId) {
    await createNotification({
      organizationId: auth.organizationId,
      userId: candidate.createdBy.toString(),
      type: 'STAGE_CHANGED',
      title: `${candidate.fullName} moved to ${toStage}`,
      message: `${auth.fullName} moved ${candidate.fullName} from ${fromStage} to ${toStage}.`,
      entityType: 'Candidate',
      entityId: candidate._id.toString(),
    });
  }

  return candidate.toObject();
}
