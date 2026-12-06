import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { AppError } from '../../utils/errors';

type FeatureExtractor = (
  texts: string | string[],
  options?: { pooling?: 'mean' | 'none' | 'cls'; normalize?: boolean },
) => Promise<{ data: Float32Array; dims: number[] }>;

let extractorPromise: Promise<FeatureExtractor> | null = null;
let embeddingStatus: 'idle' | 'loading' | 'ready' | 'error' = 'idle';

export function getEmbeddingStatus(): string {
  return embeddingStatus;
}

async function getExtractor(): Promise<FeatureExtractor> {
  if (!extractorPromise) {
    embeddingStatus = 'loading';
    extractorPromise = (async () => {
      try {
        const transformers = await import('@huggingface/transformers');
        const pipe = await transformers.pipeline('feature-extraction', env.EMBEDDING_MODEL, {
          device: 'cpu',
        });
        embeddingStatus = 'ready';
        return pipe as unknown as FeatureExtractor;
      } catch (err) {
        embeddingStatus = 'error';
        extractorPromise = null;
        logger.error({ err }, 'Failed to initialize Transformers.js embedding model');
        throw new AppError(
          503,
          'EMBEDDING_ERROR',
          'Local embedding service is unavailable. Verify Transformers.js runtime and model cache.',
        );
      }
    })();
  }
  return extractorPromise;
}

export async function embedText(text: string): Promise<number[]> {
  const results = await embedBatch([text]);
  const first = results[0];
  if (!first) {
    throw new AppError(503, 'EMBEDDING_ERROR', 'Failed to generate embedding vector');
  }
  return first;
}

export async function embedBatch(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const extractor = await getExtractor();

  try {
    const vectors: number[][] = [];
    for (const text of texts) {
      const output = await extractor(text, { pooling: 'mean', normalize: true });
      vectors.push(Array.from(output.data));
    }
    return vectors;
  } catch (err) {
    if (err instanceof AppError) throw err;
    logger.error({ err }, 'Embedding generation failed');
    throw new AppError(503, 'EMBEDDING_ERROR', 'Failed to compute embeddings for document chunks');
  }
}
