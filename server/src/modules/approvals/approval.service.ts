import mongoose from 'mongoose';
import { AuthContext } from '../../types/auth.types';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit-logs/auditLog.service';
import { CandidateModel, CandidateStage } from '../candidates/candidate.model';
import { JobModel } from '../jobs/job.model';
import { createNotification } from '../notifications/notification.service';
import { isTransitionAllowed, transitionCandidateStage } from '../pipeline/pipeline.service';
import { PendingActionModel, PendingActionStatus } from './pendingAction.model';

export const ALLOWED_CANDIDATE_UPDATE_FIELDS = new Set([
  'skills',
  'noticePeriodDays',
  'experienceYears',
  'expectedSalary',
  'currentCompany',
  'phone',
  'assignedJobId',
]);

const DEFAULT_EXPIRY_MS = 15 * 60 * 1000;

export async function createStageChangeProposal(params: {
  auth: AuthContext;
  candidateId: string;
  toStage: CandidateStage;
  reason: string;
  conversationId?: string | null;
  expiresInMs?: number;
  requestId?: string;
}) {
  if (!mongoose.isValidObjectId(params.candidateId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid candidate ID');
  }

  const candidate = await CandidateModel.findOne({
    _id: new mongoose.Types.ObjectId(params.candidateId),
    organizationId: new mongoose.Types.ObjectId(params.auth.organizationId),
    isArchived: false,
  });

  if (!candidate) {
    throw new AppError(404, 'NOT_FOUND', 'Candidate not found');
  }

  if (params.auth.role === 'HIRING_MANAGER') {
    if (!candidate.assignedJobId) {
      throw new AppError(403, 'PERMISSION_DENIED', 'Candidate is not assigned to your jobs');
    }
    const hmJob = await JobModel.findOne({
      _id: candidate.assignedJobId,
      organizationId: new mongoose.Types.ObjectId(params.auth.organizationId),
      hiringManagerId: new mongoose.Types.ObjectId(params.auth.userId),
    }).lean();
    if (!hmJob) {
      throw new AppError(403, 'PERMISSION_DENIED', 'Candidate is not assigned to your jobs');
    }
  }

  if (!isTransitionAllowed(candidate.stage, params.toStage)) {
    throw new AppError(
      400,
      'INVALID_TRANSITION',
      `Transition from ${candidate.stage} to ${params.toStage} is not allowed`,
    );
  }

  const action = await PendingActionModel.create({
    organizationId: new mongoose.Types.ObjectId(params.auth.organizationId),
    conversationId: params.conversationId
      ? new mongoose.Types.ObjectId(params.conversationId)
      : null,
    actionType: 'CHANGE_STAGE',
    targetEntityType: 'Candidate',
    targetEntityId: candidate._id,
    targetLabel: candidate.fullName,
    requestedBy: new mongoose.Types.ObjectId(params.auth.userId),
    reason: params.reason,
    expectedCurrentState: {
      stage: candidate.stage,
      targetVersion: candidate.__v,
    },
    proposedChanges: {
      stage: params.toStage,
    },
    status: 'PENDING',
    expiresAt: new Date(Date.now() + (params.expiresInMs ?? DEFAULT_EXPIRY_MS)),
  });

  await recordAuditLog({
    organizationId: params.auth.organizationId,
    actorId: params.auth.userId,
    action: 'AI_ACTION_PROPOSED',
    entityType: 'PendingAction',
    entityId: action._id.toString(),
    newState: {
      actionType: action.actionType,
      targetEntityId: candidate._id.toString(),
      fromStage: candidate.stage,
      toStage: params.toStage,
    },
    approvalId: action._id.toString(),
    requestId: params.requestId,
  });

  return action.toObject();
}

export async function createCandidateUpdateProposal(params: {
  auth: AuthContext;
  candidateId: string;
  updates: Record<string, unknown>;
  reason: string;
  conversationId?: string | null;
  expiresInMs?: number;
  requestId?: string;
}) {
  if (!mongoose.isValidObjectId(params.candidateId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid candidate ID');
  }

  const sanitizedUpdates: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(params.updates)) {
    if (!ALLOWED_CANDIDATE_UPDATE_FIELDS.has(key)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Field "${key}" is not allowed in AI candidate update proposals`,
      );
    }
    if (val !== undefined) {
      sanitizedUpdates[key] = val;
    }
  }

  if (Object.keys(sanitizedUpdates).length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'No valid candidate update fields provided');
  }

  const candidate = await CandidateModel.findOne({
    _id: new mongoose.Types.ObjectId(params.candidateId),
    organizationId: new mongoose.Types.ObjectId(params.auth.organizationId),
    isArchived: false,
  });

  if (!candidate) {
    throw new AppError(404, 'NOT_FOUND', 'Candidate not found');
  }

  if (sanitizedUpdates.assignedJobId) {
    const jobId = String(sanitizedUpdates.assignedJobId);
    if (!mongoose.isValidObjectId(jobId)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid assigned job ID');
    }
    const job = await JobModel.findOne({
      _id: new mongoose.Types.ObjectId(jobId),
      organizationId: new mongoose.Types.ObjectId(params.auth.organizationId),
    }).lean();
    if (!job) {
      throw new AppError(404, 'NOT_FOUND', 'Assigned job not found in organization');
    }
  }

  const expectedCurrentState: Record<string, unknown> = {
    targetVersion: candidate.__v,
  };
  const candidatePlain = candidate.toObject() as unknown as Record<string, unknown>;
  for (const key of Object.keys(sanitizedUpdates)) {
    const curVal = candidatePlain[key];
    expectedCurrentState[key] =
      curVal instanceof mongoose.Types.ObjectId ? curVal.toString() : curVal ?? null;
  }

  const action = await PendingActionModel.create({
    organizationId: new mongoose.Types.ObjectId(params.auth.organizationId),
    conversationId: params.conversationId
      ? new mongoose.Types.ObjectId(params.conversationId)
      : null,
    actionType: 'UPDATE_CANDIDATE',
    targetEntityType: 'Candidate',
    targetEntityId: candidate._id,
    targetLabel: candidate.fullName,
    requestedBy: new mongoose.Types.ObjectId(params.auth.userId),
    reason: params.reason,
    expectedCurrentState,
    proposedChanges: sanitizedUpdates,
    status: 'PENDING',
    expiresAt: new Date(Date.now() + (params.expiresInMs ?? DEFAULT_EXPIRY_MS)),
  });

  await recordAuditLog({
    organizationId: params.auth.organizationId,
    actorId: params.auth.userId,
    action: 'AI_ACTION_PROPOSED',
    entityType: 'PendingAction',
    entityId: action._id.toString(),
    newState: {
      actionType: action.actionType,
      targetEntityId: candidate._id.toString(),
      proposedChanges: sanitizedUpdates,
    },
    approvalId: action._id.toString(),
    requestId: params.requestId,
  });

  return action.toObject();
}

export async function listPendingActions(
  auth: AuthContext,
  status?: PendingActionStatus,
) {
  // Automatically expire overdue PENDING actions in this org before returning
  await PendingActionModel.updateMany(
    {
      organizationId: new mongoose.Types.ObjectId(auth.organizationId),
      status: 'PENDING',
      expiresAt: { $lte: new Date() },
    },
    { status: 'EXPIRED' },
  );

  const filter: Record<string, unknown> = {
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  };
  if (status) {
    filter.status = status;
  }

  if (auth.role === 'HIRING_MANAGER') {
    const hmJobs = await JobModel.find({
      organizationId: new mongoose.Types.ObjectId(auth.organizationId),
      hiringManagerId: new mongoose.Types.ObjectId(auth.userId),
    })
      .select('_id')
      .lean();
    const hmJobIds = hmJobs.map((j) => j._id);
    const hmCandidates = await CandidateModel.find({
      organizationId: new mongoose.Types.ObjectId(auth.organizationId),
      assignedJobId: { $in: hmJobIds },
    })
      .select('_id')
      .lean();
    filter.targetEntityId = { $in: hmCandidates.map((c) => c._id) };
  }

  return PendingActionModel.find(filter)
    .sort({ createdAt: -1 })
    .limit(100)
    .populate('requestedBy', 'fullName email role')
    .populate('reviewedBy', 'fullName email role')
    .lean();
}

export async function approvePendingAction(
  auth: AuthContext,
  actionId: string,
  reviewNote?: string,
  requestId?: string,
) {
  if (!mongoose.isValidObjectId(actionId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid pending action ID');
  }

  const orgObjectId = new mongoose.Types.ObjectId(auth.organizationId);
  const existing = await PendingActionModel.findOne({
    _id: new mongoose.Types.ObjectId(actionId),
    organizationId: orgObjectId,
  });

  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Pending action not found');
  }

  if (existing.status === 'APPROVED') {
    throw new AppError(409, 'CONFLICT_ERROR', 'This action has already been approved and executed');
  }
  if (existing.status === 'REJECTED') {
    throw new AppError(409, 'CONFLICT_ERROR', 'This action was already rejected');
  }
  if (existing.status === 'FAILED_CONFLICT') {
    throw new AppError(409, 'CONFLICT_ERROR', 'This action failed due to a stale-state conflict');
  }
  if (existing.status === 'EXPIRED' || existing.expiresAt <= new Date()) {
    if (existing.status === 'PENDING') {
      existing.status = 'EXPIRED';
      await existing.save();
    }
    throw new AppError(409, 'EXPIRED_ACTION', 'This action proposal has expired');
  }

  if (auth.role === 'HIRING_MANAGER' && existing.actionType !== 'CHANGE_STAGE') {
    throw new AppError(
      403,
      'PERMISSION_DENIED',
      'Hiring managers can only approve stage-change proposals',
    );
  }

  // Atomic lock transition PENDING -> EXECUTING (idempotency & concurrency guard)
  const claimed = await PendingActionModel.findOneAndUpdate(
    {
      _id: existing._id,
      organizationId: orgObjectId,
      status: 'PENDING',
      expiresAt: { $gt: new Date() },
    },
    { status: 'EXECUTING' },
    { new: true },
  );

  if (!claimed) {
    throw new AppError(409, 'CONFLICT_ERROR', 'Action is no longer pending or is already executing');
  }

  try {
    const candidate = await CandidateModel.findOne({
      _id: claimed.targetEntityId,
      organizationId: orgObjectId,
      isArchived: false,
    });

    if (!candidate) {
      claimed.status = 'FAILED_CONFLICT';
      claimed.reviewNote = 'Target candidate no longer exists or is archived';
      await claimed.save();
      throw new AppError(409, 'CONFLICT_ERROR', 'Target candidate is no longer active');
    }

    if (auth.role === 'HIRING_MANAGER') {
      if (!candidate.assignedJobId) {
        throw new AppError(403, 'PERMISSION_DENIED', 'Candidate is not assigned to your jobs');
      }
      const hmJob = await JobModel.findOne({
        _id: candidate.assignedJobId,
        organizationId: orgObjectId,
        hiringManagerId: new mongoose.Types.ObjectId(auth.userId),
      }).lean();
      if (!hmJob) {
        throw new AppError(403, 'PERMISSION_DENIED', 'Candidate is not assigned to your jobs');
      }
    }

    // Stale-state verification
    const expectedVersion = claimed.expectedCurrentState.targetVersion;
    if (typeof expectedVersion === 'number' && candidate.__v !== expectedVersion) {
      claimed.status = 'FAILED_CONFLICT';
      claimed.reviewNote = 'Candidate record changed since proposal was created';
      await claimed.save();
      throw new AppError(
        409,
        'CONFLICT_ERROR',
        'Candidate was modified after this proposal was created. Please generate a fresh proposal.',
      );
    }

    let updatedCandidate;
    if (claimed.actionType === 'CHANGE_STAGE') {
      const expectedStage = claimed.expectedCurrentState.stage;
      if (candidate.stage !== expectedStage) {
        claimed.status = 'FAILED_CONFLICT';
        claimed.reviewNote = `Expected stage ${String(expectedStage)}, found ${candidate.stage}`;
        await claimed.save();
        throw new AppError(409, 'CONFLICT_ERROR', 'Candidate stage changed since proposal was created');
      }
      const toStage = claimed.proposedChanges.stage as CandidateStage;
      updatedCandidate = await transitionCandidateStage(
        auth,
        candidate._id.toString(),
        toStage,
        claimed.reason,
        claimed._id.toString(),
        requestId,
      );
    } else {
      const previousState: Record<string, unknown> = {};
      const newState: Record<string, unknown> = {};

      for (const [key, val] of Object.entries(claimed.proposedChanges)) {
        if (!ALLOWED_CANDIDATE_UPDATE_FIELDS.has(key)) {
          throw new AppError(400, 'VALIDATION_ERROR', `Disallowed field in proposal: ${key}`);
        }
        const candidateObj = candidate as unknown as Record<string, unknown>;
        previousState[key] = candidateObj[key];
        if (key === 'assignedJobId') {
          candidate.assignedJobId = val ? new mongoose.Types.ObjectId(String(val)) : null;
          newState[key] = candidate.assignedJobId?.toString() ?? null;
        } else {
          candidateObj[key] = val;
          newState[key] = val;
        }
      }

      await candidate.save();
      updatedCandidate = candidate.toObject();

      await recordAuditLog({
        organizationId: auth.organizationId,
        actorId: auth.userId,
        action: 'CANDIDATE_UPDATED',
        entityType: 'Candidate',
        entityId: candidate._id.toString(),
        previousState,
        newState,
        approvalId: claimed._id.toString(),
        requestId,
      });
    }

    claimed.status = 'APPROVED';
    claimed.reviewedBy = new mongoose.Types.ObjectId(auth.userId);
    claimed.reviewedAt = new Date();
    claimed.reviewNote = reviewNote;
    claimed.executionIdempotencyKey = claimed._id.toString();
    await claimed.save();

    await recordAuditLog({
      organizationId: auth.organizationId,
      actorId: auth.userId,
      action: 'AI_ACTION_APPROVED',
      entityType: 'PendingAction',
      entityId: claimed._id.toString(),
      previousState: { status: 'PENDING' },
      newState: { status: 'APPROVED', reviewNote: reviewNote ?? null },
      approvalId: claimed._id.toString(),
      requestId,
    });

    await createNotification({
      organizationId: auth.organizationId,
      userId: claimed.requestedBy.toString(),
      type: 'ACTION_APPROVED',
      title: 'AI Proposal Approved',
      message: `${auth.fullName} approved ${claimed.actionType} for ${claimed.targetLabel}.`,
      entityType: 'PendingAction',
      entityId: claimed._id.toString(),
    });

    return {
      action: claimed.toObject(),
      candidate: updatedCandidate,
    };
  } catch (err) {
    // Roll back EXECUTING -> PENDING if blocked by authorization/validation before conflict marking
    const current = await PendingActionModel.findById(claimed._id);
    if (current && current.status === 'EXECUTING') {
      current.status = 'PENDING';
      await current.save();
    }
    throw err;
  }
}

export async function rejectPendingAction(
  auth: AuthContext,
  actionId: string,
  reviewNote?: string,
  requestId?: string,
) {
  if (!mongoose.isValidObjectId(actionId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid pending action ID');
  }

  const orgObjectId = new mongoose.Types.ObjectId(auth.organizationId);
  const action = await PendingActionModel.findOne({
    _id: new mongoose.Types.ObjectId(actionId),
    organizationId: orgObjectId,
  });

  if (!action) {
    throw new AppError(404, 'NOT_FOUND', 'Pending action not found');
  }

  if (action.status !== 'PENDING') {
    throw new AppError(409, 'CONFLICT_ERROR', `Action is already ${action.status}`);
  }

  if (auth.role === 'HIRING_MANAGER') {
    const candidate = await CandidateModel.findOne({
      _id: action.targetEntityId,
      organizationId: orgObjectId,
    }).lean();
    if (!candidate?.assignedJobId) {
      throw new AppError(403, 'PERMISSION_DENIED', 'Candidate is not assigned to your jobs');
    }
    const hmJob = await JobModel.findOne({
      _id: candidate.assignedJobId,
      organizationId: orgObjectId,
      hiringManagerId: new mongoose.Types.ObjectId(auth.userId),
    }).lean();
    if (!hmJob) {
      throw new AppError(403, 'PERMISSION_DENIED', 'Candidate is not assigned to your jobs');
    }
  }

  action.status = 'REJECTED';
  action.reviewedBy = new mongoose.Types.ObjectId(auth.userId);
  action.reviewedAt = new Date();
  action.reviewNote = reviewNote;
  await action.save();

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'AI_ACTION_REJECTED',
    entityType: 'PendingAction',
    entityId: action._id.toString(),
    previousState: { status: 'PENDING' },
    newState: { status: 'REJECTED', reviewNote: reviewNote ?? null },
    approvalId: action._id.toString(),
    requestId,
  });

  if (action.requestedBy.toString() !== auth.userId) {
    await createNotification({
      organizationId: auth.organizationId,
      userId: action.requestedBy.toString(),
      type: 'ACTION_REJECTED',
      title: 'AI Proposal Rejected',
      message: `${auth.fullName} rejected ${action.actionType} for ${action.targetLabel}.`,
      entityType: 'PendingAction',
      entityId: action._id.toString(),
    });
  }

  return action.toObject();
}
