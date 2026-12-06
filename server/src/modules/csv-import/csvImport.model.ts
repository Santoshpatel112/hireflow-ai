import mongoose, { Document, Schema } from 'mongoose';

export type CsvImportStatus = 'UPLOADED' | 'PREVIEWED' | 'COMPLETED' | 'FAILED';

export interface ICsvRowError {
  rowNumber: number;
  email?: string;
  status: 'INVALID' | 'DUPLICATE';
  reasons: string[];
}

export interface ICsvPreviewRow {
  rowNumber: number;
  raw: Record<string, string>;
  normalized: {
    fullName: string;
    email: string;
    phone: string;
    skills: string[];
    experienceYears: number | null;
    currentCompany: string;
    noticePeriodDays: number | null;
    expectedSalary?: number;
    source: 'CSV_IMPORT';
  };
  status: 'VALID' | 'INVALID' | 'DUPLICATE';
  reasons: string[];
}

export interface ICsvImportJob extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  uploadedBy: mongoose.Types.ObjectId;
  fileName: string;
  assignedJobId?: mongoose.Types.ObjectId | null;
  status: CsvImportStatus;
  headers: string[];
  rawRecords: Array<Record<string, string>>;
  columnMapping: Record<string, string>;
  previewRows: ICsvPreviewRow[];
  summary: {
    totalRows: number;
    validRows: number;
    invalidRows: number;
    duplicateRows: number;
    importedRows: number;
    skippedRows: number;
  };
  rowErrors: ICsvRowError[];
  createdAt: Date;
  updatedAt: Date;
}

const csvImportJobSchema = new Schema<ICsvImportJob>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    fileName: { type: String, required: true, maxlength: 255 },
    assignedJobId: { type: Schema.Types.ObjectId, ref: 'Job', default: null },
    status: {
      type: String,
      enum: ['UPLOADED', 'PREVIEWED', 'COMPLETED', 'FAILED'],
      default: 'UPLOADED',
    },
    headers: { type: [String], default: [] },
    rawRecords: { type: Schema.Types.Mixed, default: [] },
    columnMapping: { type: Schema.Types.Mixed, default: {} },
    previewRows: { type: Schema.Types.Mixed, default: [] },
    summary: {
      totalRows: { type: Number, default: 0 },
      validRows: { type: Number, default: 0 },
      invalidRows: { type: Number, default: 0 },
      duplicateRows: { type: Number, default: 0 },
      importedRows: { type: Number, default: 0 },
      skippedRows: { type: Number, default: 0 },
    },
    rowErrors: { type: Schema.Types.Mixed, default: [] },
  },
  { timestamps: true },
);

csvImportJobSchema.index({ organizationId: 1, createdAt: -1 });

export const CsvImportJobModel = mongoose.model<ICsvImportJob>(
  'CsvImportJob',
  csvImportJobSchema,
);
