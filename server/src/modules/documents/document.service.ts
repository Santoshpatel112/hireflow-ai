import crypto from 'crypto';
import mongoose from 'mongoose';
import path from 'path';
import { env } from '../../config/env';
import { embedBatch } from '../../services/embedding/embedding.service';
import { storageAdapter } from '../../services/storage/storage.adapter';
import { AuthContext } from '../../types/auth.types';
import { AppError } from '../../utils/errors';
import {
  resolveSupportedDocumentKind,
  validateMagicBytes,
} from '../../utils/fileValidation';
import { recordAuditLog } from '../audit-logs/auditLog.service';
import { createNotification } from '../notifications/notification.service';
import {
  DocumentCategory,
  DocumentChunkModel,
  DocumentModel,
} from './document.model';
import { chunkTextSegments, extractTextSegments } from './documentProcessor';

export async function uploadAndIndexDocument(
  auth: AuthContext,
  file: Express.Multer.File,
  input: { title?: string; category?: DocumentCategory },
  requestId?: string,
) {
  const kind = resolveSupportedDocumentKind(file.mimetype, file.originalname);
  validateMagicBytes(file.buffer, kind);

  const safeName = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
  const docTitle = input.title?.trim() || safeName.replace(/\.[^/.]+$/, '');
  const storageKey = `orgs/${auth.organizationId}/docs/${crypto.randomUUID()}.${kind}`;

  await storageAdapter.saveFile(storageKey, file.buffer, file.mimetype);

  const doc = await DocumentModel.create({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    title: docTitle,
    originalFileName: safeName,
    mimeType: file.mimetype || `application/${kind}`,
    sizeBytes: file.size,
    storageKey,
    category: input.category ?? 'POLICY',
    status: 'PROCESSING',
    embeddingModel: env.EMBEDDING_MODEL,
    uploadedBy: new mongoose.Types.ObjectId(auth.userId),
  });

  try {
    await indexDocumentBuffer(doc._id.toString(), auth.organizationId, file.buffer, kind);

    const updated = await DocumentModel.findById(doc._id).lean();
    await recordAuditLog({
      organizationId: auth.organizationId,
      actorId: auth.userId,
      action: 'DOCUMENT_UPLOADED',
      entityType: 'Document',
      entityId: doc._id.toString(),
      newState: {
        title: docTitle,
        category: doc.category,
        chunkCount: updated?.chunkCount ?? 0,
      },
      requestId,
    });

    await createNotification({
      organizationId: auth.organizationId,
      userId: auth.userId,
      type: 'DOCUMENT_INDEXED',
      title: 'Document Indexed',
      message: `${docTitle} indexed (${updated?.chunkCount ?? 0} chunks).`,
      entityType: 'Document',
      entityId: doc._id.toString(),
    });

    return updated;
  } catch (err) {
    doc.status = 'FAILED';
    doc.errorMessage = err instanceof Error ? err.message : 'Indexing failed';
    await doc.save();

    await createNotification({
      organizationId: auth.organizationId,
      userId: auth.userId,
      type: 'DOCUMENT_FAILED',
      title: 'Document Indexing Failed',
      message: `Failed to index ${docTitle}: ${doc.errorMessage}`,
      entityType: 'Document',
      entityId: doc._id.toString(),
    });

    throw err;
  }
}

async function indexDocumentBuffer(
  documentId: string,
  organizationId: string,
  buffer: Buffer,
  kind: 'pdf' | 'docx' | 'txt',
): Promise<void> {
  const segments = await extractTextSegments(buffer, kind);
  const chunks = chunkTextSegments(segments);
  if (chunks.length === 0) {
    throw new AppError(400, 'FILE_ERROR', 'No chunks could be extracted from document');
  }

  const embeddings = await embedBatch(chunks.map((c) => c.text));
  const embeddingDimension = embeddings[0]?.length ?? 0;
  if (
    embeddings.length !== chunks.length ||
    embeddingDimension === 0 ||
    embeddings.some(
      (vector) =>
        vector.length !== embeddingDimension ||
        vector.some((value) => !Number.isFinite(value)) ||
        vector.every((value) => value === 0),
    )
  ) {
    throw new AppError(
      503,
      'EMBEDDING_ERROR',
      'The embedding service returned an invalid vector set; document indexing was not completed.',
    );
  }

  const docObjectId = new mongoose.Types.ObjectId(documentId);
  const orgObjectId = new mongoose.Types.ObjectId(organizationId);

  await DocumentChunkModel.deleteMany({ documentId: docObjectId, organizationId: orgObjectId });

  const chunkDocs = chunks.map((chunk, idx) => ({
    documentId: docObjectId,
    organizationId: orgObjectId,
    chunkId: `${documentId}:${chunk.chunkIndex}`,
    chunkIndex: chunk.chunkIndex,
    text: chunk.text,
    pageNumber: chunk.pageNumber,
    embedding: embeddings[idx] ?? [],
  }));

  await DocumentChunkModel.insertMany(chunkDocs);
  const updated = await DocumentModel.updateOne(
    { _id: docObjectId, organizationId: orgObjectId },
    {
      status: 'INDEXED',
      errorMessage: undefined,
      chunkCount: chunkDocs.length,
      embeddingModel: env.EMBEDDING_MODEL,
    },
  );
  if (updated.matchedCount !== 1) {
    throw new AppError(404, 'NOT_FOUND', 'Document disappeared during indexing');
  }
}

