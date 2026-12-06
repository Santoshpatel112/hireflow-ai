import mongoose from 'mongoose';
import { env } from '../../config/env';
import { embedText } from '../../services/embedding/embedding.service';
import { AppError } from '../../utils/errors';
import { DocumentChunkModel, DocumentModel } from './document.model';

export interface RetrievedChunkResult {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  pageNumber: number | null;
  text: string;
  score: number;
  retrievalMode: 'atlas' | 'local_cosine_fallback';
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

const MAX_LOCAL_FALLBACK_CHUNKS = 2000;
const MIN_SIMILARITY_SCORE = 0.35;

export async function semanticSearchDocuments(params: {
  organizationId: string;
  query: string;
  topK?: number;
  documentId?: string;
}): Promise<{
  results: RetrievedChunkResult[];
  retrievalMode: 'atlas' | 'local_cosine_fallback';
}> {
  const topK = Math.min(Math.max(params.topK ?? 5, 1), 10);
  if (params.documentId && !mongoose.isValidObjectId(params.documentId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid document ID');
  }
  const queryEmbedding = await embedText(params.query);
  const orgObjectId = new mongoose.Types.ObjectId(params.organizationId);

  if (env.VECTOR_SEARCH_ENABLED) {
    try {
      const filter: Record<string, unknown> = { organizationId: orgObjectId };
      if (params.documentId) {
        filter.documentId = new mongoose.Types.ObjectId(params.documentId);
      }

      const agg = await DocumentChunkModel.aggregate<{
        chunkId: string;
        documentId: mongoose.Types.ObjectId;
        pageNumber: number | null;
        text: string;
        score: number;
      }>([
        {
          $vectorSearch: {
            index: 'document_chunks_vector_index',
            path: 'embedding',
            queryVector: queryEmbedding,
            numCandidates: topK * 10,
            limit: topK,
            filter,
          },
        },
        {
          $project: {
            chunkId: 1,
            documentId: 1,
            pageNumber: 1,
            text: 1,
            score: { $meta: 'vectorSearchScore' },
          },
        },
      ]);

      const docIds = Array.from(new Set(agg.map((a) => a.documentId)));
      const docs = await DocumentModel.find({
        _id: { $in: docIds },
        organizationId: orgObjectId,
        status: 'INDEXED',
      })
        .select('title')
        .lean();
      const titleMap = new Map(docs.map((d) => [d._id.toString(), d.title]));

      const results: RetrievedChunkResult[] = agg
        .filter((a) => titleMap.has(a.documentId.toString()) && a.score >= MIN_SIMILARITY_SCORE)
        .map((a) => ({
          chunkId: a.chunkId,
          documentId: a.documentId.toString(),
          documentTitle: titleMap.get(a.documentId.toString()) ?? 'Document',
          pageNumber: a.pageNumber ?? null,
          text: a.text,
          score: Number(a.score.toFixed(4)),
          retrievalMode: 'atlas',
        }));

      return { results, retrievalMode: 'atlas' };
    } catch {
      throw new AppError(503, 'VECTOR_SEARCH_ERROR', 'Atlas Vector Search failed');
    }
  }

  // Clearly flagged bounded local development cosine fallback
  const chunkFilter: Record<string, unknown> = { organizationId: orgObjectId };
  if (params.documentId) {
    chunkFilter.documentId = new mongoose.Types.ObjectId(params.documentId);
  }

  const chunks = await DocumentChunkModel.find(chunkFilter)
    .sort({ createdAt: -1 })
    .limit(MAX_LOCAL_FALLBACK_CHUNKS)
    .lean();

  if (chunks.length === 0) {
    return { results: [], retrievalMode: 'local_cosine_fallback' };
  }

  const docIds = Array.from(new Set(chunks.map((c) => c.documentId)));
  const docs = await DocumentModel.find({
    _id: { $in: docIds },
    organizationId: orgObjectId,
    status: 'INDEXED',
  })
    .select('title')
    .lean();
  const titleMap = new Map(docs.map((d) => [d._id.toString(), d.title]));

  const scored = chunks
    .filter((c) => titleMap.has(c.documentId.toString()))
    .map((c) => ({
      chunkId: c.chunkId,
      documentId: c.documentId.toString(),
      documentTitle: titleMap.get(c.documentId.toString()) ?? 'Document',
      pageNumber: c.pageNumber ?? null,
      text: c.text,
      score: Number(cosineSimilarity(queryEmbedding, c.embedding).toFixed(4)),
      retrievalMode: 'local_cosine_fallback' as const,
    }))
    .filter((c) => c.score >= MIN_SIMILARITY_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return { results: scored, retrievalMode: 'local_cosine_fallback' };
}
