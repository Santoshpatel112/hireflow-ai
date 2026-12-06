import mongoose, { Document, Schema } from 'mongoose';

export const DOCUMENT_CATEGORIES = [
  'POLICY',
  'JOB_SPEC',
  'INTERVIEW_GUIDE',
  'RESUME',
  'OTHER',
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export const DOCUMENT_STATUSES = ['PROCESSING', 'INDEXED', 'FAILED'] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export interface IDocumentRecord extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  title: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  category: DocumentCategory;
  status: DocumentStatus;
  errorMessage?: string;
  chunkCount: number;
  embeddingModel: string;
  uploadedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const documentSchema = new Schema<IDocumentRecord>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    originalFileName: { type: String, required: true, maxlength: 255 },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true, min: 1 },
    storageKey: { type: String, required: true },
    category: {
      type: String,
      enum: DOCUMENT_CATEGORIES,
      default: 'POLICY',
    },
    status: {
      type: String,
      enum: DOCUMENT_STATUSES,
      default: 'PROCESSING',
      index: true,
    },
    errorMessage: { type: String },
    chunkCount: { type: Number, default: 0 },
    embeddingModel: { type: String, required: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

documentSchema.index({ organizationId: 1, createdAt: -1 });

export const DocumentModel = mongoose.model<IDocumentRecord>('Document', documentSchema);

export interface IDocumentChunk extends Document {
  _id: mongoose.Types.ObjectId;
  documentId: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  chunkId: string;
  chunkIndex: number;
  text: string;
  pageNumber: number | null;
  embedding: number[];
  createdAt: Date;
}

const documentChunkSchema = new Schema<IDocumentChunk>(
  {
    documentId: {
      type: Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      index: true,
    },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    chunkId: { type: String, required: true, unique: true },
    chunkIndex: { type: Number, required: true },
    text: { type: String, required: true },
    pageNumber: { type: Number, default: null },
    embedding: { type: [Number], required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

documentChunkSchema.index({ organizationId: 1, documentId: 1, chunkIndex: 1 });

export const DocumentChunkModel = mongoose.model<IDocumentChunk>(
  'DocumentChunk',
  documentChunkSchema,
);