export async function reindexDocument(
  auth: AuthContext,
  documentId: string,
  requestId?: string,
) {
  if (!mongoose.isValidObjectId(documentId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid document ID');
  }

  const doc = await DocumentModel.findOne({
    _id: new mongoose.Types.ObjectId(documentId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  });

  if (!doc) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }

  const kind = resolveSupportedDocumentKind(doc.mimeType, doc.originalFileName);
  const buffer = await storageAdapter.readFileBuffer(doc.storageKey);

  doc.status = 'PROCESSING';
  await doc.save();

  try {
    await indexDocumentBuffer(doc._id.toString(), auth.organizationId, buffer, kind);
    const updated = await DocumentModel.findById(doc._id).lean();
    await recordAuditLog({
      organizationId: auth.organizationId,
      actorId: auth.userId,
      action: 'DOCUMENT_REINDEXED',
      entityType: 'Document',
      entityId: doc._id.toString(),
      newState: { chunkCount: updated?.chunkCount ?? 0 },
      requestId,
    });
    return updated;
  } catch (err) {
    doc.status = 'FAILED';
    doc.errorMessage = err instanceof Error ? err.message : 'Re-index failed';
    await doc.save();
    throw err;
  }
}

export async function listDocuments(auth: AuthContext) {
  return DocumentModel.find({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  })
    .sort({ createdAt: -1 })
    .populate('uploadedBy', 'fullName email')
    .lean();
}

export async function getDocumentDetails(auth: AuthContext, documentId: string) {
  if (!mongoose.isValidObjectId(documentId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid document ID');
  }

  const doc = await DocumentModel.findOne({
    _id: new mongoose.Types.ObjectId(documentId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  })
    .populate('uploadedBy', 'fullName email')
    .lean();

  if (!doc) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }

  const chunks = await DocumentChunkModel.find({
    documentId: doc._id,
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  })
    .sort({ chunkIndex: 1 })
    .limit(50)
    .select('chunkId chunkIndex pageNumber text createdAt')
    .lean();

  return { ...doc, chunks };
}

export async function getDocumentDownload(auth: AuthContext, documentId: string) {
  if (!mongoose.isValidObjectId(documentId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid document ID');
  }

  const doc = await DocumentModel.findOne({
    _id: new mongoose.Types.ObjectId(documentId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  }).lean();

  if (!doc) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }

  const stream = await storageAdapter.getFileStream(doc.storageKey);
  return {
    stream,
    fileName: doc.originalFileName,
    mimeType: doc.mimeType,
  };
}

export async function deleteDocument(
  auth: AuthContext,
  documentId: string,
  requestId?: string,
) {
  if (!mongoose.isValidObjectId(documentId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid document ID');
  }

  const doc = await DocumentModel.findOne({
    _id: new mongoose.Types.ObjectId(documentId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  });

  if (!doc) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }

  await storageAdapter.deleteFile(doc.storageKey);
  await DocumentChunkModel.deleteMany({
    documentId: doc._id,
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  });
  await DocumentModel.deleteOne({ _id: doc._id });

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'DOCUMENT_DELETED',
    entityType: 'Document',
    entityId: doc._id.toString(),
    previousState: { title: doc.title, originalFileName: doc.originalFileName },
    requestId,
  });

  return { deleted: true, id: doc._id.toString() };
}
