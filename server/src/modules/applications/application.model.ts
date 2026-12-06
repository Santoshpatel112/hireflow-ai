import mongoose, { Document, Schema } from 'mongoose';

export const APPLICATION_STATUSES = [
  'APPLIED',
  'UNDER_REVIEW',
  'SHORTLISTED',
  'INTERVIEW_SCHEDULED',
  'INTERVIEW_COMPLETED',
  'SELECTED',
  'REJECTED',
  'WITHDRAWN',
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export interface IApplicationStatusHistory {
  fromStatus: ApplicationStatus | null;
  toStatus: ApplicationStatus;
  changedBy: mongoose.Types.ObjectId;
  reason?: string;
  changedAt: Date;
}

export interface IInterviewSchedule {
  date: Date;
  duration: number; // minutes
  location?: string;
  meetingLink?: string;
  interviewers?: mongoose.Types.ObjectId[];
  notes?: string;
  createdAt: Date;
}

export interface IApplication extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId; // The authenticated USER who applied
  candidateId: mongoose.Types.ObjectId; // Link to candidate profile
  jobId: mongoose.Types.ObjectId;
  status: ApplicationStatus;
  statusHistory: IApplicationStatusHistory[];
  coverLetter?: string;
  additionalInfo?: string;
  interviewSchedule?: IInterviewSchedule;
  adminNotes?: string;
  appliedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const applicationSchema = new Schema<IApplication>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    candidateId: {
      type: Schema.Types.ObjectId,
      ref: 'Candidate',
      required: true,
      index: true,
    },
    jobId: {
      type: Schema.Types.ObjectId,
      ref: 'Job',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: APPLICATION_STATUSES,
      required: true,
      default: 'APPLIED',
      index: true,
    },
    statusHistory: [
      {
        fromStatus: { type: String, enum: [...APPLICATION_STATUSES, null], default: null },
        toStatus: { type: String, enum: APPLICATION_STATUSES, required: true },
        changedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        reason: { type: String, maxlength: 500 },
        changedAt: { type: Date, default: Date.now },
      },
    ],
    coverLetter: { type: String, maxlength: 2000 },
    additionalInfo: { type: String, maxlength: 1000 },
    interviewSchedule: {
      date: { type: Date },
      duration: { type: Number, min: 15, max: 480 },
      location: { type: String, maxlength: 200 },
      meetingLink: { type: String, maxlength: 500 },
      interviewers: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      notes: { type: String, maxlength: 1000 },
      createdAt: { type: Date, default: Date.now },
    },
    adminNotes: { type: String, maxlength: 2000 },
    appliedAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true },
);

// Compound indexes for performance and duplicate prevention
applicationSchema.index({ organizationId: 1, userId: 1, jobId: 1 }, { unique: true }); // Prevent duplicate applications
applicationSchema.index({ organizationId: 1, jobId: 1, status: 1 });
applicationSchema.index({ organizationId: 1, candidateId: 1 });
applicationSchema.index({ organizationId: 1, status: 1, appliedAt: -1 });

export const ApplicationModel = mongoose.model<IApplication>('Application', applicationSchema);
