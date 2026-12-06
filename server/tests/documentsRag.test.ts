import request from 'supertest';
import { createApp } from '../src/app';
import * as embeddingService from '../src/services/embedding/embedding.service';

const app = createApp();

describe('Documents & RAG Retrieval', () => {
  beforeEach(() => {
    jest.spyOn(embeddingService, 'embedBatch').mockImplementation(async (texts: string[]) =>
      texts.map((t) => {
        const lower = t.toLowerCase();
        if (lower.includes('interview') || lower.includes('technical')) {
          return [0.95, 0.05, 0.0];
        }
        return [0.05, 0.95, 0.0];
      }),
    );
    jest.spyOn(embeddingService, 'embedText').mockImplementation(async (text: string) => {
      const lower = text.toLowerCase();
      if (lower.includes('interview') || lower.includes('technical')) {
        return [0.95, 0.05, 0.0];
      }
      return [0.05, 0.95, 0.0];
    });
  });

  it('rejects spoofed PDF files, indexes valid TXT policy, and returns relevant chunks via semantic search', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      organizationName: 'RAG Org',
      fullName: 'Doc Admin',
      email: 'doc@rag.test',
      password: 'Password123',
    });
    const cookies = reg.headers['set-cookie'] as unknown as string[];
    const csrf = reg.body.data.csrfToken as string;

    // Spoofed PDF rejected
    const fakePdfRes = await request(app)
      .post('/api/v1/documents')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .attach('file', Buffer.from('not really a pdf', 'utf8'), 'policy.pdf');
    expect(fakePdfRes.status).toBe(400);
    expect(fakePdfRes.body.code).toBe('INVALID_FILE_TYPE');

    // Valid TXT policy uploaded & indexed
    const policyText =
      'HireFlow Interview Policy: Every engineering candidate completes a screening call followed by a 60-minute technical round with two panel reviewers.';
    const uploadRes = await request(app)
      .post('/api/v1/documents')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .field('title', 'Engineering Interview Policy')
      .field('category', 'POLICY')
      .attach('file', Buffer.from(policyText, 'utf8'), 'interview-policy.txt');

    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.data.status).toBe('INDEXED');
    expect(uploadRes.body.data.chunkCount).toBe(1);
    const docId = uploadRes.body.data._id as string;

    // Semantic search retrieves matching chunk
    const searchRes = await request(app)
      .post('/api/v1/documents/search')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ query: 'What is the technical interview process?', topK: 3 });

    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.retrievalMode).toBe('local_cosine_fallback');
    expect(searchRes.body.data.results).toHaveLength(1);
    expect(searchRes.body.data.results[0].documentTitle).toBe('Engineering Interview Policy');

    // Verify MongoDB GridFS download & reindex work end-to-end
    const dlRes = await request(app)
      .get(`/api/v1/documents/${docId}/download`)
      .set('Cookie', cookies);
    expect(dlRes.status).toBe(200);
    expect(dlRes.text).toContain('HireFlow Interview Policy');

    const reindexRes = await request(app)
      .post(`/api/v1/documents/${docId}/reindex`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf);
    expect(reindexRes.status).toBe(200);
    expect(reindexRes.body.data.status).toBe('INDEXED');

    // Delete cascades
    const delRes = await request(app)
      .delete(`/api/v1/documents/${docId}`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf);
    expect(delRes.status).toBe(200);
  });
});
