import mongoose, { Document, Schema } from 'mongoose';

export interface ISavedJob extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  jobId: mongoose.Types.ObjectId;
  createdAt: Date;
}

const savedJobSchema = new Schema<ISavedJob>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    jobId: { type: Schema.Types.ObjectId, ref: 'Job', required: true, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// One saved entry per applicant per job, at the same time this is the idempotency guard.
savedJobSchema.index({ organizationId: 1, userId: 1, jobId: 1 }, { unique: true });

export const SavedJobModel = mongoose.model<ISavedJob>('SavedJob', savedJobSchema);
