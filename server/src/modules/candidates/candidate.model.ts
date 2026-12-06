import mongoose, { Document, Schema } from 'mongoose';

export const CANDIDATE_STAGES = [
  'APPLIED',
  'SCREENING',
  'SHORTLISTED',
  'INTERVIEW',
  'TECHNICAL_ROUND',
  'HR_ROUND',
  'OFFERED',
  'HIRED',
  'REJECTED',
] as const;

export type CandidateStage = (typeof CANDIDATE_STAGES)[number];

export const CANDIDATE_SOURCES = [
  'MANUAL',
  'CSV_IMPORT',
  'REFERRAL',
  'CAREER_PAGE',
  'AGENCY',
] as const;

export type CandidateSource = (typeof CANDIDATE_SOURCES)[number];

export interface IStageHistoryEntry {
  fromStage: CandidateStage | null;
  toStage: CandidateStage;
  changedBy: mongoose.Types.ObjectId;
  reason?: string;
  approvalId?: mongoose.Types.ObjectId | null;
  changedAt: Date;
}

export interface IRecruiterNote {
  note: string;
  authorId: mongoose.Types.ObjectId;
  createdAt: Date;
}

export interface ICandidateResume {
  fileName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: Date;
}

export interface ICandidate extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId | null;
  fullName: string;
  email: string;
  phone?: string;
  headline?: string;
  skills: string[];
  experienceYears: number;
  currentCompany?: string;
  currentSalary?: number;
  expectedSalary?: number;
  noticePeriodDays: number;
  availabilityDate?: Date;
  resume?: ICandidateResume;
  assignedJobId?: mongoose.Types.ObjectId | null;
  stage: CandidateStage;
  stageHistory: IStageHistoryEntry[];
  source: CandidateSource;
  recruiterNotes: IRecruiterNote[];
  isArchived: boolean;
  createdBy: mongoose.Types.ObjectId;
  __v: number;
  createdAt: Date;
  updatedAt: Date;
}

const candidateSchema = new Schema<ICandidate>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    // Links a candidate profile to the authenticated applicant account that owns it.
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    fullName: { type: String, required: true, trim: true, maxlength: 140 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 255 },
    phone: { type: String, trim: true, maxlength: 40 },
    headline: { type: String, trim: true, maxlength: 160 },
    skills: { type: [String], default: [], index: true },
    experienceYears: { type: Number, required: true, default: 0, min: 0, max: 60 },
    currentCompany: { type: String, trim: true, maxlength: 140 },
    currentSalary: { type: Number, min: 0 },
    expectedSalary: { type: Number, min: 0 },
    noticePeriodDays: { type: Number, required: true, default: 30, min: 0, max: 365 },
    availabilityDate: { type: Date },
    resume: {
      fileName: { type: String },
      storageKey: { type: String },
      mimeType: { type: String },
      sizeBytes: { type: Number },
      uploadedAt: { type: Date },
    },
    assignedJobId: { type: Schema.Types.ObjectId, ref: 'Job', default: null, index: true },
    stage: {
      type: String,
      enum: CANDIDATE_STAGES,
      required: true,
      default: 'APPLIED',
      index: true,
    },
    stageHistory: [
      {
        fromStage: { type: String, enum: [...CANDIDATE_STAGES, null], default: null },
        toStage: { type: String, enum: CANDIDATE_STAGES, required: true },
        changedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        reason: { type: String, maxlength: 500 },
        approvalId: { type: Schema.Types.ObjectId, ref: 'PendingAction', default: null },
        changedAt: { type: Date, default: Date.now },
      },
    ],
    source: {
      type: String,
      enum: CANDIDATE_SOURCES,
      required: true,
      default: 'MANUAL',
    },
    recruiterNotes: [
      {
        note: { type: String, required: true, maxlength: 2000 },
        authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    isArchived: { type: Boolean, default: false, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    timestamps: true,
    optimisticConcurrency: true,
  },
);

candidateSchema.index(
  { organizationId: 1, email: 1 },
  { unique: true, partialFilterExpression: { isArchived: false } },
);
candidateSchema.index({ organizationId: 1, assignedJobId: 1, stage: 1, isArchived: 1 });
candidateSchema.index({ organizationId: 1, experienceYears: 1, noticePeriodDays: 1 });
candidateSchema.index({ organizationId: 1, userId: 1 });

export const CandidateModel = mongoose.model<ICandidate>('Candidate', candidateSchema);
