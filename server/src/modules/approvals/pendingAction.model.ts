import mongoose, { Document, Schema } from 'mongoose';

export const ACTION_TYPES = ['CHANGE_STAGE', 'UPDATE_CANDIDATE'] as const;
export type PendingActionType = (typeof ACTION_TYPES)[number];

export const ACTION_STATUSES = [
  'PENDING',
  'EXECUTING',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
  'FAILED_CONFLICT',
] as const;
export type PendingActionStatus = (typeof ACTION_STATUSES)[number];

export interface IPendingAction extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  conversationId?: mongoose.Types.ObjectId | null;
  actionType: PendingActionType;
  targetEntityType: 'Candidate';
  targetEntityId: mongoose.Types.ObjectId;
  targetLabel: string;
  requestedBy: mongoose.Types.ObjectId;
  reason: string;
  expectedCurrentState: Record<string, unknown>;
  proposedChanges: Record<string, unknown>;
  status: PendingActionStatus;
  expiresAt: Date;
  reviewedBy?: mongoose.Types.ObjectId | null;
  reviewedAt?: Date;
  reviewNote?: string;
  creationIdempotencyKey?: string;
  executionIdempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const pendingActionSchema = new Schema<IPendingAction>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    conversationId: { type: Schema.Types.ObjectId, ref: 'ChatConversation', default: null },
    actionType: { type: String, enum: ACTION_TYPES, required: true },
    targetEntityType: { type: String, enum: ['Candidate'], required: true, default: 'Candidate' },
    targetEntityId: {
      type: Schema.Types.ObjectId,
      ref: 'Candidate',
      required: true,
      index: true,
    },
    targetLabel: { type: String, required: true, maxlength: 200 },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, required: true, maxlength: 500 },
    expectedCurrentState: { type: Schema.Types.Mixed, required: true },
    proposedChanges: { type: Schema.Types.Mixed, required: true },
    status: {
      type: String,
      enum: ACTION_STATUSES,
      default: 'PENDING',
      index: true,
    },
    expiresAt: { type: Date, required: true, index: true },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date },
    reviewNote: { type: String, maxlength: 500 },
    creationIdempotencyKey: { type: String, unique: true, sparse: true },
    executionIdempotencyKey: { type: String, unique: true, sparse: true },
  },
  { timestamps: true },
);

pendingActionSchema.index({ organizationId: 1, status: 1, createdAt: -1 });

export const PendingActionModel = mongoose.model<IPendingAction>(
  'PendingAction',
  pendingActionSchema,
);
