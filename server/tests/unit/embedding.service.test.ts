import { pipeline } from '@huggingface/transformers';
import { listSupportedBackends } from 'onnxruntime-node';
import { env } from '../../src/config/env';
import { embedText } from '../../src/services/embedding/embedding.service';

jest.mock('@huggingface/transformers', () => ({
  pipeline: jest.fn(),
}));

describe('Embedding service', () => {
  it('uses the CPU provider and returns a normalized embedding', async () => {
    expect(listSupportedBackends()).toContainEqual({ name: 'cpu', bundled: true });

    const vector = new Float32Array([0.6, 0.8]);
    const extractor = jest.fn().mockResolvedValue({
      data: vector,
      dims: [1, 2],
    });
    (pipeline as jest.Mock).mockResolvedValue(extractor);

    await expect(embedText('recruitment policy')).resolves.toEqual(Array.from(vector));
    expect(pipeline).toHaveBeenCalledWith('feature-extraction', env.EMBEDDING_MODEL, {
      device: 'cpu',
    });
    expect(extractor).toHaveBeenCalledWith('recruitment policy', {
      pooling: 'mean',
      normalize: true,
    });
  });
});
