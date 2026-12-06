import mongoose, { Document, Schema } from 'mongoose';

export const EMPLOYMENT_TYPES = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const JOB_STATUSES = ['DRAFT', 'OPEN', 'ON_HOLD', 'CLOSED', 'ARCHIVED'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export interface IJob extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  title: string;
  department: string;
  description: string;
  requiredSkills: string[];
  experienceMin: number;
  experienceMax: number;
  employmentType: EmploymentType;
  location: string;
  salaryRange: {
    min: number;
    max: number;
    currency: string;
  };
  hiringManagerId?: mongoose.Types.ObjectId | null;
  status: JobStatus;
  closesAt?: Date | null;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const jobSchema = new Schema<IJob>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    department: { type: String, required: true, trim: true, maxlength: 100, index: true },
    description: { type: String, required: true, maxlength: 10000 },
    requiredSkills: { type: [String], default: [], index: true },
    experienceMin: { type: Number, required: true, min: 0, max: 50 },
    experienceMax: { type: Number, required: true, min: 0, max: 60 },
    employmentType: {
      type: String,
      enum: EMPLOYMENT_TYPES,
      required: true,
      default: 'FULL_TIME',
    },
    location: { type: String, required: true, trim: true, maxlength: 140 },
    salaryRange: {
      min: { type: Number, default: 0, min: 0 },
      max: { type: Number, default: 0, min: 0 },
      currency: { type: String, default: 'USD', maxlength: 10 },
    },
    hiringManagerId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    status: { type: String, enum: JOB_STATUSES, required: true, default: 'OPEN', index: true },
    closesAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

jobSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
jobSchema.index({ title: 'text', department: 'text', description: 'text', requiredSkills: 'text' });

export const JobModel = mongoose.model<IJob>('Job', jobSchema);
